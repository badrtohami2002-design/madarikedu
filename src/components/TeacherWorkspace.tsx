import React, { useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { KeyRound, Plus, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  AssignmentSubmission,
  Course,
  ExamQuestion,
  ExamSubmission,
  STAGE_GRADES,
  StudentAccountRecord,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/platform';
import { ParsedExamTemplate } from '../lib/examTemplate';
import { ExamTemplatePanel } from './ExamTemplatePanel';

interface TeacherWorkspaceProps {
  courses?: Course[];
  assignmentSubmissions: AssignmentSubmission[];
  examSubmissions: ExamSubmission[];
  students: UserProfile[];
  studentAccounts?: StudentAccountRecord[];
  onRefresh: () => Promise<void>;
  onOpenCurriculum?: () => void;
}

export function TeacherWorkspace({
  courses = [],
  assignmentSubmissions,
  examSubmissions,
  students,
  studentAccounts = [],
  onRefresh,
  onOpenCurriculum,
}: TeacherWorkspaceProps) {
  const { user, profile, isAdmin, signInWithGoogle, createStudentAccount } = useAuth();
  const { isEn, tr, stageLabel, gradeLabel, behaviorLabel } = useLanguage();
  const canTeach = isAdmin || profile?.role === 'teacher';

  const [tab, setTab] = useState<
    'lecture' | 'assignment' | 'exam' | 'grading' | 'evaluate' | 'student_accounts'
  >('lecture');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Lecture form
  const [lecTitle, setLecTitle] = useState('');
  const [lecSubject, setLecSubject] = useState('');
  const [lecCourseId, setLecCourseId] = useState('');
  const [lecStage, setLecStage] = useState<AcademicStage>('high');
  const [lecGrade, setLecGrade] = useState('الصف الثالث الثانوي');
  const [lecYear, setLecYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [lecDuration, setLecDuration] = useState(40);
  const [lecVideoUrl, setLecVideoUrl] = useState('');
  const [lecAttachment, setLecAttachment] = useState('');
  const [lecDesc, setLecDesc] = useState('');

  // Assignment form
  const [asgTitle, setAsgTitle] = useState('');
  const [asgSubject, setAsgSubject] = useState('');
  const [asgCourseId, setAsgCourseId] = useState('');
  const [asgStage, setAsgStage] = useState<AcademicStage>('high');
  const [asgGrade, setAsgGrade] = useState('الصف الثالث الثانوي');
  const [asgYear, setAsgYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [asgDue, setAsgDue] = useState('2026-12-30');
  const [asgMaxScore, setAsgMaxScore] = useState(20);
  const [asgInstructions, setAsgInstructions] = useState('');

  // Exam Builder form
  const [examTitle, setExamTitle] = useState('');
  const [examSubject, setExamSubject] = useState('');
  const [examCourseId, setExamCourseId] = useState('');
  const [examStage, setExamStage] = useState<AcademicStage>('high');
  const [examGrade, setExamGrade] = useState('الصف الثالث الثانوي');
  const [examYear, setExamYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [examDuration, setExamDuration] = useState(30);
  const [questions, setQuestions] = useState<ExamQuestion[]>([
    {
      id: 'q_1',
      type: 'mcq',
      prompt: '',
      points: 5,
      options: ['', '', '', ''],
      correctIndex: 0,
    },
  ]);

  // Grading states
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; feedback: string }>>({});
  const [examGradeInputs, setExamGradeInputs] = useState<
    Record<string, { finalScore: string; note: string }>
  >({});

  // Student Evaluation form
  const [evalStudentId, setEvalStudentId] = useState('');
  const [evalStudentName, setEvalStudentName] = useState('');
  const [evalStage, setEvalStage] = useState<AcademicStage>('high');
  const [evalSubject, setEvalSubject] = useState('');
  const [evalScore, setEvalScore] = useState(90);
  const [evalAttendance, setEvalAttendance] = useState(95);
  const [evalBehavior, setEvalBehavior] = useState<
    'excellent' | 'very_good' | 'good' | 'needs_support'
  >('excellent');
  const [evalPeriod, setEvalPeriod] = useState('التقييم الشهري');
  const [evalNotes, setEvalNotes] = useState('');

  // Student Code Issuance form
  const [accCode, setAccCode] = useState('AFQ-2026-105');
  const [accName, setAccName] = useState('');
  const [accStage, setAccStage] = useState<AcademicStage>('high');
  const [accGrade, setAccGrade] = useState(STAGE_GRADES.high[2]);
  const [accYear, setAccYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [accPassword, setAccPassword] = useState('');
  const [accAutoCourses, setAccAutoCourses] = useState(true);
  const [accCourseIds, setAccCourseIds] = useState<string[]>([]);

  if (!user || !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h3 className="text-xl font-bold text-slate-900 font-display">
          {tr('ورشة المعلم والمحاضرات', 'Teacher Workspace')}
        </h3>
        <p className="text-sm text-slate-600">
          {tr(
            'يرجى تسجيل الدخول بحساب المعلم أو مدير النظام لرفع المحاضرات والواجبات وإعداد الامتحانات.',
            'Please sign in with a teacher or admin account to publish lectures, assignments, and exams.',
          )}
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
        >
          {tr('تسجيل الدخول بحساب Google', 'Sign in with Google')}
        </button>
      </div>
    );
  }

  if (!canTeach) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-sm text-amber-900">
        {tr(
          'هذه البوابة مخصصة للمعلمين ومدير النظام لرفع المحاضرات وإعداد الامتحانات وتقييم الطلاب.',
          'This workspace is reserved for teachers and administrators.',
        )}
      </div>
    );
  }

  const handlePublishLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    const chosenCourse = courses.find((c) => c.id === lecCourseId);
    try {
      await addDoc(collection(db, 'lectures'), {
        title: clampText(lecTitle, VALIDATION_LIMITS.TITLE_MAX),
        subject: clampText(lecSubject || chosenCourse?.title || '', VALIDATION_LIMITS.NAME_MAX),
        ...(chosenCourse
          ? {
              courseId: chosenCourse.id,
              courseTitle: clampText(chosenCourse.title, VALIDATION_LIMITS.TITLE_MAX),
            }
          : {}),
        stage: lecStage,
        gradeLevel: clampText(lecGrade, 60),
        academicYear: clampText(lecYear, 32),
        description: clampText(lecDesc, VALIDATION_LIMITS.DESC_MAX),
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        ...(lecVideoUrl.trim() ? { videoUrl: clampText(lecVideoUrl, VALIDATION_LIMITS.URL_MAX) } : {}),
        ...(lecAttachment.trim() ? { attachmentName: clampText(lecAttachment, 120) } : {}),
        durationMinutes: Math.max(1, Number(lecDuration) || 30),
        isPublished: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setLecTitle('');
      setLecSubject('');
      setLecCourseId('');
      setLecDesc('');
      setLecVideoUrl('');
      setLecAttachment('');
      setStatusMsg(tr('تم نشر المحاضرة وربطها بالمقرر والصف الدراسي بنجاح.', 'Lecture published and linked successfully.'));
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'lectures');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    const chosenCourse = courses.find((c) => c.id === asgCourseId);
    try {
      await addDoc(collection(db, 'assignments'), {
        title: clampText(asgTitle, VALIDATION_LIMITS.TITLE_MAX),
        subject: clampText(asgSubject || chosenCourse?.title || '', VALIDATION_LIMITS.NAME_MAX),
        ...(chosenCourse
          ? {
              courseId: chosenCourse.id,
              courseTitle: clampText(chosenCourse.title, VALIDATION_LIMITS.TITLE_MAX),
            }
          : {}),
        stage: asgStage,
        gradeLevel: clampText(asgGrade, 60),
        academicYear: clampText(asgYear, 32),
        instructions: clampText(asgInstructions, 1500),
        dueDate: clampText(asgDue, 40),
        maxScore: Math.max(1, Number(asgMaxScore) || 20),
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        isPublished: true,
        createdAt: serverTimestamp(),
      });
      setAsgTitle('');
      setAsgSubject('');
      setAsgCourseId('');
      setAsgInstructions('');
      setStatusMsg(tr('تم رفع الواجب وربطه بالمقرر والصف الدراسي بنجاح.', 'Assignment published and linked successfully.'));
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'assignments');
    } finally {
      setBusy(false);
    }
  };

  const addQuestion = (type: 'mcq' | 'text') => {
    if (questions.length >= 30) return;
    const id = `q_${Date.now()}_${questions.length + 1}`;
    setQuestions((prev) => [
      ...prev,
      type === 'mcq'
        ? {
            id,
            type: 'mcq',
            prompt: '',
            points: 5,
            options: ['', '', '', ''],
            correctIndex: 0,
          }
        : {
            id,
            type: 'text',
            prompt: '',
            points: 10,
            keywords: [],
            modelAnswer: '',
          },
    ]);
  };

  const handlePublishExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const validQuestions = questions.filter((q) => q.prompt.trim().length >= 3);
    if (validQuestions.length === 0) return;

    const totalPoints = validQuestions.reduce((acc, q) => acc + (Number(q.points) || 5), 0);
    const chosenCourse = courses.find((c) => c.id === examCourseId);
    setBusy(true);
    setStatusMsg(null);
    try {
      await addDoc(collection(db, 'exams'), {
        title: clampText(examTitle, VALIDATION_LIMITS.TITLE_MAX),
        subject: clampText(examSubject || chosenCourse?.title || '', VALIDATION_LIMITS.NAME_MAX),
        ...(chosenCourse
          ? {
              courseId: chosenCourse.id,
              courseTitle: clampText(chosenCourse.title, VALIDATION_LIMITS.TITLE_MAX),
            }
          : {}),
        stage: examStage,
        gradeLevel: clampText(examGrade, 60),
        academicYear: clampText(examYear, 32),
        durationMinutes: Math.max(5, Number(examDuration) || 30),
        totalPoints,
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        questions: validQuestions,
        isPublished: true,
        createdAt: serverTimestamp(),
      });
      setExamTitle('');
      setExamSubject('');
      setExamCourseId('');
      setQuestions([
        {
          id: 'q_1',
          type: 'mcq',
          prompt: '',
          points: 5,
          options: ['', '', '', ''],
          correctIndex: 0,
        },
      ]);
      setStatusMsg(tr('تم تجهيز ونشر الامتحان الإلكتروني وربطه بالمقرر بنجاح.', 'Online exam published successfully.'));
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'exams');
    } finally {
      setBusy(false);
    }
  };

  const handleGradeAssignment = async (sub: AssignmentSubmission) => {
    const entry = gradeInputs[sub.id];
    const score = Math.min(sub.maxScore, Math.max(0, Number(entry?.score ?? sub.score)));
    setBusy(true);
    try {
      await updateDoc(doc(db, 'assignment_submissions', sub.id), {
        status: 'graded',
        score,
        feedback: clampText(entry?.feedback || 'عمل جيد ومرتب', VALIDATION_LIMITS.NOTE_MAX),
        gradedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(
        tr(`تم اعتماد درجة الواجب للطالب ${sub.studentName}.`, `Grade saved for ${sub.studentName}.`),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assignment_submissions/${sub.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleReviewExam = async (sub: ExamSubmission) => {
    const entry = examGradeInputs[sub.id];
    const finalScore = Math.min(
      sub.totalPoints,
      Math.max(0, Number(entry?.finalScore ?? sub.finalScore)),
    );
    setBusy(true);
    try {
      await updateDoc(doc(db, 'exam_submissions', sub.id), {
        answers: sub.answers,
        finalScore,
        status: 'reviewed',
        teacherNote: clampText(entry?.note || 'تمت المراجعة والاعتماد', VALIDATION_LIMITS.NOTE_MAX),
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(
        tr(`تم اعتماد التصحيح النهائي لامتحان ${sub.studentName}.`, `Final exam score approved for ${sub.studentName}.`),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `exam_submissions/${sub.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePublishEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStudentId = evalStudentId.trim() || user.uid;
    const targetStudentName =
      evalStudentName.trim() ||
      students.find((s) => s.uid === targetStudentId)?.displayName ||
      profile.displayName;

    setBusy(true);
    setStatusMsg(null);
    try {
      await addDoc(collection(db, 'student_evaluations'), {
        studentId: targetStudentId,
        studentName: clampText(targetStudentName, VALIDATION_LIMITS.NAME_MAX),
        stage: evalStage,
        subject: clampText(evalSubject, VALIDATION_LIMITS.NAME_MAX),
        academicScore: Math.min(100, Math.max(0, Number(evalScore))),
        behaviorRating: evalBehavior,
        attendanceRate: Math.min(100, Math.max(0, Number(evalAttendance))),
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        notes: clampText(evalNotes, 800),
        periodLabel: clampText(evalPeriod, 60),
        createdAt: serverTimestamp(),
      });
      setEvalSubject('');
      setEvalNotes('');
      setStatusMsg(
        tr('تم تسجيل تقييم الطالب وإتاحته في بوابة ولي الأمر.', 'Student evaluation saved and shared with parents.'),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'student_evaluations');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStudentCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    const matchingYearCourses = courses
      .filter(
        (c) =>
          c.isActive &&
          c.stage === accStage &&
          c.gradeLevel === accGrade &&
          c.academicYear === accYear,
      )
      .map((c) => c.id);
    const enrolledCourseIds = accAutoCourses ? matchingYearCourses : accCourseIds;

    const res = await createStudentAccount({
      studentCode: accCode,
      displayName: accName,
      stage: accStage,
      gradeLevel: accGrade,
      academicYear: accYear,
      password: accPassword,
      enrolledCourseIds,
    });
    if (!res.ok) {
      setErrorMsg(res.error || tr('تعذر إصدار كود الطالب.', 'Could not issue student code.'));
    } else {
      setStatusMsg(
        tr(
          `تم إصدار كود الطالب (${accCode.trim().toUpperCase()}) وربطه بـ (${accGrade} - ${enrolledCourseIds.length} مقرر) بنجاح.`,
          `Issued student code (${accCode.trim().toUpperCase()}) linked to ${gradeLabel(accGrade)} (${enrolledCourseIds.length} courses).`,
        ),
      );
      setAccName('');
      setAccPassword('');
      await onRefresh();
    }
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['lecture', tr('رفع محاضرة', 'Publish Lecture')],
              ['assignment', tr('إضافة واجب', 'Add Assignment')],
              ['exam', tr('بناء امتحان (خيارات + نص)', 'Build Exam (MCQ + Essay)')],
              ['grading', tr('مراجعة التصحيح والواجبات', 'Grading & Review')],
              ['evaluate', tr('تقييم الطلاب', 'Evaluate Students')],
              ['student_accounts', tr('أكواد وكلمات مرور الطلاب', 'Student Codes')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setErrorMsg(null);
              }}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {onOpenCurriculum && (
          <button
            type="button"
            onClick={onOpenCurriculum}
            className="px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap shrink-0"
          >
            {tr('إدارة المقررات وتوزيع الأساتذة', 'Manage Courses & Faculty')}
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      {tab === 'lecture' && (
        <form
          onSubmit={handlePublishLecture}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-lg font-bold text-slate-900 font-display">
            {tr('رفع محاضرة جديدة', 'Publish a New Lecture')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              minLength={3}
              value={lecTitle}
              onChange={(e) => setLecTitle(e.target.value)}
              placeholder={tr('عنوان المحاضرة', 'Lecture title')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={lecSubject}
              onChange={(e) => setLecSubject(e.target.value)}
              placeholder={tr('المادة الدراسية', 'Subject')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <select
              value={lecStage}
              onChange={(e) => {
                const nextStage = e.target.value as AcademicStage;
                setLecStage(nextStage);
                setLecGrade(STAGE_GRADES[nextStage][0]);
              }}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="primary">{stageLabel('primary')}</option>
              <option value="middle">{stageLabel('middle')}</option>
              <option value="high">{stageLabel('high')}</option>
              <option value="university">{stageLabel('university')}</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={lecGrade}
              onChange={(e) => {
                setLecGrade(e.target.value);
                setLecCourseId('');
              }}
              aria-label={tr('الصف الدراسي المستهدف للمحاضرة', 'Target grade')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="كل الصفوف">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
              {STAGE_GRADES[lecStage].map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <select
              value={lecYear}
              onChange={(e) => setLecYear(e.target.value)}
              aria-label={tr('العام الدراسي', 'Academic year')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            >
              {ACADEMIC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {tr('العام الدراسي', 'Academic Year')} {y}
                </option>
              ))}
            </select>
            <select
              value={lecCourseId}
              onChange={(e) => {
                const nextId = e.target.value;
                setLecCourseId(nextId);
                const found = courses.find((c) => c.id === nextId);
                if (found) setLecSubject(found.title);
              }}
              aria-label={tr('ربط المحاضرة بمقرر السنة', 'Link to course')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">{tr('ربط بمقرر من هذه السنة (اختياري)', 'Link to a course (optional)')}</option>
              {courses
                .filter(
                  (c) =>
                    c.isActive &&
                    c.stage === lecStage &&
                    (lecGrade === 'كل الصفوف' || c.gradeLevel === lecGrade),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.code}) — {c.teacherName}
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="number"
              min={1}
              max={600}
              value={lecDuration}
              onChange={(e) => setLecDuration(Number(e.target.value))}
              placeholder={tr('المدة بالدقائق', 'Duration (min)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <input
              type="url"
              dir="ltr"
              value={lecVideoUrl}
              onChange={(e) => setLecVideoUrl(e.target.value)}
              placeholder={tr('رابط الفيديو التعليمي (اختياري)', 'Video URL (optional)')}
              className={`p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg ${isEn ? 'text-left' : 'text-right'}`}
            />
            <input
              type="text"
              value={lecAttachment}
              onChange={(e) => setLecAttachment(e.target.value)}
              placeholder={tr('اسم المذكرة المرفقة (مثال: ملخص_1.pdf)', 'Attachment name (e.g. notes_1.pdf)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <textarea
            rows={4}
            required
            minLength={5}
            value={lecDesc}
            onChange={(e) => setLecDesc(e.target.value)}
            placeholder={tr('ملخص المحاضرة وأهداف التعلم...', 'Lecture summary and learning objectives...')}
            className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
          >
            <UploadCloud className="w-4 h-4" />
            {tr('نشر المحاضرة', 'Publish Lecture')}
          </button>
        </form>
      )}

      {tab === 'assignment' && (
        <form
          onSubmit={handlePublishAssignment}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-lg font-bold text-slate-900 font-display">
            {tr('رفع واجب منزلي جديد', 'Publish a New Assignment')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              minLength={3}
              value={asgTitle}
              onChange={(e) => setAsgTitle(e.target.value)}
              placeholder={tr('عنوان الواجب', 'Assignment title')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={asgSubject}
              onChange={(e) => setAsgSubject(e.target.value)}
              placeholder={tr('المادة', 'Subject')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <select
              value={asgStage}
              onChange={(e) => {
                const nextStage = e.target.value as AcademicStage;
                setAsgStage(nextStage);
                setAsgGrade(STAGE_GRADES[nextStage][0]);
              }}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="primary">{stageLabel('primary')}</option>
              <option value="middle">{stageLabel('middle')}</option>
              <option value="high">{stageLabel('high')}</option>
              <option value="university">{stageLabel('university')}</option>
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={asgGrade}
              onChange={(e) => {
                setAsgGrade(e.target.value);
                setAsgCourseId('');
              }}
              aria-label={tr('الصف الدراسي للواجب', 'Assignment grade')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="كل الصفوف">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
              {STAGE_GRADES[asgStage].map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <select
              value={asgYear}
              onChange={(e) => setAsgYear(e.target.value)}
              aria-label={tr('العام الدراسي للواجب', 'Academic year')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            >
              {ACADEMIC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {tr('العام الدراسي', 'Academic Year')} {y}
                </option>
              ))}
            </select>
            <select
              value={asgCourseId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAsgCourseId(nextId);
                const found = courses.find((c) => c.id === nextId);
                if (found) setAsgSubject(found.title);
              }}
              aria-label={tr('ربط الواجب بمقرر السنة', 'Link to course')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">{tr('ربط بمقرر من هذه السنة (اختياري)', 'Link to a course (optional)')}</option>
              {courses
                .filter(
                  (c) =>
                    c.isActive &&
                    c.stage === asgStage &&
                    (asgGrade === 'كل الصفوف' || c.gradeLevel === asgGrade),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.code}) — {c.teacherName}
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input
              type="date"
              required
              value={asgDue}
              onChange={(e) => setAsgDue(e.target.value)}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <input
              type="number"
              min={1}
              max={1000}
              value={asgMaxScore}
              onChange={(e) => setAsgMaxScore(Number(e.target.value))}
              placeholder={tr('الدرجة القصوى', 'Max score')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
          </div>
          <textarea
            rows={4}
            required
            minLength={5}
            value={asgInstructions}
            onChange={(e) => setAsgInstructions(e.target.value)}
            placeholder={tr('تعليمات الواجب ومعايير الحل...', 'Assignment instructions and grading rubric...')}
            className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
          >
            {tr('نشر الواجب للطلاب', 'Publish Assignment')}
          </button>
        </form>
      )}

      {tab === 'exam' && (
        <div className="space-y-6">
          <ExamTemplatePanel
            compact
            courses={courses}
            onRefresh={onRefresh}
            onPublished={(title) =>
              setStatusMsg(
                tr(`تم رفع ونشر الامتحان «${title}» بنجاح.`, `Exam "${title}" published successfully.`),
              )
            }
            onLoadIntoBuilder={(imported: ParsedExamTemplate) => {
              setExamTitle(imported.title);
              setExamSubject(imported.subject);
              setExamStage(imported.stage);
              setExamGrade(imported.gradeLevel || STAGE_GRADES[imported.stage][0]);
              setExamYear(imported.academicYear || ACADEMIC_YEARS[0]);
              setExamDuration(imported.durationMinutes);
              setExamCourseId('');
              setQuestions(
                imported.questions.map((q, idx) => ({
                  ...q,
                  id: `q_${Date.now()}_${idx + 1}`,
                  options:
                    q.type === 'mcq'
                      ? [
                          q.options?.[0] || '',
                          q.options?.[1] || '',
                          q.options?.[2] || '',
                          q.options?.[3] || '',
                        ]
                      : undefined,
                })),
              );
              setStatusMsg(
                tr(
                  `تم تحميل ${imported.questions.length} أسئلة إلى محرر الامتحان للتعديل قبل النشر.`,
                  `Loaded ${imported.questions.length} questions into the exam builder for editing.`,
                ),
              );
            }}
          />

          <form
            onSubmit={handlePublishExam}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
          >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr('تجهيز وبناء امتحان أونلاين', 'Build Online Exam')}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {tr(
                  'يمكنك المزج بين أسئلة الاختيار من متعدد والأسئلة النصية المزودة بكلمات مفتاحية للتصحيح الإلكتروني.',
                  'Mix multiple-choice questions and short essays with auto-grading keywords.',
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addQuestion('mcq')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr('إضافة سؤال اختيار', 'Add MCQ')}
              </button>
              <button
                type="button"
                onClick={() => addQuestion('text')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 text-sky-800 rounded-lg hover:bg-sky-100"
              >
                <Plus className="w-3.5 h-3.5" />
                {tr('إضافة سؤال نصي', 'Add Essay')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <input
              type="text"
              required
              minLength={3}
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder={tr('عنوان الامتحان', 'Exam title')}
              className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={examSubject}
              onChange={(e) => setExamSubject(e.target.value)}
              placeholder={tr('المادة', 'Subject')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={examStage}
                onChange={(e) => {
                  const nextStage = e.target.value as AcademicStage;
                  setExamStage(nextStage);
                  setExamGrade(STAGE_GRADES[nextStage][0]);
                }}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="primary">{stageLabel('primary')}</option>
                <option value="middle">{stageLabel('middle')}</option>
                <option value="high">{stageLabel('high')}</option>
                <option value="university">{stageLabel('university')}</option>
              </select>
              <input
                type="number"
                min={5}
                max={300}
                value={examDuration}
                onChange={(e) => setExamDuration(Number(e.target.value))}
                placeholder={tr('المدة (د)', 'Min')}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={examGrade}
              onChange={(e) => {
                setExamGrade(e.target.value);
                setExamCourseId('');
              }}
              aria-label={tr('الصف الدراسي للامتحان', 'Exam grade')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="كل الصفوف">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
              {STAGE_GRADES[examStage].map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <select
              value={examYear}
              onChange={(e) => setExamYear(e.target.value)}
              aria-label={tr('العام الدراسي للامتحان', 'Academic year')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            >
              {ACADEMIC_YEARS.map((y) => (
                <option key={y} value={y}>
                  {tr('العام الدراسي', 'Academic Year')} {y}
                </option>
              ))}
            </select>
            <select
              value={examCourseId}
              onChange={(e) => {
                const nextId = e.target.value;
                setExamCourseId(nextId);
                const found = courses.find((c) => c.id === nextId);
                if (found) setExamSubject(found.title);
              }}
              aria-label={tr('ربط الامتحان بمقرر السنة', 'Link to course')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">{tr('ربط بمقرر من هذه السنة (اختياري)', 'Link to a course (optional)')}</option>
              {courses
                .filter(
                  (c) =>
                    c.isActive &&
                    c.stage === examStage &&
                    (examGrade === 'كل الصفوف' || c.gradeLevel === examGrade),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.code}) — {c.teacherName}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-4">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-sky-700">
                    {tr('سؤال', 'Question')} {idx + 1} ·{' '}
                    {q.type === 'mcq' ? tr('اختيار من متعدد', 'MCQ') : tr('سؤال نصي / مقالي', 'Essay')}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="text-xs text-slate-600 flex items-center gap-1.5">
                      {tr('الدرجة:', 'Points:')}
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={q.points}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item) =>
                              item.id === q.id
                                ? { ...item, points: Number(e.target.value) || 5 }
                                : item,
                            ),
                          )
                        }
                        className="w-16 p-1 text-xs bg-white border border-slate-200 rounded font-mono-nums"
                      />
                    </label>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuestions((prev) => prev.filter((item) => item.id !== q.id))
                        }
                        className="text-red-600 hover:text-red-800"
                        aria-label={tr('حذف السؤال', 'Delete question')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  required
                  value={q.prompt}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item) =>
                        item.id === q.id ? { ...item, prompt: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder={tr('نص السؤال...', 'Question prompt...')}
                  className="w-full p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
                />

                {q.type === 'mcq' && q.options ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct_${q.id}`}
                          checked={q.correctIndex === optIdx}
                          onChange={() =>
                            setQuestions((prev) =>
                              prev.map((item) =>
                                item.id === q.id ? { ...item, correctIndex: optIdx } : item,
                              ),
                            )
                          }
                          aria-label={`${tr('تحديد الخيار', 'Mark option')} ${optIdx + 1}`}
                        />
                        <input
                          type="text"
                          required
                          value={opt}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item) => {
                                if (item.id !== q.id || !item.options) return item;
                                const nextOpts = [...item.options];
                                nextOpts[optIdx] = e.target.value;
                                return { ...item, options: nextOpts };
                              }),
                            )
                          }
                          placeholder={`${tr('الخيار', 'Option')} ${optIdx + 1}`}
                          className="w-full p-2 text-sm bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={(q.keywords || []).join('، ')}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item) =>
                            item.id === q.id
                              ? {
                                  ...item,
                                  keywords: e.target.value
                                    .split(/[،,]/)
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                }
                              : item,
                          ),
                        )
                      }
                      placeholder={tr(
                        'الكلمات المفتاحية للتصحيح الآلي (افصل بفاصلة)',
                        'Auto-grading keywords (comma-separated)',
                      )}
                      className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={q.modelAnswer || ''}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item) =>
                            item.id === q.id ? { ...item, modelAnswer: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder={tr('الإجابة النموذجية للمراجعة', 'Model answer for review')}
                      className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
          >
            {tr('نشر الامتحان الإلكتروني', 'Publish Online Exam')}
          </button>
          </form>
        </div>
      )}

      {tab === 'grading' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Exam Submissions Review */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('مراجعة الامتحانات المصححة إلكترونياً', 'Review Auto-Graded Exams')}
            </h3>
            {examSubmissions.length === 0 ? (
              <p className="text-sm text-slate-500">
                {tr('لا توجد تسليمات امتحانات بعد.', 'No exam submissions yet.')}
              </p>
            ) : (
              examSubmissions.map((sub) => {
                const input = examGradeInputs[sub.id] || {
                  finalScore: String(sub.finalScore),
                  note: sub.teacherNote || '',
                };
                return (
                  <div
                    key={sub.id}
                    className="p-4 border border-slate-200 rounded-lg space-y-3"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-900">
                        {sub.studentName} — {sub.examTitle}
                      </span>
                      <span className="font-mono-nums text-xs text-sky-700">
                        {tr('آلي:', 'Auto:')} {sub.autoScore} / {sub.totalPoints}
                      </span>
                    </div>
                    {sub.answers
                      .filter((a) => a.questionType === 'text')
                      .map((ans) => (
                        <div key={ans.questionId} className="text-xs bg-slate-50 p-2.5 rounded">
                          <p className="font-semibold text-slate-700">{ans.prompt}</p>
                          <p className="text-slate-600 mt-1">
                            {tr('إجابة الطالب:', 'Student answer:')} {ans.textAnswer || '—'}
                          </p>
                        </div>
                      ))}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={sub.totalPoints}
                        step="0.5"
                        value={input.finalScore}
                        onChange={(e) =>
                          setExamGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...input, finalScore: e.target.value },
                          }))
                        }
                        className="w-24 p-2 text-xs border border-slate-200 rounded font-mono-nums"
                      />
                      <input
                        type="text"
                        value={input.note}
                        onChange={(e) =>
                          setExamGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...input, note: e.target.value },
                          }))
                        }
                        placeholder={tr('ملاحظة المعلم', 'Teacher note')}
                        className="flex-1 p-2 text-xs border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        disabled={busy || sub.status === 'reviewed'}
                        onClick={() => handleReviewExam(sub)}
                        className="px-3 py-2 text-xs font-medium text-white bg-sky-700 rounded hover:bg-sky-800 disabled:opacity-50"
                      >
                        {sub.status === 'reviewed' ? tr('معتمد', 'Approved') : tr('اعتماد', 'Approve')}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Assignment Submissions Grading */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('تصحيح الواجبات المسلمة', 'Grade Submitted Assignments')}
            </h3>
            {assignmentSubmissions.length === 0 ? (
              <p className="text-sm text-slate-500">
                {tr('لا توجد واجبات مسلمة للمراجعة بعد.', 'No assignment submissions yet.')}
              </p>
            ) : (
              assignmentSubmissions.map((sub) => {
                const input = gradeInputs[sub.id] || {
                  score: String(sub.score || 0),
                  feedback: sub.feedback || '',
                };
                return (
                  <div
                    key={sub.id}
                    className="p-4 border border-slate-200 rounded-lg space-y-3"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-900">
                        {sub.studentName} — {sub.assignmentTitle}
                      </span>
                      <span className="font-mono-nums text-xs text-slate-500">
                        {tr('من', 'of')} {sub.maxScore}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded">
                      {sub.answerText}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={sub.maxScore}
                        value={input.score}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...input, score: e.target.value },
                          }))
                        }
                        className="w-24 p-2 text-xs border border-slate-200 rounded font-mono-nums"
                      />
                      <input
                        type="text"
                        value={input.feedback}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [sub.id]: { ...input, feedback: e.target.value },
                          }))
                        }
                        placeholder={tr('توجيه المعلم', 'Teacher feedback')}
                        className="flex-1 p-2 text-xs border border-slate-200 rounded"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleGradeAssignment(sub)}
                        className="px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800"
                      >
                        {tr('رصد الدرجة', 'Save Grade')}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'evaluate' && (
        <form
          onSubmit={handlePublishEvaluation}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-lg font-bold text-slate-900 font-display">
            {tr('إصدار تقييم دوري للطالب (يظهر للطالب وولي الأمر)', 'Issue Periodic Student Evaluation')}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={evalStudentId}
              onChange={(e) => {
                const chosen = students.find((s) => s.uid === e.target.value);
                setEvalStudentId(e.target.value);
                if (chosen) setEvalStudentName(chosen.displayName);
              }}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">{tr('اختر طالباً مسجلاً (أو حسابك الحالي)', 'Select a student (or current)')}</option>
              {students.map((st) => (
                <option key={st.uid} value={st.uid}>
                  {st.displayName} ({st.studentCode})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={evalStudentName}
              onChange={(e) => setEvalStudentName(e.target.value)}
              placeholder={tr('اسم الطالب', 'Student name')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              value={evalSubject}
              onChange={(e) => setEvalSubject(e.target.value)}
              placeholder={tr('المادة أو التخصص', 'Subject')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <select
              value={evalStage}
              onChange={(e) => setEvalStage(e.target.value as AcademicStage)}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="primary">{stageLabel('primary')}</option>
              <option value="middle">{stageLabel('middle')}</option>
              <option value="high">{stageLabel('high')}</option>
              <option value="university">{stageLabel('university')}</option>
            </select>
            <input
              type="number"
              min={0}
              max={100}
              value={evalScore}
              onChange={(e) => setEvalScore(Number(e.target.value))}
              placeholder={tr('التقدير الأكاديمي (%)', 'Academic score (%)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={evalAttendance}
              onChange={(e) => setEvalAttendance(Number(e.target.value))}
              placeholder={tr('نسبة الحضور (%)', 'Attendance (%)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
            />
            <select
              value={evalBehavior}
              onChange={(e) =>
                setEvalBehavior(
                  e.target.value as 'excellent' | 'very_good' | 'good' | 'needs_support',
                )
              }
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="excellent">{behaviorLabel('excellent')}</option>
              <option value="very_good">{behaviorLabel('very_good')}</option>
              <option value="good">{behaviorLabel('good')}</option>
              <option value="needs_support">{behaviorLabel('needs_support')}</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              type="text"
              required
              value={evalPeriod}
              onChange={(e) => setEvalPeriod(e.target.value)}
              placeholder={tr('الفترة (مثال: التقييم الشهري الثاني)', 'Period (e.g. Monthly Eval #2)')}
              className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              required
              value={evalNotes}
              onChange={(e) => setEvalNotes(e.target.value)}
              placeholder={tr('ملاحظات المعلم التفصيلية لولي الأمر', 'Detailed teacher notes for parent')}
              className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
          >
            {tr('اعتماد التقييم وإرساله', 'Save & Send Evaluation')}
          </button>
        </form>
      )}

      {tab === 'student_accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateStudentCode}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <KeyRound className="w-5 h-5 text-sky-700" />
              <h3 className="text-lg font-bold font-display">
                {tr('إصدار كود وكلمة مرور للطالب', 'Issue Student Code & Password')}
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {tr(
                'تتيح هذه الأداة تخصيص كود دخول وكلمة مرور لكل طالب مرتبطة مباشرة بمرحلته وصفه وسنته الدراسية.',
                'Assign a login code and password linked to each student stage, grade, and academic year.',
              )}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                dir="ltr"
                value={accCode}
                onChange={(e) => setAccCode(e.target.value.toUpperCase())}
                placeholder="AFQ-2026-105"
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left"
              />
              <input
                type="password"
                required
                minLength={4}
                dir="ltr"
                value={accPassword}
                onChange={(e) => setAccPassword(e.target.value)}
                placeholder={tr('كلمة المرور (4+ خانات)', 'Password (4+ chars)')}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-left"
              />
            </div>

            <input
              type="text"
              required
              minLength={2}
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder={tr('اسم الطالب الكامل', 'Student full name')}
              className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={accStage}
                onChange={(e) => {
                  const next = e.target.value as AcademicStage;
                  setAccStage(next);
                  setAccGrade(STAGE_GRADES[next][0]);
                  setAccCourseIds([]);
                }}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="primary">{stageLabel('primary')}</option>
                <option value="middle">{stageLabel('middle')}</option>
                <option value="high">{stageLabel('high')}</option>
                <option value="university">{stageLabel('university')}</option>
              </select>
              <select
                value={accGrade}
                onChange={(e) => {
                  setAccGrade(e.target.value);
                  setAccCourseIds([]);
                }}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                {STAGE_GRADES[accStage].map((g) => (
                  <option key={g} value={g}>
                    {gradeLabel(g)}
                  </option>
                ))}
              </select>
              <select
                value={accYear}
                onChange={(e) => setAccYear(e.target.value)}
                className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {tr('مقررات السنة الدراسية للطالب:', 'Student courses:')}
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accAutoCourses}
                    onChange={(e) => setAccAutoCourses(e.target.checked)}
                  />
                  <span>
                    {tr(`كل مقررات ${accGrade} تلقائياً`, `All ${gradeLabel(accGrade)} courses automatically`)}
                  </span>
                </label>
              </div>
              {!accAutoCourses && (
                <div className="space-y-1.5 max-h-32 overflow-y-auto pt-1">
                  {courses
                    .filter(
                      (c) =>
                        c.isActive &&
                        c.stage === accStage &&
                        c.gradeLevel === accGrade &&
                        c.academicYear === accYear,
                    )
                    .map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center justify-between gap-2 text-xs bg-white p-2 rounded border border-slate-200"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={accCourseIds.includes(c.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAccCourseIds((prev) => Array.from(new Set([...prev, c.id])));
                              } else {
                                setAccCourseIds((prev) => prev.filter((id) => id !== c.id));
                              }
                            }}
                          />
                          <span>{c.title}</span>
                        </span>
                        <span className="text-slate-500">{c.teacherName}</span>
                      </label>
                    ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
            >
              {busy ? tr('جاري الحفظ...', 'Saving...') : tr('إصدار وتفعيل حساب الطالب', 'Issue & Activate Student Account')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('سجل أكواد الطلاب المسجلين', 'Issued Student Codes')} ({studentAccounts.length})
            </h3>
            {studentAccounts.length === 0 ? (
              <p className="text-sm text-slate-500">
                {tr(
                  'لا توجد أكواد مخصصة مضافة بعد؛ تتوفر أيضاً الأكواد التجريبية (AFQ-2026-101 إلى AFQ-2026-104) لجميع المراحل بكلمة مرور 123456.',
                  'No custom codes added yet; demo codes (AFQ-2026-101 to AFQ-2026-104) are available with password 123456.',
                )}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className={`w-full text-sm ${isEn ? 'text-left' : 'text-right'}`}>
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2.5 font-medium">{tr('الكود', 'Code')}</th>
                      <th className="py-2.5 font-medium">{tr('اسم الطالب', 'Student Name')}</th>
                      <th className="py-2.5 font-medium">{tr('المرحلة والصف', 'Stage & Grade')}</th>
                      <th className="py-2.5 font-medium">{tr('العام الدراسي', 'Year')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentAccounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="py-2.5 font-mono-nums font-semibold text-sky-700">
                          {acc.studentCode}
                        </td>
                        <td className="py-2.5 font-medium text-slate-900">{acc.displayName}</td>
                        <td className="py-2.5 text-xs text-slate-600">
                          {stageLabel(acc.stage)} · {gradeLabel(acc.gradeLevel)}
                        </td>
                        <td className="py-2.5 font-mono-nums text-xs text-slate-500">
                          {acc.academicYear}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
