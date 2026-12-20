import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Link2,
  Plus,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  DEMO_STUDENT_PRESETS,
  resolveStudentCourses,
  upsertCachedStudentAccount,
} from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  Course,
  STAGE_GRADES,
  STAGE_LABELS,
  StudentAccountRecord,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/platform';

interface CurriculumStructurePortalProps {
  courses: Course[];
  usersList: UserProfile[];
  studentAccounts: StudentAccountRecord[];
  onRefresh: () => Promise<void>;
}

const KNOWN_TEACHER_ROSTER: { uid: string; name: string; specialty: string }[] = [
  { uid: 'seed_teacher', name: 'د. عمر الفاروق', specialty: 'الفيزياء والرياضيات' },
  { uid: 'seed_teacher_2', name: 'أ. سارة المنصور', specialty: 'العلوم التطبيقية' },
  { uid: 'seed_teacher_3', name: 'أ. طارق العوض', specialty: 'الرياضيات واللغة العربية' },
  { uid: 'seed_teacher_4', name: 'د. ليلى البشير', specialty: 'علوم الحاسوب والخوارزميات' },
];

export function CurriculumStructurePortal({
  courses,
  usersList,
  studentAccounts,
  onRefresh,
}: CurriculumStructurePortalProps) {
  const { user, profile, isAdmin, createStudentAccount, signInWithGoogle } = useAuth();

  const canManage = Boolean(
    user &&
      profile &&
      (isAdmin || profile.role === 'teacher' || profile.role === 'supervisor'),
  );

  // Hierarchical Selection: Stage -> Study Year (Grade) -> Academic Year
  const [selectedStage, setSelectedStage] = useState<AcademicStage>('high');
  const [selectedGrade, setSelectedGrade] = useState<string>(STAGE_GRADES.high[2]);
  const [selectedYear, setSelectedYear] = useState<string>(ACADEMIC_YEARS[0]);

  const [activeTab, setActiveTab] = useState<
    'courses_teachers' | 'students_linking' | 'teachers_matrix'
  >('courses_teachers');

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form 1: Add Course + Assign Teacher to Stage -> Grade -> Academic Year
  const [crsCode, setCrsCode] = useState('');
  const [crsTitle, setCrsTitle] = useState('');
  const [crsHours, setCrsHours] = useState(4);
  const [crsTeacherId, setCrsTeacherId] = useState('seed_teacher');
  const [crsCustomTeacherName, setCrsCustomTeacherName] = useState('');
  const [crsDesc, setCrsDesc] = useState('');

  // Inline teacher reassignment state per courseId
  const [reassignMap, setReassignMap] = useState<
    Record<string, { teacherId: string; customName: string }>
  >({});

  // Form 2: Student Linking (New Student OR Edit Existing Student Account / UserProfile)
  const [studentEditTarget, setStudentEditTarget] = useState<{
    kind: 'new' | 'account' | 'user';
    id: string;
  }>({ kind: 'new', id: '' });
  const [stuCode, setStuCode] = useState('AFQ-2026-106');
  const [stuName, setStuName] = useState('');
  const [stuPass, setStuPass] = useState('');
  const [stuStage, setStuStage] = useState<AcademicStage>('high');
  const [stuGrade, setStuGrade] = useState<string>(STAGE_GRADES.high[2]);
  const [stuYear, setStuYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [stuAutoAllCourses, setStuAutoAllCourses] = useState(true);
  const [stuSelectedCourseIds, setStuSelectedCourseIds] = useState<string[]>([]);
  const [showAllStudentsAcrossStages, setShowAllStudentsAcrossStages] = useState(false);

  // Form 3: Quick Teacher -> Stage -> Grade -> Course Assignment
  const [assignTeacherMode, setAssignTeacherMode] = useState<'existing_course' | 'new_course'>(
    'existing_course',
  );
  const [targetTeacherUid, setTargetTeacherUid] = useState('seed_teacher');
  const [targetTeacherCustomName, setTargetTeacherCustomName] = useState('');
  const [targetStage, setTargetStage] = useState<AcademicStage>('high');
  const [targetGrade, setTargetGrade] = useState<string>(STAGE_GRADES.high[2]);
  const [targetYear, setTargetYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [targetExistingCourseId, setTargetExistingCourseId] = useState('');
  const [quickCourseCode, setQuickCourseCode] = useState('');
  const [quickCourseTitle, setQuickCourseTitle] = useState('');

  const availableTeachers = useMemo(() => {
    const map = new Map<string, { uid: string; name: string; specialty: string }>();
    for (const item of KNOWN_TEACHER_ROSTER) {
      map.set(item.uid, item);
    }
    for (const u of usersList) {
      if (u.role === 'teacher' || u.role === 'admin' || u.role === 'supervisor') {
        map.set(u.uid, {
          uid: u.uid,
          name: u.displayName,
          specialty: u.role === 'teacher' ? 'أستاذ معتمد' : 'كادر إشرافي / إداري',
        });
      }
    }
    if (user && profile && !map.has(user.uid)) {
      map.set(user.uid, {
        uid: user.uid,
        name: profile.displayName,
        specialty: 'الحساب الحالي',
      });
    }
    return Array.from(map.values());
  }, [usersList, user, profile]);

  const coursesInSelectedYear = useMemo(
    () =>
      courses.filter(
        (c) =>
          c.stage === selectedStage &&
          c.gradeLevel === selectedGrade &&
          c.academicYear === selectedYear,
      ),
    [courses, selectedStage, selectedGrade, selectedYear],
  );

  const coursesForStudentFormYear = useMemo(
    () =>
      courses.filter(
        (c) =>
          c.isActive &&
          c.stage === stuStage &&
          c.gradeLevel === stuGrade &&
          c.academicYear === stuYear,
      ),
    [courses, stuStage, stuGrade, stuYear],
  );

  const coursesForQuickTeacherYear = useMemo(
    () =>
      courses.filter(
        (c) =>
          c.stage === targetStage &&
          c.gradeLevel === targetGrade &&
          c.academicYear === targetYear,
      ),
    [courses, targetStage, targetGrade, targetYear],
  );

  // Unified Student Registry combining Firestore student_accounts + Google student profiles + non-overridden demo presets
  const combinedStudents = useMemo(() => {
    const rows: {
      key: string;
      kind: 'account' | 'user' | 'demo';
      id: string;
      studentCode: string;
      displayName: string;
      stage: AcademicStage;
      gradeLevel: string;
      academicYear: string;
      enrolledCourseIds?: string[];
      isActive: boolean;
    }[] = [];

    const seenCodes = new Set<string>();

    for (const acc of studentAccounts) {
      seenCodes.add(acc.studentCode.toUpperCase());
      rows.push({
        key: `acc_${acc.id}`,
        kind: 'account',
        id: acc.id,
        studentCode: acc.studentCode,
        displayName: acc.displayName,
        stage: acc.stage,
        gradeLevel: acc.gradeLevel,
        academicYear: acc.academicYear,
        enrolledCourseIds: acc.enrolledCourseIds,
        isActive: acc.isActive,
      });
    }

    for (const u of usersList.filter((item) => item.role === 'student')) {
      const code = u.studentCode.toUpperCase();
      if (seenCodes.has(code)) continue;
      seenCodes.add(code);
      const safeStage: AcademicStage = u.stage === 'all' ? 'high' : u.stage;
      rows.push({
        key: `usr_${u.uid}`,
        kind: 'user',
        id: u.uid,
        studentCode: u.studentCode,
        displayName: u.displayName,
        stage: safeStage,
        gradeLevel: u.gradeLevel || STAGE_GRADES[safeStage][0],
        academicYear: u.academicYear || ACADEMIC_YEARS[0],
        enrolledCourseIds: u.enrolledCourseIds,
        isActive: true,
      });
    }

    for (const demo of DEMO_STUDENT_PRESETS) {
      if (seenCodes.has(demo.studentCode.toUpperCase())) continue;
      rows.push({
        key: `demo_${demo.studentCode}`,
        kind: 'demo',
        id: demo.studentCode,
        studentCode: demo.studentCode,
        displayName: demo.displayName,
        stage: demo.stage,
        gradeLevel: demo.gradeLevel,
        academicYear: demo.academicYear,
        enrolledCourseIds: demo.enrolledCourseIds,
        isActive: true,
      });
    }

    return rows;
  }, [studentAccounts, usersList]);

  const filteredStudents = useMemo(() => {
    if (showAllStudentsAcrossStages) return combinedStudents;
    return combinedStudents.filter(
      (s) =>
        s.stage === selectedStage &&
        s.gradeLevel === selectedGrade &&
        s.academicYear === selectedYear,
    );
  }, [
    combinedStudents,
    showAllStudentsAcrossStages,
    selectedStage,
    selectedGrade,
    selectedYear,
  ]);

  // Matrix grouped by teacher
  const teacherMatrix = useMemo(() => {
    const groups = new Map<
      string,
      {
        teacherId: string;
        teacherName: string;
        courses: Course[];
        stagesCount: number;
      }
    >();

    for (const c of courses) {
      const key = c.teacherName.trim() || c.teacherId;
      const existing = groups.get(key);
      if (existing) {
        existing.courses.push(c);
      } else {
        groups.set(key, {
          teacherId: c.teacherId,
          teacherName: c.teacherName,
          courses: [c],
          stagesCount: 1,
        });
      }
    }

    return Array.from(groups.values()).map((g) => ({
      ...g,
      stagesCount: new Set(g.courses.map((c) => c.stage)).size,
    }));
  }, [courses]);

  const handleStageChange = (stage: AcademicStage) => {
    setSelectedStage(stage);
    const firstGrade = STAGE_GRADES[stage][0];
    setSelectedGrade(firstGrade);
    // Keep student form synced when creating new
    if (studentEditTarget.kind === 'new') {
      setStuStage(stage);
      setStuGrade(firstGrade);
    }
  };

  const resolveTeacherSelection = (selectedId: string, customName: string) => {
    if (selectedId === '__custom__') {
      const cleanName = clampText(customName, VALIDATION_LIMITS.NAME_MAX);
      return {
        teacherId: user?.uid || 'seed_teacher',
        teacherName: cleanName,
      };
    }
    const found = availableTeachers.find((t) => t.uid === selectedId);
    return {
      teacherId: found?.uid || user?.uid || 'seed_teacher',
      teacherName: clampText(customName.trim() || found?.name || 'أستاذ مادة', VALIDATION_LIMITS.NAME_MAX),
    };
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !user) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const cleanCode = crsCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const cleanTitle = clampText(crsTitle, 120);
    const { teacherId, teacherName } = resolveTeacherSelection(crsTeacherId, crsCustomTeacherName);

    if (cleanCode.length < 2) {
      setErrorMsg('أدخل كود مقرر صحيح باللغة الإنجليزية والأرقام مثل BIO-12.');
      return;
    }
    if (cleanTitle.length < 2) {
      setErrorMsg('أدخل اسم المقرر الدراسي.');
      return;
    }
    if (teacherName.length < 2) {
      setErrorMsg('اختر الأستاذ أو اكتب اسمه.');
      return;
    }

    setBusy(true);
    try {
      const docId = `crs_${cleanCode.toLowerCase()}_${Date.now().toString().slice(-4)}`;
      await setDoc(doc(db, 'courses', docId), {
        code: cleanCode,
        title: cleanTitle,
        stage: selectedStage,
        gradeLevel: clampText(selectedGrade, 60),
        academicYear: clampText(selectedYear, 32),
        teacherId,
        teacherName,
        creditHours: Math.min(20, Math.max(1, Number(crsHours) || 3)),
        description: clampText(
          crsDesc.trim() || `مقرر ${cleanTitle} المخصص لـ ${selectedGrade} (${selectedYear}).`,
          600,
        ),
        isActive: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setCrsCode('');
      setCrsTitle('');
      setCrsDesc('');
      setCrsCustomTeacherName('');
      setStatusMsg(
        `تم ربط المقرر (${cleanTitle} - ${cleanCode}) بـ ${selectedGrade} وتعيين الأستاذ (${teacherName}).`,
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'courses');
      setErrorMsg('تعذر حفظ المقرر في قاعدة البيانات.');
    } finally {
      setBusy(false);
    }
  };

  const handleReassignCourseTeacher = async (course: Course) => {
    if (!canManage || !user) return;
    const draft = reassignMap[course.id];
    if (!draft) return;

    const { teacherId, teacherName } = resolveTeacherSelection(
      draft.teacherId,
      draft.customName,
    );
    if (teacherName.length < 2) {
      setErrorMsg('يرجى تحديد اسم الأستاذ الجديد.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'courses', course.id), {
        teacherId,
        teacherName,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`تم تحديث أستاذ مقرر (${course.title}) إلى ${teacherName}.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `courses/${course.id}`);
      setErrorMsg('تعذر تحديث الأستاذ المسؤول عن المقرر.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCourseActive = async (course: Course) => {
    if (!canManage || !user) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'courses', course.id), {
        isActive: !course.isActive,
        updatedAt: serverTimestamp(),
      });
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `courses/${course.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadStudentForEdit = (stu: (typeof combinedStudents)[number]) => {
    setActiveTab('students_linking');
    setStudentEditTarget({
      kind: stu.kind === 'user' ? 'user' : 'account',
      id: stu.id,
    });
    setStuCode(stu.studentCode);
    setStuName(stu.displayName);
    setStuStage(stu.stage);
    setStuGrade(stu.gradeLevel);
    setStuYear(stu.academicYear);
    if (stu.enrolledCourseIds && stu.enrolledCourseIds.length > 0) {
      setStuAutoAllCourses(false);
      setStuSelectedCourseIds(stu.enrolledCourseIds);
    } else {
      setStuAutoAllCourses(true);
      setStuSelectedCourseIds([]);
    }
    setErrorMsg(null);
    setStatusMsg(`تم تحميل ملف الطالب (${stu.displayName}) لتحديث ربطه بالمرحلة والسنة والمقررات.`);
  };

  const handleSaveStudentLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !user) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);

    const enrolledIds = stuAutoAllCourses
      ? coursesForStudentFormYear.map((c) => c.id)
      : stuSelectedCourseIds;

    try {
      if (studentEditTarget.kind === 'user') {
        await updateDoc(doc(db, 'users', studentEditTarget.id), {
          stage: stuStage,
          gradeLevel: clampText(stuGrade, 60),
          academicYear: clampText(stuYear, 32),
          enrolledCourseIds: enrolledIds.slice(0, 30),
          updatedAt: serverTimestamp(),
        });
        setStatusMsg(
          `تم تحديث ربط الطالب (${stuName}) بـ ${stuGrade} (${stuYear}) وعدد ${enrolledIds.length} مقرر.`,
        );
      } else {
        const existingAcc = studentAccounts.find(
          (a) => a.studentCode.toUpperCase() === stuCode.trim().toUpperCase(),
        );
        if (existingAcc && !stuPass.trim()) {
          await updateDoc(doc(db, 'student_accounts', existingAcc.id), {
            displayName: clampText(stuName, VALIDATION_LIMITS.NAME_MAX),
            stage: stuStage,
            gradeLevel: clampText(stuGrade, 60),
            academicYear: clampText(stuYear, 32),
            enrolledCourseIds: enrolledIds.slice(0, 30),
            updatedAt: serverTimestamp(),
          });
          upsertCachedStudentAccount({
            ...existingAcc,
            displayName: clampText(stuName, VALIDATION_LIMITS.NAME_MAX),
            stage: stuStage,
            gradeLevel: clampText(stuGrade, 60),
            academicYear: clampText(stuYear, 32),
            enrolledCourseIds: enrolledIds.slice(0, 30),
          });
          setStatusMsg(
            `تم تحديث ربط الطالب (${stuName}) بـ ${stuGrade} (${stuYear}) وعدد ${enrolledIds.length} مقرر.`,
          );
        } else {
          const passwordToUse = stuPass.trim() || '123456';
          const res = await createStudentAccount({
            studentCode: stuCode,
            displayName: stuName,
            stage: stuStage,
            gradeLevel: stuGrade,
            academicYear: stuYear,
            password: passwordToUse,
            enrolledCourseIds: enrolledIds,
          });
          if (!res.ok) {
            setErrorMsg(res.error || 'تعذر حفظ ربط الطالب.');
            setBusy(false);
            return;
          }
          setStatusMsg(
            `تم تسجيل وربط الطالب (${stuName} · ${stuCode.toUpperCase()}) بـ ${stuGrade} ومقرراته بنجاح.`,
          );
        }
      }

      setStudentEditTarget({ kind: 'new', id: '' });
      setStuPass('');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'student_linking');
      setErrorMsg('تعذر حفظ بيانات ربط الطالب.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !user) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const { teacherId, teacherName } = resolveTeacherSelection(
      targetTeacherUid,
      targetTeacherCustomName,
    );
    if (teacherName.length < 2) {
      setErrorMsg('اختر الأستاذ أو اكتب اسمه.');
      return;
    }

    setBusy(true);
    try {
      // If selected user is a registered Firebase user and Admin is saving, ensure their role can teach if desired
      const matchedUser = usersList.find((u) => u.uid === teacherId);
      if (isAdmin && matchedUser && matchedUser.role === 'student') {
        await updateDoc(doc(db, 'users', matchedUser.uid), {
          role: 'teacher',
          stage: targetStage,
          gradeLevel: clampText(targetGrade, 60),
          academicYear: clampText(targetYear, 32),
          updatedAt: serverTimestamp(),
        });
      }

      if (assignTeacherMode === 'existing_course') {
        const chosenCourseId =
          targetExistingCourseId || coursesForQuickTeacherYear[0]?.id || '';
        const chosenCourse = courses.find((c) => c.id === chosenCourseId);
        if (!chosenCourse) {
          setErrorMsg('لا يوجد مقرر في هذه السنة حالياً؛ اختر "إنشاء مقرر جديد للأستاذ".');
          setBusy(false);
          return;
        }
        await updateDoc(doc(db, 'courses', chosenCourse.id), {
          teacherId,
          teacherName,
          updatedAt: serverTimestamp(),
        });
        setStatusMsg(
          `تم إضافة وتعيين الأستاذ (${teacherName}) على مقرر (${chosenCourse.title}) في ${targetGrade}.`,
        );
      } else {
        const cleanCode = quickCourseCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        const cleanTitle = clampText(quickCourseTitle, 120);
        if (cleanCode.length < 2 || cleanTitle.length < 2) {
          setErrorMsg('أدخل كود المقرر واسم المادة لإنشائها للأستاذ.');
          setBusy(false);
          return;
        }
        await addDoc(collection(db, 'courses'), {
          code: cleanCode,
          title: cleanTitle,
          stage: targetStage,
          gradeLevel: clampText(targetGrade, 60),
          academicYear: clampText(targetYear, 32),
          teacherId,
          teacherName,
          creditHours: 4,
          description: `مقرر ${cleanTitle} بإشراف ${teacherName} لـ ${targetGrade}.`,
          isActive: true,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setQuickCourseCode('');
        setQuickCourseTitle('');
        setStatusMsg(
          `تم إضافة الأستاذ (${teacherName}) وإنشاء مقرر (${cleanTitle}) ضمن ${targetGrade} (${targetYear}).`,
        );
      }
      setTargetTeacherCustomName('');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'courses');
      setErrorMsg('تعذر إتمام تعيين الأستاذ على المرحلة والمقرر.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Hierarchy Explorer: Stage -> Study Year -> Academic Year */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 lg:p-7 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-sky-700">
              شجرة الربط الأكاديمي · المرحلة ← السنة الدراسية ← المقررات ← الأساتذة والطلاب
            </p>
            <h2 className="text-2xl font-bold text-slate-900 font-display">
              تنظيم المقررات وربط الطلاب والأساتذة بالمراحل والسنوات الدراسية
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span>
              مقررات السنة المختارة:{' '}
              <strong className="font-mono-nums text-slate-900">
                {coursesInSelectedYear.length}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الطلاب المسجلون هنا:{' '}
              <strong className="font-mono-nums text-slate-900">
                {
                  combinedStudents.filter(
                    (s) =>
                      s.stage === selectedStage &&
                      s.gradeLevel === selectedGrade &&
                      s.academicYear === selectedYear,
                  ).length
                }
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              إجمالي مقررات المنصة:{' '}
              <strong className="font-mono-nums text-slate-900">{courses.length}</strong>
            </span>
          </div>
        </div>

        {/* Step 1: Stage Selector */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-500">
            1. اختر المرحلة الدراسية
          </label>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(['primary', 'middle', 'high', 'university'] as AcademicStage[]).map((stage) => {
              const active = selectedStage === stage;
              const stageCount = courses.filter((c) => c.stage === stage).length;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => handleStageChange(stage)}
                  className={`text-right p-3.5 rounded-lg border transition-colors ${
                    active
                      ? 'bg-sky-50/80 border-sky-700 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                  }`}
                >
                  <p className="text-sm font-bold font-display">{STAGE_LABELS[stage]}</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono-nums">
                    {stageCount} مقرر · {STAGE_GRADES[stage].length} سنوات/صفوف
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2 & 3: Grade Level (Study Year) + Academic Year */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100 items-end">
          <div className="lg:col-span-8 space-y-2">
            <label className="block text-xs font-semibold text-slate-500">
              2. اختر السنة / الصف الدراسي التابع لـ ({STAGE_LABELS[selectedStage]})
            </label>
            <div className="flex flex-wrap gap-2">
              {STAGE_GRADES[selectedStage].map((grade) => {
                const active = selectedGrade === grade;
                const count = courses.filter(
                  (c) =>
                    c.stage === selectedStage &&
                    c.gradeLevel === grade &&
                    c.academicYear === selectedYear,
                ).length;
                return (
                  <button
                    key={grade}
                    type="button"
                    onClick={() => setSelectedGrade(grade)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {grade} (<span className="font-mono-nums">{count}</span>)
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-semibold text-slate-500">
              3. العام الدراسي
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            >
              {ACADEMIC_YEARS.map((y) => (
                <option key={y} value={y}>
                  العام الدراسي {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Permission info banner for non-editors */}
      {!canManage && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950">
          <p>
            أنت الآن في وضع استعراض الهيكل الأكاديمي. لإضافة مقررات أو تعيين أساتذة أو ربط طلاب،
            سجّل الدخول بحساب المعلم أو المشرف أو مدير النظام.
          </p>
          {!user && (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0"
            >
              تسجيل الدخول للإدارة
            </button>
          )}
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('courses_teachers')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'courses_teachers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            مقررات السنة وتعيين الأساتذة ({coursesInSelectedYear.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('students_linking')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'students_linking'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            ربط الطلاب بالمرحلة والسنة والمقررات ({filteredStudents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('teachers_matrix')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'teachers_matrix'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            إضافة وتوزيع الأساتذة على المراحل والسنوات ({teacherMatrix.length})
          </button>
        </div>

        <p className="text-xs text-slate-500">
          المسار النشط: {STAGE_LABELS[selectedStage]} · {selectedGrade}
        </p>
      </div>

      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: Courses of Selected Year + Teacher Assignment */}
      {activeTab === 'courses_teachers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateCourse}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Plus className="w-5 h-5 text-sky-700" />
              <h3 className="text-lg font-bold font-display">
                إضافة مقرر وتعيين أستاذ للسنة الدراسية
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
              سيُربط المقرر تلقائياً بـ: <strong>{STAGE_LABELS[selectedStage]}</strong> ←{' '}
              <strong>{selectedGrade}</strong> ←{' '}
              <strong className="font-mono-nums">{selectedYear}</strong>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                dir="ltr"
                value={crsCode}
                onChange={(e) => setCrsCode(e.target.value.toUpperCase())}
                placeholder="BIO-12"
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left"
              />
              <input
                type="text"
                required
                minLength={2}
                value={crsTitle}
                onChange={(e) => setCrsTitle(e.target.value)}
                placeholder="اسم المقرر (مثال: الأحياء)"
                className="sm:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <select
                  value={crsTeacherId}
                  onChange={(e) => setCrsTeacherId(e.target.value)}
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {availableTeachers.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.name} ({t.specialty})
                    </option>
                  ))}
                  <option value="__custom__">إدخال اسم أستاذ جديد يدوياً...</option>
                </select>
              </div>
              <input
                type="number"
                min={1}
                max={20}
                value={crsHours}
                onChange={(e) => setCrsHours(Number(e.target.value))}
                placeholder="الحصص"
                title="عدد الحصص أو الساعات المعتمدة"
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>

            {crsTeacherId === '__custom__' && (
              <input
                type="text"
                required
                minLength={2}
                value={crsCustomTeacherName}
                onChange={(e) => setCrsCustomTeacherName(e.target.value)}
                placeholder="اكتب اسم الأستاذ الكامل (مثال: أ. خالد النور)"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            )}

            <textarea
              rows={3}
              value={crsDesc}
              onChange={(e) => setCrsDesc(e.target.value)}
              placeholder="وصف المقرر والمحاور الأساسية التي يغطيها خلال السنة..."
              className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />

            <button
              type="submit"
              disabled={!canManage || busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-50"
            >
              {busy ? 'جاري الحفظ...' : 'إضافة المقرر وربطه بالأستاذ والسنة'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {coursesInSelectedYear.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
                <Layers className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  لا توجد مقررات مضافة بعد لـ ({selectedGrade} - {selectedYear}).
                </p>
                <p className="text-xs text-slate-500">
                  أضف المقرر الأول من النموذج الجانبي وسيظهر تلقائياً لجميع طلاب هذه السنة الدراسية.
                </p>
              </div>
            ) : (
              coursesInSelectedYear.map((course) => {
                const draft = reassignMap[course.id] || {
                  teacherId: course.teacherId,
                  customName: '',
                };
                return (
                  <div
                    key={course.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          <span className="font-mono-nums font-bold text-sky-700">
                            {course.code}
                          </span>{' '}
                          · {STAGE_LABELS[course.stage]} · {course.gradeLevel} ·{' '}
                          <span className="font-mono-nums">{course.creditHours} حصص/ساعات</span>
                        </p>
                        <h4 className="text-lg font-bold text-slate-900 font-display">
                          {course.title}
                        </h4>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          course.isActive ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {course.isActive ? 'مقرر نشط' : 'موقوف'}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{course.description}</p>

                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-slate-700">
                        <UserCheck className="w-4 h-4 text-sky-700 shrink-0" />
                        <span>
                          الأستاذ المسؤول: <strong className="text-slate-900">{course.teacherName}</strong>
                        </span>
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={draft.teacherId}
                            onChange={(e) =>
                              setReassignMap((prev) => ({
                                ...prev,
                                [course.id]: {
                                  teacherId: e.target.value,
                                  customName: draft.customName,
                                },
                              }))
                            }
                            aria-label={`اختيار أستاذ لمقرر ${course.title}`}
                            className="p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                          >
                            {availableTeachers.map((t) => (
                              <option key={t.uid} value={t.uid}>
                                {t.name}
                              </option>
                            ))}
                            <option value="__custom__">اسم أستاذ آخر...</option>
                          </select>
                          {draft.teacherId === '__custom__' && (
                            <input
                              type="text"
                              value={draft.customName}
                              onChange={(e) =>
                                setReassignMap((prev) => ({
                                  ...prev,
                                  [course.id]: {
                                    teacherId: '__custom__',
                                    customName: e.target.value,
                                  },
                                }))
                              }
                              placeholder="اسم الأستاذ"
                              className="p-2 text-xs bg-slate-50 border border-slate-200 rounded-lg w-36"
                            />
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReassignCourseTeacher(course)}
                            className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                          >
                            تحديث الأستاذ
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleCourseActive(course)}
                            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                          >
                            {course.isActive ? 'تعطيل' : 'تفعيل'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Student Linking (Stage -> Grade -> Academic Year -> Courses) */}
      {activeTab === 'students_linking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveStudentLink}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-900">
                <Link2 className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold font-display">
                  {studentEditTarget.kind === 'new'
                    ? 'ربط وتسجيل طالب جديد'
                    : `تعديل ربط: ${stuName}`}
                </h3>
              </div>
              {studentEditTarget.kind !== 'new' && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentEditTarget({ kind: 'new', id: '' });
                    setStuCode('AFQ-2026-107');
                    setStuName('');
                    setStuPass('');
                    setStuAutoAllCourses(true);
                    setStuSelectedCourseIds([]);
                  }}
                  className="text-xs text-sky-700 hover:underline"
                >
                  طالب جديد
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                dir="ltr"
                disabled={studentEditTarget.kind !== 'new'}
                value={stuCode}
                onChange={(e) => setStuCode(e.target.value.toUpperCase())}
                placeholder="AFQ-2026-106"
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left disabled:opacity-60"
              />
              <input
                type="text"
                required
                minLength={2}
                disabled={studentEditTarget.kind === 'user'}
                value={stuName}
                onChange={(e) => setStuName(e.target.value)}
                placeholder="اسم الطالب الكامل"
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-60"
              />
            </div>

            {studentEditTarget.kind !== 'user' && (
              <input
                type="password"
                minLength={4}
                dir="ltr"
                required={studentEditTarget.kind === 'new'}
                value={stuPass}
                onChange={(e) => setStuPass(e.target.value)}
                placeholder={
                  studentEditTarget.kind === 'new'
                    ? 'كلمة مرور الطالب (4+ خانات)'
                    : 'كلمة مرور جديدة (اتركه فارغاً للإبقاء على الحالية)'
                }
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-left"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={stuStage}
                onChange={(e) => {
                  const next = e.target.value as AcademicStage;
                  setStuStage(next);
                  setStuGrade(STAGE_GRADES[next][0]);
                  setStuSelectedCourseIds([]);
                }}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="primary">{STAGE_LABELS.primary}</option>
                <option value="middle">{STAGE_LABELS.middle}</option>
                <option value="high">{STAGE_LABELS.high}</option>
                <option value="university">{STAGE_LABELS.university}</option>
              </select>
              <select
                value={stuGrade}
                onChange={(e) => {
                  setStuGrade(e.target.value);
                  setStuSelectedCourseIds([]);
                }}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                {STAGE_GRADES[stuStage].map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <select
                value={stuYear}
                onChange={(e) => setStuYear(e.target.value)}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">
                  مقررات ({stuGrade} - {stuYear})
                </p>
                <span className="text-xs text-slate-500 font-mono-nums">
                  {coursesForStudentFormYear.length} متاحة
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="stu_crs_mode"
                    checked={stuAutoAllCourses}
                    onChange={() => setStuAutoAllCourses(true)}
                  />
                  <span>ربط تلقائي بكل مقررات السنة</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="stu_crs_mode"
                    checked={!stuAutoAllCourses}
                    onChange={() => setStuAutoAllCourses(false)}
                  />
                  <span>تحديد مقررات مخصصة</span>
                </label>
              </div>

              {coursesForStudentFormYear.length === 0 ? (
                <p className="text-xs text-slate-500">
                  لم تُضف مقررات خاصة بعد لهذه السنة؛ سيتم ربط الطالب بالمرحلة والصف تلقائياً.
                </p>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto pt-1">
                  {coursesForStudentFormYear.map((c) => {
                    const checked =
                      stuAutoAllCourses || stuSelectedCourseIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className="flex items-center justify-between gap-2 p-2 bg-white border border-slate-200 rounded text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={stuAutoAllCourses}
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setStuSelectedCourseIds((prev) =>
                                  Array.from(new Set([...prev, c.id])),
                                );
                              } else {
                                setStuSelectedCourseIds((prev) =>
                                  prev.filter((id) => id !== c.id),
                                );
                              }
                            }}
                          />
                          <span className="font-semibold text-slate-800">{c.title}</span>
                          <span className="font-mono-nums text-slate-500">({c.code})</span>
                        </span>
                        <span className="text-slate-500">{c.teacherName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!canManage || busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-50"
            >
              {busy ? 'جاري الحفظ...' : 'حفظ ربط الطالب بالمرحلة والسنة والمقررات'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  الطلاب المرتبطون بالمراحل والسنوات والمقررات
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {showAllStudentsAcrossStages
                    ? `عرض جميع الطلاب المسجلين (${filteredStudents.length})`
                    : `طلاب ${selectedGrade} (${selectedYear})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllStudentsAcrossStages((prev) => !prev)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200"
              >
                {showAllStudentsAcrossStages
                  ? `تصفية على ${selectedGrade} فقط`
                  : 'عرض جميع المراحل والسنوات'}
              </button>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                لا يوجد طلاب مسجلون في ({selectedGrade} - {selectedYear}) بعد. استخدم النموذج
                الجانبي لإضافة طالب أو انقر على "عرض جميع المراحل" لنقل طالب حالي.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredStudents.map((stu) => {
                  const resolved = resolveStudentCourses(
                    courses,
                    stu.stage,
                    stu.gradeLevel,
                    stu.academicYear,
                    stu.enrolledCourseIds,
                  );
                  return (
                    <div
                      key={stu.key}
                      className="p-4 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          <span className="font-mono-nums font-bold text-sky-700">
                            {stu.studentCode}
                          </span>{' '}
                          · {STAGE_LABELS[stu.stage]} · {stu.gradeLevel} ·{' '}
                          <span className="font-mono-nums">{stu.academicYear}</span>
                        </p>
                        <p className="text-sm font-bold text-slate-900">{stu.displayName}</p>
                        <p className="text-xs text-slate-600">
                          المقررات المربوطة ({resolved.length}):{' '}
                          {resolved.length > 0
                            ? resolved.map((c) => `${c.title} (${c.teacherName})`).join(' · ')
                            : 'بانتظار إضافة مقررات لهذه السنة'}
                        </p>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => handleLoadStudentForEdit(stu)}
                          className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
                        >
                          تعديل السنة والمقررات
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Teachers Assignment to Stage -> Grade -> Courses */}
      {activeTab === 'teachers_matrix' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleQuickAssignTeacher}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <UserCheck className="w-5 h-5 text-sky-700" />
              <h3 className="text-lg font-bold font-display">
                إضافة أستاذ إلى المرحلة والسنة والمقررات
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              اختر الأستاذ ثم حدد المرحلة والسنة الدراسية والمقرر لتكليفه بالتدريس فيه مباشرة.
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                1. الأستاذ أو المحاضر
              </label>
              <select
                value={targetTeacherUid}
                onChange={(e) => setTargetTeacherUid(e.target.value)}
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {availableTeachers.map((t) => (
                  <option key={t.uid} value={t.uid}>
                    {t.name} ({t.specialty})
                  </option>
                ))}
                {usersList
                  .filter((u) => u.role === 'student' || u.role === 'staff')
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} (ترقية إلى أستاذ)
                    </option>
                  ))}
                <option value="__custom__">إدخال اسم أستاذ جديد...</option>
              </select>
              {targetTeacherUid === '__custom__' && (
                <input
                  type="text"
                  required
                  value={targetTeacherCustomName}
                  onChange={(e) => setTargetTeacherCustomName(e.target.value)}
                  placeholder="اسم الأستاذ الجديد"
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                2. المرحلة ← السنة الدراسية ← العام الدراسي
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={targetStage}
                  onChange={(e) => {
                    const next = e.target.value as AcademicStage;
                    setTargetStage(next);
                    setTargetGrade(STAGE_GRADES[next][0]);
                    setTargetExistingCourseId('');
                  }}
                  className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="primary">{STAGE_LABELS.primary}</option>
                  <option value="middle">{STAGE_LABELS.middle}</option>
                  <option value="high">{STAGE_LABELS.high}</option>
                  <option value="university">{STAGE_LABELS.university}</option>
                </select>
                <select
                  value={targetGrade}
                  onChange={(e) => {
                    setTargetGrade(e.target.value);
                    setTargetExistingCourseId('');
                  }}
                  className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {STAGE_GRADES[targetStage].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <select
                  value={targetYear}
                  onChange={(e) => setTargetYear(e.target.value)}
                  className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                >
                  {ACADEMIC_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">3. المقرر الدراسي</label>
              <div className="flex gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="assign_crs_mode"
                    checked={assignTeacherMode === 'existing_course'}
                    onChange={() => setAssignTeacherMode('existing_course')}
                  />
                  <span>تعيين على مقرر حالي</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="assign_crs_mode"
                    checked={assignTeacherMode === 'new_course'}
                    onChange={() => setAssignTeacherMode('new_course')}
                  />
                  <span>إنشاء مقرر جديد للأستاذ</span>
                </label>
              </div>

              {assignTeacherMode === 'existing_course' ? (
                <select
                  value={targetExistingCourseId || coursesForQuickTeacherYear[0]?.id || ''}
                  onChange={(e) => setTargetExistingCourseId(e.target.value)}
                  className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {coursesForQuickTeacherYear.length === 0 ? (
                    <option value="">لا توجد مقررات في هذه السنة بعد</option>
                  ) : (
                    coursesForQuickTeacherYear.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.code}) — الحالي: {c.teacherName}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={quickCourseCode}
                    onChange={(e) => setQuickCourseCode(e.target.value.toUpperCase())}
                    placeholder="CHM-12"
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left"
                  />
                  <input
                    type="text"
                    required
                    value={quickCourseTitle}
                    onChange={(e) => setQuickCourseTitle(e.target.value)}
                    placeholder="اسم المقرر (الكيمياء)"
                    className="col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!canManage || busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-50"
            >
              {busy ? 'جاري التعيين...' : 'اعتماد إضافة الأستاذ للمرحلة والسنة والمقرر'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {teacherMatrix.map((entry) => (
              <div
                key={entry.teacherName}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-lg font-bold text-slate-900 font-display">
                    {entry.teacherName}
                  </h4>
                  <span className="text-xs text-slate-500 font-mono-nums">
                    {entry.courses.length} مقرر · {entry.stagesCount} مراحل
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {entry.courses.map((c) => (
                    <div
                      key={c.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800">
                        {c.title} <span className="font-mono-nums text-sky-700">({c.code})</span>
                      </span>
                      <span className="text-slate-600">
                        {STAGE_LABELS[c.stage]} ← {c.gradeLevel} ←{' '}
                        <span className="font-mono-nums">{c.academicYear}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
