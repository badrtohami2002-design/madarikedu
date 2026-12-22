import React, { useEffect, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Send,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { StudentDraftAnswer, gradeExamSubmission } from '../lib/examGrader';
import { downloadExamCsvTemplate, exportExamToCsv } from '../lib/examTemplate';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  matchesStudentGrade,
  saveLocalAssignmentSubmission,
  saveLocalExamSubmission,
} from '../lib/studentAuth';
import {
  Assignment,
  AssignmentSubmission,
  Course,
  ExamSubmission,
  OnlineExam,
  StageFilter,
  VALIDATION_LIMITS,
} from '../types/platform';
import { ExamTemplatePanel } from './ExamTemplatePanel';

interface ExamsAssignmentsPortalProps {
  exams: OnlineExam[];
  examSubmissions: ExamSubmission[];
  assignments: Assignment[];
  assignmentSubmissions: AssignmentSubmission[];
  courses?: Course[];
  stageFilter: StageFilter;
  gradeFilter?: string;
  onRefresh: () => Promise<void>;
  onLocalDataChanged?: () => void;
  onOpenLogin?: () => void;
}

export function ExamsAssignmentsPortal({
  exams,
  examSubmissions,
  assignments,
  assignmentSubmissions,
  courses = [],
  stageFilter,
  gradeFilter = 'all',
  onRefresh,
  onLocalDataChanged,
  onOpenLogin,
}: ExamsAssignmentsPortalProps) {
  const { user, profile, studentSession, isAdmin, signInWithGoogle } = useAuth();
  const { isEn, tr, stageLabel } = useLanguage();
  const canTeach = Boolean(user && profile && (isAdmin || profile.role === 'teacher'));
  const [subTab, setSubTab] = useState<'exams' | 'assignments'>('exams');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [activeExam, setActiveExam] = useState<OnlineExam | null>(null);
  const [drafts, setDrafts] = useState<Record<string, StudentDraftAnswer>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [latestResult, setLatestResult] = useState<ExamSubmission | null>(null);

  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [submittingAsg, setSubmittingAsg] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const filteredExams = exams.filter(
    (e) =>
      (stageFilter === 'all' || e.stage === stageFilter) &&
      matchesStudentGrade(e.gradeLevel, gradeFilter),
  );
  const filteredAssignments = assignments.filter(
    (a) =>
      (stageFilter === 'all' || a.stage === stageFilter) &&
      matchesStudentGrade(a.gradeLevel, gradeFilter),
  );

  useEffect(() => {
    if (!activeExam || secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, secondsLeft]);

  const startExam = (exam: OnlineExam) => {
    setActiveExam(exam);
    setDrafts({});
    setLatestResult(null);
    setSecondsLeft(exam.durationMinutes * 60);
    setFeedbackMsg(null);
  };

  const handleSubmitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExam) return;

    const graded = gradeExamSubmission(activeExam, drafts);
    const activeStudentId = user?.uid || studentSession?.uid || 'guest';
    const activeStudentName =
      profile?.displayName || studentSession?.displayName || tr('طالب زائر', 'Guest Student');
    const localPreview: ExamSubmission = {
      id: `local_exam_${Date.now()}`,
      examId: activeExam.id,
      examTitle: activeExam.title,
      subject: activeExam.subject,
      stage: activeExam.stage,
      studentId: activeStudentId,
      studentName: activeStudentName,
      answers: graded.answers,
      autoScore: graded.autoScore,
      finalScore: graded.autoScore,
      totalPoints: graded.totalPoints,
      status: 'auto_graded',
    };

    if (!user || !profile) {
      if (studentSession) {
        saveLocalExamSubmission(localPreview);
        onLocalDataChanged?.();
        setLatestResult(localPreview);
        setActiveExam(null);
        setFeedbackMsg(
          tr(
            `تم التصحيح الإلكتروني فورياً وحفظ النتيجة في سجل ${studentSession.displayName}!`,
            `Instantly auto-graded and saved to ${studentSession.displayName}'s record!`,
          ),
        );
      } else {
        setLatestResult(localPreview);
        setActiveExam(null);
        setFeedbackMsg(
          tr(
            'تم التصحيح الإلكتروني فورياً! سجّل الدخول بكود الطالب لحفظ الدرجات في سجلك الأكاديمي.',
            'Instantly auto-graded! Sign in with your student code to save grades to your academic record.',
          ),
        );
      }
      return;
    }

    setSubmittingExam(true);
    try {
      const docRef = await addDoc(collection(db, 'exam_submissions'), {
        examId: activeExam.id,
        examTitle: clampText(activeExam.title, VALIDATION_LIMITS.TITLE_MAX),
        subject: clampText(activeExam.subject, VALIDATION_LIMITS.NAME_MAX),
        stage: activeExam.stage,
        studentId: user.uid,
        studentName: clampText(activeStudentName, VALIDATION_LIMITS.NAME_MAX),
        answers: graded.answers,
        autoScore: graded.autoScore,
        finalScore: graded.autoScore,
        totalPoints: graded.totalPoints,
        status: 'auto_graded',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setLatestResult({ ...localPreview, id: docRef.id });
      setActiveExam(null);
      setFeedbackMsg(
        tr(
          'تم تسليم الامتحان وتصحيحه إلكترونياً وحفظ النتيجة بنجاح.',
          'Exam submitted, auto-graded, and saved successfully.',
        ),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'exam_submissions');
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment) return;
    if ((!user || !profile) && !studentSession) {
      if (onOpenLogin) {
        onOpenLogin();
      } else {
        await signInWithGoogle();
      }
      return;
    }
    const cleanAnswer = clampText(answerText, VALIDATION_LIMITS.LONG_TEXT_MAX);
    if (cleanAnswer.length < 3) return;

    setSubmittingAsg(true);
    setFeedbackMsg(null);
    try {
      if (user && profile) {
        await addDoc(collection(db, 'assignment_submissions'), {
          assignmentId: selectedAssignment.id,
          assignmentTitle: clampText(selectedAssignment.title, VALIDATION_LIMITS.TITLE_MAX),
          studentId: user.uid,
          studentName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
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
      } else if (studentSession) {
        saveLocalAssignmentSubmission({
          id: `local_asg_${Date.now()}`,
          assignmentId: selectedAssignment.id,
          assignmentTitle: selectedAssignment.title,
          studentId: studentSession.uid,
          studentName: studentSession.displayName,
          stage: selectedAssignment.stage,
          answerText: cleanAnswer,
          ...(attachmentUrl.trim() ? { attachmentUrl: attachmentUrl.trim() } : {}),
          status: 'submitted',
          score: 0,
          maxScore: selectedAssignment.maxScore,
        });
        onLocalDataChanged?.();
      }
      setAnswerText('');
      setAttachmentUrl('');
      setSelectedAssignment(null);
      setFeedbackMsg(
        tr(
          'تم تسليم الواجب بنجاح وسيظهر في ملفك الدراسي للمراجعة.',
          'Assignment submitted successfully and queued for review.',
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'assignment_submissions');
    } finally {
      setSubmittingAsg(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-8">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('exams')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'exams'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tr('الامتحانات الإلكترونية', 'Online Exams')} ({filteredExams.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('assignments')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'assignments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tr('الواجبات الدراسية', 'Assignments')} ({filteredAssignments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subTab === 'exams' && (
            <>
              <button
                type="button"
                onClick={() => downloadExamCsvTemplate(isEn)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {tr('تحميل قالب الامتحان', 'Download Template')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (canTeach) {
                    setTemplateOpen((v) => !v);
                  } else if (onOpenLogin) {
                    onOpenLogin();
                  } else {
                    signInWithGoogle();
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  templateOpen
                    ? 'bg-slate-900 text-white'
                    : 'bg-sky-700 text-white hover:bg-sky-800'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {canTeach
                  ? templateOpen
                    ? tr('إغلاق قالب الرفع', 'Close Template')
                    : tr('رفع نموذج امتحان', 'Upload Template')
                  : tr('دخول المعلم لرفع نموذج', 'Teacher Login to Upload')}
              </button>
            </>
          )}
          <p className="text-xs text-slate-500 hidden xl:block">
            {tr(
              'يدعم النظام الأسئلة الموضوعية والمقالية بالتصحيح الإلكتروني الفوري',
              'Supports MCQ and essay questions with instant auto-grading',
            )}
          </p>
        </div>
      </div>

      {subTab === 'exams' && canTeach && templateOpen && (
        <ExamTemplatePanel
          courses={courses}
          onRefresh={onRefresh}
          onPublished={(title) => {
            setFeedbackMsg(
              tr(`تم رفع ونشر الامتحان «${title}» بنجاح.`, `Exam "${title}" uploaded and published.`),
            );
          }}
          onClose={() => setTemplateOpen(false)}
        />
      )}

      {feedbackMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {subTab === 'exams' ? (
        <div className="space-y-8">
          {/* Active Exam Runner */}
          {activeExam && (
            <form
              onSubmit={handleSubmitExam}
              className="bg-white border border-sky-600 rounded-xl p-6 lg:p-8 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <p className="text-xs text-sky-700 font-medium">
                    {stageLabel(activeExam.stage)} · {activeExam.subject} ·{' '}
                    {tr('الدرجة الكلية', 'Total Points')}{' '}
                    <span className="font-mono-nums">{activeExam.totalPoints}</span>
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 mt-1 font-display">
                    {activeExam.title}
                  </h3>
                </div>

                <div className="flex items-center gap-4">
                  <div className="px-3.5 py-2 bg-slate-100 rounded-lg text-sm font-semibold text-slate-900 flex items-center gap-2 font-mono-nums">
                    <Clock className="w-4 h-4 text-sky-700" />
                    {formatTimer(secondsLeft)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveExam(null)}
                    className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    {tr('إلغاء', 'Cancel')}
                  </button>
                </div>
              </div>

              <div className="space-y-6">
                {activeExam.questions.map((q, index) => {
                  const current = drafts[q.id] || { selectedIndex: null, textAnswer: '' };
                  return (
                    <div
                      key={q.id}
                      className="p-5 bg-slate-50/70 border border-slate-200 rounded-xl space-y-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <p className="text-base font-semibold text-slate-900">
                          <span className={`font-mono-nums ${isEn ? 'mr-2' : 'ml-2'} text-sky-700`}>
                            {index + 1}.
                          </span>
                          {q.prompt}
                        </p>
                        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0 font-mono-nums">
                          {q.points} {tr('درجات', 'pts')} ·{' '}
                          {q.type === 'mcq'
                            ? tr('اختيار من متعدد', 'Multiple Choice')
                            : tr('إجابة نصية', 'Short Essay')}
                        </span>
                      </div>

                      {q.type === 'mcq' && q.options ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {q.options.map((opt, optIdx) => {
                            const checked = current.selectedIndex === optIdx;
                            return (
                              <label
                                key={optIdx}
                                className={`flex items-center gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-sky-50 border-sky-600 text-slate-900'
                                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`question_${q.id}`}
                                  checked={checked}
                                  onChange={() =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [q.id]: { ...current, selectedIndex: optIdx },
                                    }))
                                  }
                                  className="accent-sky-700"
                                />
                                <span className="text-sm">{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <textarea
                            rows={4}
                            value={current.textAnswer}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [q.id]: { ...current, textAnswer: e.target.value },
                              }))
                            }
                            placeholder={tr(
                              'اكتب إجابتك العلمية بوضوح مع ذكر المفاهيم الأساسية...',
                              'Write your answer clearly including the key concepts...',
                            )}
                            className="w-full p-3.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                          />
                          <p className="text-xs text-slate-500">
                            {tr(
                              'يُصحح هذا السؤال إلكترونياً عبر مطابقة المفاهيم العلمية، ويخضع لمراجعة المعلم.',
                              'Auto-graded by matching key concepts and eligible for teacher review.',
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  type="submit"
                  disabled={submittingExam}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  {submittingExam
                    ? tr('جاري التصحيح والحفظ...', 'Grading & Saving...')
                    : tr('اعتماد الإجابات والتصحيح الإلكتروني', 'Submit & Auto-Grade')}
                </button>
              </div>
            </form>
          )}

          {/* Latest Instant Auto-Grading Result */}
          {latestResult && (
            <div className="bg-white border border-emerald-600 rounded-xl p-6 lg:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <p className="text-xs text-emerald-700 font-semibold">
                    {tr('نتيجة التصحيح الإلكتروني الفوري', 'Instant Auto-Grading Result')}
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 mt-1 font-display">
                    {latestResult.examTitle}
                  </h3>
                </div>
                <div className={isEn ? 'text-right' : 'text-left'}>
                  <p className="text-xs text-slate-500">{tr('الدرجة المحققة', 'Score Achieved')}</p>
                  <p className="text-2xl font-bold text-emerald-700 font-mono-nums">
                    {latestResult.finalScore} / {latestResult.totalPoints}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {latestResult.answers.map((ans, idx) => (
                  <div
                    key={ans.questionId}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-sm font-semibold text-slate-900">
                        <span className={`font-mono-nums ${isEn ? 'mr-1.5' : 'ml-1.5'}`}>
                          {idx + 1}.
                        </span>
                        {ans.prompt}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold font-mono-nums whitespace-nowrap shrink-0">
                        {ans.autoPoints > 0 ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-700" />
                        )}
                        {ans.autoPoints} / {ans.maxPoints}
                      </span>
                    </div>
                    {ans.questionType === 'text' && (
                      <div className="text-xs text-slate-600 space-y-1">
                        <p>
                          {tr('إجابتك:', 'Your answer:')}{' '}
                          {ans.textAnswer || tr('لم يتم إدخال نص', 'No answer entered')}
                        </p>
                        {ans.matchedKeywords.length > 0 && (
                          <p className="text-emerald-700">
                            {tr('المفاهيم المطابقة آلياً:', 'Matched keywords:')}{' '}
                            {ans.matchedKeywords.join(' · ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Available Exams List */}
          {!activeExam && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredExams.map((exam) => (
                <div
                  key={exam.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5"
                >
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                      {stageLabel(exam.stage)} · {exam.subject} ·{' '}
                      <span className="font-mono-nums">
                        {exam.durationMinutes} {tr('دقيقة', 'min')}
                      </span>
                    </p>
                    <h3 className="text-lg font-bold text-slate-900 font-display">{exam.title}</h3>
                    <p className="text-sm text-slate-600">
                      {isEn ? (
                        <>
                          Includes{' '}
                          <span className="font-mono-nums font-medium">{exam.questions.length}</span>{' '}
                          questions (MCQ &amp; essay) worth{' '}
                          <span className="font-mono-nums font-medium">{exam.totalPoints}</span>{' '}
                          points total.
                        </>
                      ) : (
                        <>
                          يتضمن{' '}
                          <span className="font-mono-nums font-medium">{exam.questions.length}</span>{' '}
                          أسئلة (خيارات متعددة وإجابات نصية) بإجمالي{' '}
                          <span className="font-mono-nums font-medium">{exam.totalPoints}</span> درجة.
                        </>
                      )}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      {tr('إعداد:', 'By:')} {exam.teacherName}
                    </span>
                    <div className="flex items-center gap-2">
                      {canTeach && (
                        <button
                          type="button"
                          onClick={() => exportExamToCsv(exam)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {tr('تصدير CSV', 'Export CSV')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startExam(exam)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        {tr('بدء الامتحان', 'Start Exam')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Student Exam History */}
          {examSubmissions.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr('سجل نتائج الامتحانات الإلكترونية', 'Online Exam Results History')}
              </h3>
              <div className="overflow-x-auto">
                <table className={`w-full text-sm ${isEn ? 'text-left' : 'text-right'}`}>
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 font-medium">{tr('الامتحان', 'Exam')}</th>
                      <th className="py-3 font-medium">{tr('الطالب', 'Student')}</th>
                      <th className="py-3 font-medium">{tr('الحالة', 'Status')}</th>
                      <th className="py-3 font-medium">{tr('التصحيح الآلي', 'Auto Score')}</th>
                      <th className="py-3 font-medium">{tr('الدرجة المعتمدة', 'Final Score')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {examSubmissions.map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-3 font-medium text-slate-900">
                          {sub.examTitle}
                          <span className="block text-xs text-slate-500">{sub.subject}</span>
                        </td>
                        <td className="py-3 text-slate-700">{sub.studentName}</td>
                        <td className="py-3 text-xs">
                          {sub.status === 'reviewed' ? (
                            <span className="text-emerald-700 font-medium">
                              {tr('معتمد من المعلم', 'Teacher Approved')}
                            </span>
                          ) : (
                            <span className="text-sky-700 font-medium">
                              {tr('تصحيح إلكتروني فوري', 'Auto-Graded')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {sub.autoScore} / {sub.totalPoints}
                        </td>
                        <td className="py-3 font-mono-nums font-bold text-slate-900">
                          {sub.finalScore} / {sub.totalPoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assignments List */}
          <div className="lg:col-span-7 space-y-4">
            {filteredAssignments.map((asg) => {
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
                      {stageLabel(asg.stage)} · {asg.subject}
                    </span>
                    <span className="font-mono-nums">
                      {tr('التسليم:', 'Due:')} {asg.dueDate} · {asg.maxScore} {tr('درجة', 'pts')}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 font-display">{asg.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{asg.instructions}</p>
                  <div className="pt-3 flex items-center justify-between">
                    <span className="text-xs text-slate-500">
                      {tr('المعلم:', 'Teacher:')} {asg.teacherName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedAssignment(asg)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                    >
                      <FileCheck2 className="w-4 h-4" />
                      {tr('تسليم الحل', 'Submit Answer')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Homework Submission & Grades */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleSubmitAssignment}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {selectedAssignment
                  ? tr(`تسليم: ${selectedAssignment.title}`, `Submit: ${selectedAssignment.title}`)
                  : tr('اختر واجباً لتسليم الحل', 'Select an assignment to submit')}
              </h3>
              <textarea
                rows={5}
                required
                disabled={!selectedAssignment}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder={tr('اكتب حل الواجب أو ملخص الخطوات...', 'Write your solution or key steps...')}
                className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 disabled:opacity-50"
              />
              <input
                type="url"
                dir="ltr"
                disabled={!selectedAssignment}
                value={attachmentUrl}
                onChange={(e) => setAttachmentUrl(e.target.value)}
                placeholder={tr(
                  'رابط ملف مرفق أو مستند (اختياري)',
                  'Attachment or document URL (optional)',
                )}
                className={`w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 disabled:opacity-50 ${isEn ? 'text-left' : 'text-right'}`}
              />
              <button
                type="submit"
                disabled={!selectedAssignment || submittingAsg}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-50"
              >
                {submittingAsg
                  ? tr('جاري الرفع...', 'Submitting...')
                  : tr('إرسال الواجب للمعلم', 'Send Assignment to Teacher')}
              </button>
            </form>

            {assignmentSubmissions.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h4 className="text-base font-bold text-slate-900 font-display">
                  {tr('الواجبات المسلمة', 'Submitted Assignments')}
                </h4>
                <div className="divide-y divide-slate-100">
                  {assignmentSubmissions.map((sub) => (
                    <div key={sub.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-slate-900">{sub.assignmentTitle}</span>
                        <span className="font-mono-nums text-xs font-semibold text-sky-700">
                          {sub.status === 'graded'
                            ? `${sub.score} / ${sub.maxScore}`
                            : tr('قيد المراجعة', 'Pending Review')}
                        </span>
                      </div>
                      {sub.feedback && (
                        <p className="text-xs text-emerald-700">
                          {tr('ملاحظة المعلم:', 'Teacher feedback:')} {sub.feedback}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
