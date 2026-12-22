import React, { useMemo, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  GraduationCap,
  Play,
  Printer,
  Receipt,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  matchesStudentGrade,
  resolveStudentCourses,
  saveLocalAssignmentSubmission,
  saveLocalStudentActivity,
} from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  ACTIVITY_CATEGORY_LABELS,
  AcademicStage,
  ActivityCategory,
  Assignment,
  AssignmentSubmission,
  Course,
  ExamSubmission,
  FINANCE_CATEGORY_LABELS,
  FinanceRecord,
  Lecture,
  OnlineExam,
  STAGE_GRADES,
  StudentActivity,
  StudentFeePlan,
  VALIDATION_LIMITS,
} from '../types/platform';

interface StudentAcademicSpaceProps {
  courses: Course[];
  lectures: Lecture[];
  assignments: Assignment[];
  assignmentSubmissions: AssignmentSubmission[];
  exams: OnlineExam[];
  examSubmissions: ExamSubmission[];
  activities: StudentActivity[];
  feePlans?: StudentFeePlan[];
  tuitionRecords?: FinanceRecord[];
  onRefresh: () => Promise<void>;
  onLocalDataChanged: () => void;
  onOpenExams: () => void;
  onOpenLogin: () => void;
}

export function StudentAcademicSpace({
  courses,
  lectures,
  assignments,
  assignmentSubmissions,
  exams,
  examSubmissions,
  activities,
  feePlans = [],
  tuitionRecords = [],
  onRefresh,
  onLocalDataChanged,
  onOpenExams,
  onOpenLogin,
}: StudentAcademicSpaceProps) {
  const { user, profile, studentSession, updateOwnProfile } = useAuth();
  const { isEn, tr, stageLabel, gradeLabel, activityCategoryLabel, financeCategoryLabel } = useLanguage();

  const [tab, setTab] = useState<'lectures' | 'assignments' | 'exams' | 'activities' | 'finance'>(
    'lectures',
  );
  const [gradeScopedOnly, setGradeScopedOnly] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [selectedLecture, setSelectedLecture] = useState<Lecture | null>(null);
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Activity form state
  const [actTitle, setActTitle] = useState('');
  const [actCategory, setActCategory] = useState<ActivityCategory>('innovation');
  const [actDesc, setActDesc] = useState('');
  const [actMediaNote, setActMediaNote] = useState('');

  // Quick grade selector for Google-signed-in students missing gradeLevel
  const [editGrade, setEditGrade] = useState('');

  const activeIdentity = useMemo(() => {
    if (studentSession) {
      return {
        uid: studentSession.uid,
        displayName: studentSession.displayName,
        studentCode: studentSession.studentCode,
        stage: studentSession.stage,
        gradeLevel: studentSession.gradeLevel,
        academicYear: studentSession.academicYear,
        enrolledCourseIds: studentSession.enrolledCourseIds,
        isCloud: Boolean(user && profile),
      };
    }
    if (user && profile) {
      const stage: AcademicStage =
        profile.stage === 'all' ? 'high' : profile.stage;
      return {
        uid: user.uid,
        displayName: profile.displayName,
        studentCode: profile.studentCode,
        stage,
        gradeLevel: profile.gradeLevel || STAGE_GRADES[stage][0],
        academicYear: profile.academicYear || ACADEMIC_YEARS[0],
        enrolledCourseIds: profile.enrolledCourseIds,
        isCloud: true,
      };
    }
    return null;
  }, [studentSession, user, profile]);

  const myYearCourses = useMemo(() => {
    if (!activeIdentity) return [];
    return resolveStudentCourses(
      courses,
      activeIdentity.stage,
      activeIdentity.gradeLevel,
      activeIdentity.academicYear,
      activeIdentity.enrolledCourseIds,
    );
  }, [courses, activeIdentity]);

  const selectedCourse = useMemo(
    () => myYearCourses.find((c) => c.id === selectedCourseId) || null,
    [myYearCourses, selectedCourseId],
  );

  const matchesSelectedCourse = (item: { courseId?: string; subject: string }) => {
    if (!selectedCourse) return true;
    if (item.courseId) return item.courseId === selectedCourse.id;
    return item.subject === selectedCourse.title;
  };

  const myLectures = useMemo(() => {
    if (!activeIdentity) return [];
    return lectures.filter((l) => {
      if (l.stage !== activeIdentity.stage) return false;
      if (gradeScopedOnly && !matchesStudentGrade(l.gradeLevel, activeIdentity.gradeLevel)) {
        return false;
      }
      return matchesSelectedCourse(l);
    });
  }, [lectures, activeIdentity, gradeScopedOnly, selectedCourse]);

  const myAssignments = useMemo(() => {
    if (!activeIdentity) return [];
    return assignments.filter((a) => {
      if (a.stage !== activeIdentity.stage) return false;
      if (gradeScopedOnly && !matchesStudentGrade(a.gradeLevel, activeIdentity.gradeLevel)) {
        return false;
      }
      return matchesSelectedCourse(a);
    });
  }, [assignments, activeIdentity, gradeScopedOnly, selectedCourse]);

  const myExams = useMemo(() => {
    if (!activeIdentity) return [];
    return exams.filter((ex) => {
      if (ex.stage !== activeIdentity.stage) return false;
      if (gradeScopedOnly && !matchesStudentGrade(ex.gradeLevel, activeIdentity.gradeLevel)) {
        return false;
      }
      return matchesSelectedCourse(ex);
    });
  }, [exams, activeIdentity, gradeScopedOnly, selectedCourse]);

  const myActivities = useMemo(() => {
    if (!activeIdentity) return [];
    return activities.filter((act) => {
      if (act.studentId === activeIdentity.uid) return true;
      if (act.stage !== activeIdentity.stage) return false;
      if (!gradeScopedOnly) return true;
      return matchesStudentGrade(act.gradeLevel, activeIdentity.gradeLevel);
    });
  }, [activities, activeIdentity, gradeScopedOnly]);

  const myAssignmentSubs = useMemo(() => {
    if (!activeIdentity) return [];
    return assignmentSubmissions.filter(
      (sub) => sub.studentId === activeIdentity.uid || sub.studentName === activeIdentity.displayName,
    );
  }, [assignmentSubmissions, activeIdentity]);

  const myExamSubs = useMemo(() => {
    if (!activeIdentity) return [];
    return examSubmissions.filter(
      (sub) => sub.studentId === activeIdentity.uid || sub.studentName === activeIdentity.displayName,
    );
  }, [examSubmissions, activeIdentity]);

  const myFeePlans = useMemo(() => {
    if (!activeIdentity) return [];
    return feePlans.filter(
      (p) =>
        p.studentId === activeIdentity.uid ||
        p.studentCode.toUpperCase() === activeIdentity.studentCode.toUpperCase(),
    );
  }, [feePlans, activeIdentity]);

  const myFinanceRecords = useMemo(() => {
    if (!activeIdentity) return [];
    const list = tuitionRecords.filter(
      (r) =>
        r.recordType === 'tuition_payment' &&
        (r.studentId === activeIdentity.uid ||
          (r.studentCode &&
            r.studentCode.toUpperCase() === activeIdentity.studentCode.toUpperCase())),
    );
    return [...list].sort((a, b) => (a.installmentNumber || 999) - (b.installmentNumber || 999));
  }, [tuitionRecords, activeIdentity]);

  const myFeeTotals = useMemo(() => {
    const tuition = myFeePlans.reduce((s, p) => s + p.tuitionFee, 0);
    const transport = myFeePlans.reduce((s, p) => s + p.transportFee, 0);
    const discount = myFeePlans.reduce((s, p) => s + p.discountAmount, 0);
    const planTotal = myFeePlans.reduce((s, p) => s + p.totalFee, 0);
    const paid = myFinanceRecords
      .filter((r) => r.status === 'paid')
      .reduce((s, r) => s + r.amount, 0);
    const pending = myFinanceRecords
      .filter((r) => r.status !== 'paid')
      .reduce((s, r) => s + r.amount, 0);
    const totalRequired = planTotal > 0 ? planTotal : paid + pending;
    const remaining = Math.max(0, totalRequired - paid);
    const currencyCode = myFeePlans[0]?.currency || myFinanceRecords[0]?.currency || 'SDG';
    return { tuition, transport, discount, totalRequired, paid, remaining, currencyCode };
  }, [myFeePlans, myFinanceRecords]);

  if (!activeIdentity) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <GraduationCap className="w-10 h-10 text-sky-700 mx-auto" />
        <h2 className="text-2xl font-bold text-slate-900 font-display">
          {tr('بوابة الطالب حسب المرحلة والسنة الدراسية', 'Student Portal by Stage & Academic Year')}
        </h2>
        <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
          {tr(
            'سجّل الدخول باستخدام كود الطالب وكلمة المرور للوصول المباشر إلى محاضرات مرحلتك وسنتك الدراسية، وحل الواجبات والامتحانات، ورفع مشاريعك وأنشطتك الطلابية.',
            'Sign in with your student code and password to access your stage lectures, submit assignments and exams, and upload student projects.',
          )}
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
        >
          {tr('دخول الطالب بكود الطالب وكلمة المرور', 'Student Sign-In with Code & Password')}
        </button>
      </div>
    );
  }

  const handleSubmitHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment) return;
    const cleanAnswer = clampText(answerText, VALIDATION_LIMITS.LONG_TEXT_MAX);
    if (cleanAnswer.length < 3) return;

    setBusy(true);
    setFeedbackMsg(null);
    try {
      if (user && profile) {
        await addDoc(collection(db, 'assignment_submissions'), {
          assignmentId: selectedAssignment.id,
          assignmentTitle: clampText(selectedAssignment.title, VALIDATION_LIMITS.TITLE_MAX),
          studentId: user.uid,
          studentName: clampText(activeIdentity.displayName, VALIDATION_LIMITS.NAME_MAX),
          stage: selectedAssignment.stage,
          answerText: cleanAnswer,
          ...(attachmentUrl.trim()
            ? { attachmentUrl: clampText(attachmentUrl, VALIDATION_LIMITS.URL_MAX) }
            : {}),
          status: 'submitted',
          score: 0,
          maxScore: selectedAssignment.maxScore,
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await onRefresh();
      } else {
        saveLocalAssignmentSubmission({
          id: `local_asg_${Date.now()}`,
          assignmentId: selectedAssignment.id,
          assignmentTitle: selectedAssignment.title,
          studentId: activeIdentity.uid,
          studentName: activeIdentity.displayName,
          stage: selectedAssignment.stage,
          answerText: cleanAnswer,
          ...(attachmentUrl.trim() ? { attachmentUrl: attachmentUrl.trim() } : {}),
          status: 'submitted',
          score: 0,
          maxScore: selectedAssignment.maxScore,
        });
        onLocalDataChanged();
      }
      setAnswerText('');
      setAttachmentUrl('');
      setSelectedAssignment(null);
      setFeedbackMsg(
        tr('تم تسليم حل الواجب بنجاح ضمن ملفك الدراسي.', 'Assignment submitted successfully to your academic record.'),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'assignment_submissions');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedbackMsg(null);
    try {
      if (user && profile) {
        await addDoc(collection(db, 'student_activities'), {
          title: clampText(actTitle, VALIDATION_LIMITS.TITLE_MAX),
          category: actCategory,
          stage: activeIdentity.stage,
          gradeLevel: clampText(activeIdentity.gradeLevel, 60),
          academicYear: clampText(activeIdentity.academicYear, 32),
          description: clampText(actDesc, 1500),
          ...(actMediaNote.trim() ? { mediaNote: clampText(actMediaNote, 300) } : {}),
          studentId: user.uid,
          studentName: clampText(activeIdentity.displayName, VALIDATION_LIMITS.NAME_MAX),
          status: 'pending',
          isPublished: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await onRefresh();
      } else {
        saveLocalStudentActivity({
          id: `local_act_${Date.now()}`,
          title: clampText(actTitle, VALIDATION_LIMITS.TITLE_MAX),
          category: actCategory,
          stage: activeIdentity.stage,
          gradeLevel: activeIdentity.gradeLevel,
          academicYear: activeIdentity.academicYear,
          description: clampText(actDesc, 1500),
          ...(actMediaNote.trim() ? { mediaNote: clampText(actMediaNote, 300) } : {}),
          studentId: activeIdentity.uid,
          studentName: activeIdentity.displayName,
          status: 'pending',
          isPublished: true,
        });
        onLocalDataChanged();
      }
      setActTitle('');
      setActDesc('');
      setActMediaNote('');
      setFeedbackMsg(
        tr('تم رفع نشاطك وإضافته إلى سجل العام الدراسي بنجاح.', 'Your activity has been added to your academic year record.'),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'student_activities');
    } finally {
      setBusy(false);
    }
  };

  const activeLec = selectedLecture || myLectures[0] || null;

  return (
    <div className="space-y-8">
      {/* Academic Year & Student Identity Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 lg:p-7 space-y-6 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-sky-700">
              {tr('ملف الطالب للعام الدراسي', 'Student record for academic year')}{' '}
              <span className="font-mono-nums">{activeIdentity.academicYear}</span> ·{' '}
              {tr('كود الطالب', 'Student Code')}{' '}
              <span className="font-mono-nums font-bold">{activeIdentity.studentCode}</span>
            </p>
            <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 font-display">
              {tr('مرحباً', 'Welcome')} {activeIdentity.displayName}
            </h1>
            <p className="text-sm text-slate-600">
              {stageLabel(activeIdentity.stage)} · {gradeLabel(activeIdentity.gradeLevel)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setGradeScopedOnly((prev) => !prev)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                gradeScopedOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {gradeScopedOnly
                ? tr(
                    `عرض مقررات ${activeIdentity.gradeLevel} فقط`,
                    `Showing ${gradeLabel(activeIdentity.gradeLevel)} only`,
                  )
                : tr(
                    `عرض كل مقررات ${stageLabel(activeIdentity.stage)}`,
                    `Showing all ${stageLabel(activeIdentity.stage)}`,
                  )}
            </button>

            {user && profile && !studentSession && (
              <div className="flex items-center gap-2">
                <select
                  value={editGrade || activeIdentity.gradeLevel}
                  onChange={async (e) => {
                    const nextGrade = e.target.value;
                    setEditGrade(nextGrade);
                    await updateOwnProfile(
                      profile.displayName,
                      activeIdentity.stage,
                      nextGrade,
                      activeIdentity.academicYear,
                    );
                  }}
                  aria-label={tr('تحديث الصف الدراسي', 'Update grade level')}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
                >
                  {STAGE_GRADES[activeIdentity.stage].map((g) => (
                    <option key={g} value={g}>
                      {gradeLabel(g)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* 4 Academic KPI Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
            <p className="text-xs text-slate-500">{tr('محاضرات صفك الدراسي', 'Your Grade Lectures')}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
              {myLectures.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
            <p className="text-xs text-slate-500">{tr('الواجبات المقررة / المسلمة', 'Assigned / Submitted')}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
              {myAssignments.length} / {myAssignmentSubs.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
            <p className="text-xs text-slate-500">{tr('الامتحانات الإلكترونية', 'Online Exams')}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
              {myExams.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/80">
            <p className="text-xs text-slate-500">{tr('مقررات سنتك / أنشطتك', 'Courses / Activities')}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
              {myYearCourses.length} / {myActivities.length}
            </p>
          </div>
        </div>
      </section>

      {/* Courses Linked to Student's Stage & Study Year */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 font-display">
              {tr('المقررات الدراسية المربوطة بـ', 'Courses linked to')} (
              {gradeLabel(activeIdentity.gradeLevel)} · {activeIdentity.academicYear})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {tr(
                'اضغط على أي مقرر لتصفية المحاضرات والواجبات والامتحانات الخاصة به فقط.',
                'Click any course to filter its lectures, assignments, and exams.',
              )}
            </p>
          </div>
          {selectedCourseId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCourseId('all')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
            >
              {tr('عرض كل مقررات السنة', 'Show all year courses')} ({myYearCourses.length})
            </button>
          )}
        </div>

        {myYearCourses.length === 0 ? (
          <p className="text-sm text-slate-500">
            {tr(
              'لم تُربط مقررات محددة لهذه السنة بعد؛ تُعرض كل محتويات صفك الدراسي أدناه.',
              'No specific courses are linked to this year yet; showing all grade content below.',
            )}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {myYearCourses.map((crs) => {
              const active = selectedCourseId === crs.id;
              return (
                <button
                  key={crs.id}
                  type="button"
                  onClick={() =>
                    setSelectedCourseId((prev) => (prev === crs.id ? 'all' : crs.id))
                  }
                  className={`${isEn ? 'text-left' : 'text-right'} p-4 rounded-xl border transition-colors space-y-1.5 ${
                    active
                      ? 'bg-sky-50/80 border-sky-600'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs text-slate-500">
                    <span className="font-mono-nums font-bold text-sky-700">{crs.code}</span> ·{' '}
                    <span className="font-mono-nums">
                      {crs.creditHours} {tr('حصص', 'hrs')}
                    </span>
                  </p>
                  <p className="text-base font-bold text-slate-900 font-display">{crs.title}</p>
                  <p className="text-xs text-slate-600">
                    {tr('أستاذ المقرر:', 'Instructor:')} {crs.teacherName}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['lectures', `${tr('محاضراتي', 'Lectures')} (${myLectures.length})`],
              ['assignments', `${tr('واجباتي', 'Assignments')} (${myAssignments.length})`],
              ['exams', `${tr('امتحاناتي', 'Exams')} (${myExams.length})`],
              ['activities', `${tr('رفع أنشطتي', 'My Activities')} (${myActivities.length})`],
              ['finance', tr('الرسوم وكشف الحساب', 'Fees & Statement')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <p className="text-xs text-slate-500">
          {tr('كل المحتوى مخصص تلقائياً لصفك وسنتك الدراسية', 'All content is tailored to your grade')} (
          {gradeLabel(activeIdentity.gradeLevel)})
        </p>
      </div>

      {feedbackMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* TAB 1: My Stage/Grade Lectures */}
      {tab === 'lectures' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            {myLectures.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                {tr(
                  'لا توجد محاضرات منشورة حالياً لهذا الصف الدراسي. يمكنك عرض كل صفوف المرحلة من الزر أعلاه.',
                  'No lectures published for this grade yet. You can view all grades using the button above.',
                )}
              </div>
            ) : (
              myLectures.map((lec) => {
                const isSelected = activeLec?.id === lec.id;
                return (
                  <button
                    key={lec.id}
                    type="button"
                    onClick={() => setSelectedLecture(lec)}
                    className={`w-full ${isEn ? 'text-left' : 'text-right'} rounded-xl p-5 border transition-colors ${
                      isSelected
                        ? 'bg-sky-50/70 border-sky-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                      <span>
                        {lec.subject} · {lec.gradeLevel ? gradeLabel(lec.gradeLevel) : stageLabel(lec.stage)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-nums">
                        <Clock className="w-3.5 h-3.5" />
                        {lec.durationMinutes} {tr('د', 'm')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 font-display">{lec.title}</h3>
                    <p className="text-sm text-slate-600 mt-1 line-clamp-2">{lec.description}</p>
                    <p className="text-xs text-slate-500 mt-2.5">
                      {tr('المحاضر:', 'Lecturer:')} {lec.teacherName}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sky-700">
              <BookOpen className="w-5 h-5" />
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {activeLec ? activeLec.title : tr('معاينة المحاضرة', 'Lecture Preview')}
              </h3>
            </div>
            {activeLec ? (
              <>
                <p className="text-xs text-slate-500">
                  {activeLec.teacherName} · {activeLec.subject} ·{' '}
                  <span className="font-mono-nums">
                    {activeLec.durationMinutes} {tr('دقيقة', 'min')}
                  </span>
                </p>
                <p className="text-sm text-slate-700 leading-relaxed">{activeLec.description}</p>
                {activeLec.attachmentName && (
                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                    {tr('المرفق التعليمي:', 'Attachment:')} {activeLec.attachmentName}
                  </p>
                )}
                {activeLec.videoUrl && (
                  <a
                    href={activeLec.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    {tr('مشاهدة المحاضرة المرئية', 'Watch Video Lecture')}
                  </a>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">
                {tr('اختر محاضرة من القائمة لعرض تفاصيلها.', 'Select a lecture from the list to view details.')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: My Stage/Grade Assignments + Inline Submission */}
      {tab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            {myAssignments.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                {tr('لا توجد واجبات مطلوبة حالياً لصفك الدراسي.', 'No assignments due for your grade right now.')}
              </div>
            ) : (
              myAssignments.map((asg) => {
                const submitted = myAssignmentSubs.find((s) => s.assignmentId === asg.id);
                const isSelected = selectedAssignment?.id === asg.id;
                return (
                  <div
                    key={asg.id}
                    className={`bg-white border rounded-xl p-6 space-y-3 ${
                      isSelected ? 'border-sky-600' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {asg.subject} · {asg.gradeLevel ? gradeLabel(asg.gradeLevel) : stageLabel(asg.stage)}
                      </span>
                      <span className="font-mono-nums">
                        {tr('آخر موعد:', 'Due:')} {asg.dueDate} · {asg.maxScore} {tr('درجة', 'pts')}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 font-display">{asg.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{asg.instructions}</p>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {submitted
                          ? submitted.status === 'graded'
                            ? `${tr('تم التقييم:', 'Graded:')} ${submitted.score} / ${submitted.maxScore}`
                            : tr('تم التسليم وبانتظار مراجعة المعلم', 'Submitted, awaiting review')
                          : `${tr('المعلم:', 'Teacher:')} ${asg.teacherName}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedAssignment(asg)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                      >
                        <FileCheck2 className="w-4 h-4" />
                        {submitted ? tr('إرسال تسليم جديد', 'Resubmit') : tr('رفع حل الواجب', 'Submit Answer')}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleSubmitHomework}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {selectedAssignment
                  ? tr(`تسليم: ${selectedAssignment.title}`, `Submit: ${selectedAssignment.title}`)
                  : tr('اختر واجباً من القائمة لتسليم حلك', 'Select an assignment to submit')}
              </h3>
              <textarea
                rows={4}
                required
                disabled={!selectedAssignment}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder={tr('اكتب خطوات الحل أو الإجابة الكاملة...', 'Write your complete answer...')}
                className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50"
              />
              <input
                type="url"
                dir="ltr"
                disabled={!selectedAssignment}
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                placeholder={tr('رابط ملف الحل أو المستند (اختياري)', 'Attachment URL (optional)')}
                className={`w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50 ${isEn ? 'text-left' : 'text-right'}`}
              />
              <button
                type="submit"
                disabled={!selectedAssignment || busy}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-50"
              >
                {busy ? tr('جاري التسليم...', 'Submitting...') : tr('تسليم الواجب', 'Submit Assignment')}
              </button>
            </form>

            {myAssignmentSubs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900 font-display">
                  {tr('واجباتك المسلمة', 'Your Submissions')}
                </h4>
                <div className="divide-y divide-slate-100 text-xs">
                  {myAssignmentSubs.map((sub) => (
                    <div key={sub.id} className="py-2.5 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">{sub.assignmentTitle}</span>
                      <span className="font-mono-nums font-semibold text-sky-700">
                        {sub.status === 'graded' ? `${sub.score} / ${sub.maxScore}` : tr('تم التسليم', 'Submitted')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: My Stage/Grade Exams */}
      {tab === 'exams' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {myExams.length === 0 ? (
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                {tr('لا توجد امتحانات مجدولة حالياً لهذا الصف.', 'No exams scheduled for this grade yet.')}
              </div>
            ) : (
              myExams.map((exam) => (
                <div
                  key={exam.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                      {exam.subject} · {exam.gradeLevel ? gradeLabel(exam.gradeLevel) : stageLabel(exam.stage)} ·{' '}
                      <span className="font-mono-nums">
                        {exam.durationMinutes} {tr('دقيقة', 'min')}
                      </span>
                    </p>
                    <h3 className="text-lg font-bold text-slate-900 font-display">{exam.title}</h3>
                    <p className="text-xs text-slate-600">
                      {tr('عدد الأسئلة:', 'Questions:')}{' '}
                      <span className="font-mono-nums">{exam.questions.length}</span> ·{' '}
                      {tr('الدرجة الكلية:', 'Total:')}{' '}
                      <span className="font-mono-nums">{exam.totalPoints}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenExams}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    {tr('دخول قاعة الامتحان', 'Enter Exam Hall')}
                  </button>
                </div>
              ))
            )}
          </div>

          {myExamSubs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900 font-display">
                {tr('نتائج امتحاناتك', 'Your Exam Results')}
              </h3>
              <div className="divide-y divide-slate-100 text-sm">
                {myExamSubs.map((sub) => (
                  <div key={sub.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{sub.examTitle}</p>
                      <p className="text-xs text-slate-500">{sub.subject}</p>
                    </div>
                    <span className="font-mono-nums font-bold text-emerald-700">
                      {sub.finalScore} / {sub.totalPoints}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Upload Student Activities */}
      {tab === 'activities' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleUploadActivity}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Sparkles className="w-5 h-5 text-sky-700" />
              <h3 className="text-lg font-bold font-display">
                {tr('رفع نشاط أو مشروع للعام الدراسي', 'Upload Activity or Project')}
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              {tr('سيُسجَّل النشاط باسمك', 'Recorded under')} ({activeIdentity.displayName}){' '}
              {tr('ولصفك', 'for')} ({gradeLabel(activeIdentity.gradeLevel)}).
            </p>

            <input
              type="text"
              required
              minLength={3}
              value={actTitle}
              onChange={(e) => setActTitle(e.target.value)}
              placeholder={tr('عنوان النشاط أو المشروع الإبداعي', 'Activity or project title')}
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <select
              value={actCategory}
              onChange={(e) => setActCategory(e.target.value as ActivityCategory)}
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {activityCategoryLabel(cat)}
                </option>
              ))}
            </select>
            <textarea
              rows={4}
              required
              minLength={5}
              value={actDesc}
              onChange={(e) => setActDesc(e.target.value)}
              placeholder={tr('اشرح فكرة النشاط وخطوات التنفيذ والأثر التعليمي...', 'Explain your project idea and impact...')}
              className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={actMediaNote}
              onChange={(e) => setActMediaNote(e.target.value)}
              placeholder={tr('مرفق أو رابط العرض (اختياري)', 'Attachment or presentation link (optional)')}
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
            >
              <Upload className="w-4 h-4" />
              {busy ? tr('جاري الرفع...', 'Uploading...') : tr('رفع ونشر النشاط', 'Publish Activity')}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {myActivities.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                {tr(
                  'لم تُرفع أنشطة لهذا الصف بعد. شارك مشروعك الأول عبر النموذج الجانبي!',
                  'No activities uploaded for this grade yet. Share your first project!',
                )}
              </div>
            ) : (
              myActivities.map((act) => (
                <div
                  key={act.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {activityCategoryLabel(act.category)} ·{' '}
                      {act.gradeLevel ? gradeLabel(act.gradeLevel) : stageLabel(act.stage)}
                    </span>
                    <span
                      className={
                        act.status === 'featured'
                          ? 'text-emerald-700 font-semibold inline-flex items-center gap-1'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {act.status === 'featured' && <Award className="w-3.5 h-3.5" />}
                      {act.status === 'featured'
                        ? tr('نشاط مميز ومعتمد', 'Featured & Approved')
                        : tr('بانتظار مراجعة المعلم', 'Pending Review')}
                    </span>
                  </div>
                  <h4 className="text-base font-bold text-slate-900 font-display">{act.title}</h4>
                  <p className="text-sm text-slate-700 leading-relaxed">{act.description}</p>
                  {act.mediaNote && (
                    <p className="text-xs text-slate-500">
                      {tr('المرفق:', 'Attachment:')} {act.mediaNote}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                    {tr('بواسطة:', 'By:')} {act.studentName}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Student Financial Plan, Installments & Printable Account Statement */}
      {tab === 'finance' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <Receipt className="w-6 h-6 text-sky-700 shrink-0" />
              <div>
                <h3 className="text-xl font-bold text-slate-900 font-display">
                  {tr('كشف حساب الطالب للرسوم الدراسية والترحيل', 'Student Tuition & Transport Statement')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeIdentity.displayName} · {tr('كود', 'Code')}{' '}
                  <span className="font-mono-nums">{activeIdentity.studentCode}</span> ·{' '}
                  {stageLabel(activeIdentity.stage)} · {gradeLabel(activeIdentity.gradeLevel)} (
                  <span className="font-mono-nums">{activeIdentity.academicYear}</span>)
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="print:hidden inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              <Printer className="w-4 h-4" />
              {tr('طباعة كشف الحساب', 'Print Statement')}
            </button>
          </div>

          {myFeePlans[0]?.transportRoute && (
            <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-4 py-2.5">
              {tr('خط الترحيل المعتمد:', 'Assigned transport route:')} {myFeePlans[0].transportRoute}
            </p>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs text-slate-500">{tr('رسوم الدراسة', 'Tuition Fee')}</p>
              <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                {myFeeTotals.tuition.toLocaleString()} {myFeeTotals.currencyCode}
              </p>
              {myFeeTotals.discount > 0 && (
                <p className="text-xs text-emerald-700 mt-0.5 font-mono-nums">
                  {tr('خصم:', 'Discount:')} -{myFeeTotals.discount.toLocaleString()}
                </p>
              )}
            </div>
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs text-slate-500">{tr('رسوم الترحيل', 'Transport Fee')}</p>
              <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                {myFeeTotals.transport.toLocaleString()} {myFeeTotals.currencyCode}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
              <p className="text-xs text-emerald-800">{tr('المسدد حتى الآن', 'Paid to Date')}</p>
              <p className="text-xl font-bold text-emerald-700 mt-1 font-mono-nums">
                {myFeeTotals.paid.toLocaleString()} {myFeeTotals.currencyCode}
              </p>
            </div>
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60">
              <p className="text-xs text-slate-600">{tr('الرصيد المتبقي', 'Remaining Balance')}</p>
              <p
                className={`text-xl font-bold mt-1 font-mono-nums ${
                  myFeeTotals.remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                }`}
              >
                {myFeeTotals.remaining.toLocaleString()} {myFeeTotals.currencyCode}
              </p>
            </div>
          </div>

          {myFinanceRecords.length === 0 ? (
            <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-6 text-center">
              {tr(
                'لا توجد أقساط أو إيصالات رسوم مرتبطة بهذا الكود حالياً؛ يمكنك مراجعة الإدارة المالية لربط خطة الرسوم والترحيل.',
                'No installments or receipts linked to this code yet; contact finance to link a fee plan.',
              )}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className={`w-full text-sm ${isEn ? 'text-left' : 'text-right'} border border-slate-200 rounded-lg`}>
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-3 px-3 font-medium">{tr('القسط', 'Installment')}</th>
                    <th className="py-3 px-3 font-medium">{tr('تاريخ الاستحقاق', 'Due Date')}</th>
                    <th className="py-3 px-3 font-medium">{tr('البيان والتصنيف', 'Description')}</th>
                    <th className="py-3 px-3 font-medium">{tr('رقم الإيصال', 'Receipt #')}</th>
                    <th className="py-3 px-3 font-medium">{tr('المبلغ', 'Amount')}</th>
                    <th className="py-3 px-3 font-medium">{tr('الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myFinanceRecords.map((rec, idx) => (
                    <tr key={rec.id}>
                      <td className="py-3 px-3 font-mono-nums text-xs text-slate-700">
                        {rec.installmentNumber
                          ? `${rec.installmentNumber} / ${rec.totalInstallments || myFeePlans[0]?.installmentCount || rec.installmentNumber}`
                          : idx + 1}
                      </td>
                      <td className="py-3 px-3 font-mono-nums text-xs text-slate-600">
                        {rec.dueDate || '—'}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-slate-900">{rec.title}</p>
                        <p className="text-xs text-slate-500">
                          {financeCategoryLabel(rec.category)}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono-nums text-xs text-slate-700">
                        {rec.receiptNumber}
                      </td>
                      <td className="py-3 px-3 font-mono-nums font-bold text-slate-900">
                        {rec.amount.toLocaleString()} {rec.currency}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span
                          className={
                            rec.status === 'paid'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {rec.status === 'paid' ? tr('مسدد', 'Paid') : tr('مستحق السداد', 'Due')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
