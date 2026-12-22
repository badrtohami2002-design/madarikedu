import React, { useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileUp,
  Info,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  ParsedExamTemplate,
  downloadExamCsvTemplate,
  downloadExamJsonTemplate,
  parseExamTemplateFile,
} from '../lib/examTemplate';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  Course,
  STAGE_GRADES,
  VALIDATION_LIMITS,
} from '../types/platform';

interface ExamTemplatePanelProps {
  courses?: Course[];
  onRefresh?: () => Promise<void>;
  onLoadIntoBuilder?: (parsed: ParsedExamTemplate) => void;
  onPublished?: (title: string) => void;
  onClose?: () => void;
  compact?: boolean;
}

export function ExamTemplatePanel({
  courses = [],
  onRefresh,
  onLoadIntoBuilder,
  onPublished,
  onClose,
  compact = false,
}: ExamTemplatePanelProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const { isEn, tr, stageLabel, gradeLabel } = useLanguage();
  const canTeach = Boolean(user && profile && (isAdmin || profile.role === 'teacher'));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [parsed, setParsed] = useState<ParsedExamTemplate | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.json') && !lower.endsWith('.txt')) {
      setErrorMsg(
        tr(
          'يرجى رفع ملف بصيغة CSV (Excel) أو JSON فقط.',
          'Please upload a CSV (Excel) or JSON template file only.',
        ),
      );
      return;
    }

    try {
      const content = await file.text();
      const result = parseExamTemplateFile(file.name, content, isEn);
      setParsed(result);
      setSourceFileName(file.name);
      setSelectedCourseId('');
    } catch (err) {
      setParsed(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('تعذر قراءة ملف النموذج.', 'Could not parse the template file.'),
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePublish = async () => {
    if (!parsed) return;
    if (!user || !profile) {
      await signInWithGoogle();
      return;
    }
    if (!canTeach) {
      setErrorMsg(
        tr(
          'نشر الامتحانات متاح للمعلمين ومدير النظام فقط.',
          'Only teachers and administrators can publish exams.',
        ),
      );
      return;
    }

    const cleanTitle = clampText(parsed.title, VALIDATION_LIMITS.TITLE_MAX);
    const cleanSubject = clampText(parsed.subject, VALIDATION_LIMITS.NAME_MAX);
    if (cleanTitle.length < 3 || cleanSubject.length < 2) {
      setErrorMsg(
        tr(
          'يرجى التأكد من إدخال عنوان الامتحان (3 أحرف على الأقل) واسم المادة.',
          'Please enter an exam title (at least 3 characters) and subject name.',
        ),
      );
      return;
    }

    const totalPoints = Math.min(
      1000,
      Math.max(
        1,
        parsed.questions.reduce((acc, q) => acc + (Number(q.points) || 1), 0),
      ),
    );
    const chosenCourse = courses.find((c) => c.id === selectedCourseId);

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await addDoc(collection(db, 'exams'), {
        title: cleanTitle,
        subject: cleanSubject,
        ...(chosenCourse
          ? {
              courseId: chosenCourse.id,
              courseTitle: clampText(chosenCourse.title, VALIDATION_LIMITS.TITLE_MAX),
            }
          : {}),
        stage: parsed.stage,
        gradeLevel: clampText(parsed.gradeLevel, 60),
        academicYear: clampText(parsed.academicYear, 32),
        durationMinutes: Math.min(300, Math.max(5, Number(parsed.durationMinutes) || 30)),
        totalPoints,
        teacherId: user.uid,
        teacherName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        questions: parsed.questions.slice(0, 30),
        isPublished: true,
        createdAt: serverTimestamp(),
      });

      setStatusMsg(
        tr(
          `تم نشر الامتحان «${cleanTitle}» (${parsed.questions.length} أسئلة · ${totalPoints} درجة) بنجاح!`,
          `Exam "${cleanTitle}" (${parsed.questions.length} questions · ${totalPoints} pts) published successfully!`,
        ),
      );
      onPublished?.(cleanTitle);
      setParsed(null);
      setSourceFileName('');
      if (onRefresh) await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'exams');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`bg-white border border-sky-200 rounded-xl ${compact ? 'p-5' : 'p-6'} space-y-5`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 font-display">
              {tr(
                'قالب نموذج الامتحان الإلكتروني (تحميل ورفع)',
                'Online Exam Template (Download & Upload)',
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {tr(
                'حمّل القالب الجاهز بصيغة Excel (CSV) أو JSON، أضف الأسئلة (اختيار من متعدد ومقالي)، ثم ارفعه لينزل الامتحان جاهزاً للتصحيح الآلي.',
                'Download the ready Excel (CSV) or JSON template, fill in MCQ and essay questions, then upload it to publish an auto-graded exam instantly.',
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadExamCsvTemplate(isEn)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {tr('تحميل قالب Excel (CSV)', 'Download CSV (Excel)')}
          </button>
          <button
            type="button"
            onClick={() => downloadExamJsonTemplate(isEn)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {tr('تحميل قالب JSON', 'Download JSON')}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label={tr('إغلاق', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Guide Toggle */}
      <div>
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 hover:text-sky-950"
        >
          <Info className="w-3.5 h-3.5" />
          {tr('طريقة تعبئة القالب والأعمدة المطلوبة', 'How to fill in the template columns')}
          {guideOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {guideOpen && (
          <div className="mt-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-2 leading-relaxed">
            <p>
              <strong>{tr('1. بيانات الامتحان (تُكتب في الصف الأول فقط):', '1. Exam info (first row only):')}</strong>{' '}
              {tr(
                'عنوان الامتحان (exam_title)، المادة (subject)، المرحلة (stage: primary / middle / high / university)، الصف الدراسي (grade_level)، العام الدراسي (academic_year)، والمدة بالدقائق (duration_minutes).',
                'exam_title, subject, stage (primary / middle / high / university), grade_level, academic_year, and duration_minutes (5–300).',
              )}
            </p>
            <p>
              <strong>{tr('2. أسئلة الاختيار من متعدد:', '2. Multiple-choice questions:')}</strong>{' '}
              {tr(
                'اكتب mcq في عمود question_type، واملأ الخيارات (option_1 إلى option_4)، وضع رقم الإجابة الصحيحة من 1 إلى 4 في عمود correct_option_number.',
                'Set question_type to mcq, fill option_1 through option_4, and enter the correct option number (1–4) in correct_option_number.',
              )}
            </p>
            <p>
              <strong>{tr('3. الأسئلة المقالية / النصية:', '3. Essay / short-answer questions:')}</strong>{' '}
              {tr(
                'اكتب text في عمود question_type، وضع الكلمات المفتاحية للتصحيح الآلي مفصولة بعلامة | في عمود keywords، والإجابة النموذجية في model_answer.',
                'Set question_type to text, list auto-grading keywords separated by | in keywords, and provide the model_answer.',
              )}
            </p>
            <p className="text-slate-500">
              {tr(
                'الحد الأقصى: 30 سؤالاً لكل امتحان · يُفتح ملف CSV مباشرة في Microsoft Excel أو Google Sheets بدعم كامل للغة العربية.',
                'Limit: 30 questions per exam · The CSV file opens cleanly in Microsoft Excel and Google Sheets.',
              )}
            </p>
          </div>
        )}
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFile(e.dataTransfer.files?.[0] || null);
        }}
        className="border-2 border-dashed border-sky-200 bg-sky-50/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <FileUp className="w-6 h-6 text-sky-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              {sourceFileName
                ? tr(`الملف المختار: ${sourceFileName}`, `Loaded file: ${sourceFileName}`)
                : tr(
                    'اسحب ملف الامتحان المعبأ (CSV أو JSON) هنا أو اضغط لاختياره',
                    'Drag your completed exam template (CSV or JSON) here or click to browse',
                  )}
            </p>
            <p className="text-xs text-slate-500">
              {tr(
                'سيتم عرض معاينة كاملة للأسئلة لتعديل أي بيانات قبل النشر للطلاب.',
                'You will get a full preview of the questions to review and edit before publishing.',
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0] || null)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-sky-800 bg-white border border-sky-300 rounded-lg hover:bg-sky-50 whitespace-nowrap"
          >
            <UploadCloud className="w-4 h-4" />
            {sourceFileName ? tr('رفع ملف آخر', 'Upload Another') : tr('رفع القالب', 'Upload File')}
          </button>
        </div>
      </div>

      {/* Messages */}
      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-sm text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Parsed Preview & Edit before publishing */}
      {parsed && (
        <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 font-display">
                {tr('معاينة النموذج المستورد قبل النشر', 'Preview Imported Exam Before Publishing')}
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 font-mono-nums">
                {parsed.questions.length} {tr('أسئلة', 'questions')} ·{' '}
                {parsed.questions.reduce((acc, q) => acc + q.points, 0)}{' '}
                {tr('درجة إجمالية', 'total points')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setParsed(null);
                setSourceFileName('');
              }}
              className="text-xs font-medium text-slate-600 hover:text-red-700"
            >
              {tr('مسح المعاينة', 'Clear Preview')}
            </button>
          </div>

          {parsed.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
              {parsed.warnings.map((w, idx) => (
                <p key={idx}>• {w}</p>
              ))}
            </div>
          )}

          {/* Editable metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={parsed.title}
              onChange={(e) => setParsed({ ...parsed, title: e.target.value })}
              placeholder={tr('عنوان الامتحان *', 'Exam title *')}
              className="md:col-span-2 p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={parsed.subject}
              onChange={(e) => setParsed({ ...parsed, subject: e.target.value })}
              placeholder={tr('المادة *', 'Subject *')}
              className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            />
            <select
              value={parsed.stage}
              onChange={(e) => {
                const next = e.target.value as AcademicStage;
                setParsed({ ...parsed, stage: next, gradeLevel: STAGE_GRADES[next][0] });
                setSelectedCourseId('');
              }}
              className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="primary">{stageLabel('primary')}</option>
              <option value="middle">{stageLabel('middle')}</option>
              <option value="high">{stageLabel('high')}</option>
              <option value="university">{stageLabel('university')}</option>
            </select>
            <select
              value={parsed.gradeLevel}
              onChange={(e) => setParsed({ ...parsed, gradeLevel: e.target.value })}
              className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="كل الصفوف">{tr('كل صفوف المرحلة', 'All grades in stage')}</option>
              {STAGE_GRADES[parsed.stage].map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={parsed.academicYear}
                onChange={(e) => setParsed({ ...parsed, academicYear: e.target.value })}
                className="p-2.5 text-xs bg-white border border-slate-200 rounded-lg font-mono-nums"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={5}
                max={300}
                value={parsed.durationMinutes}
                onChange={(e) =>
                  setParsed({ ...parsed, durationMinutes: Number(e.target.value) || 30 })
                }
                placeholder={tr('المدة (د)', 'Min')}
                className="p-2.5 text-sm bg-white border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
          </div>

          {courses.length > 0 && (
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full p-2.5 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="">
                {tr('ربط بمقرر دراسي (اختياري)', 'Link to a course (optional)')}
              </option>
              {courses
                .filter(
                  (c) =>
                    c.isActive &&
                    c.stage === parsed.stage &&
                    (parsed.gradeLevel === 'كل الصفوف' || c.gradeLevel === parsed.gradeLevel),
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.code}) — {c.teacherName}
                  </option>
                ))}
            </select>
          )}

          {/* Questions list */}
          <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
            {parsed.questions.map((q, idx) => (
              <div
                key={q.id}
                className="p-3.5 bg-white border border-slate-200 rounded-lg text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono-nums text-sky-700">{idx + 1}.</span> {q.prompt}
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-nums text-slate-500">
                      {q.points} {tr('د', 'pts')} · {q.type === 'mcq' ? 'MCQ' : tr('مقالي', 'Essay')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setParsed({
                          ...parsed,
                          questions: parsed.questions.filter((item) => item.id !== q.id),
                        })
                      }
                      className="text-slate-400 hover:text-red-700"
                      aria-label={tr('إزالة السؤال', 'Remove question')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {q.type === 'mcq' && q.options ? (
                  <p className="text-slate-600">
                    {q.options.map((opt, optIdx) => (
                      <span
                        key={optIdx}
                        className={`inline-block ${isEn ? 'mr-3' : 'ml-3'} ${
                          optIdx === q.correctIndex ? 'text-emerald-700 font-bold' : ''
                        }`}
                      >
                        {optIdx + 1}) {opt}
                      </span>
                    ))}
                  </p>
                ) : (
                  <p className="text-slate-600">
                    {q.keywords && q.keywords.length > 0 && (
                      <span>
                        {tr('الكلمات المفتاحية:', 'Keywords:')} {q.keywords.join(' · ')}
                      </span>
                    )}
                    {q.modelAnswer && (
                      <span className="block text-slate-500 mt-0.5">
                        {tr('الإجابة النموذجية:', 'Model answer:')} {q.modelAnswer}
                      </span>
                    )}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={busy || parsed.questions.length === 0}
              onClick={handlePublish}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
            >
              <UploadCloud className="w-4 h-4" />
              {busy
                ? tr('جاري النشر...', 'Publishing...')
                : tr('اعتماد ونشر الامتحان الإلكتروني', 'Confirm & Publish Exam')}
            </button>

            {onLoadIntoBuilder && (
              <button
                type="button"
                disabled={parsed.questions.length === 0}
                onClick={() => {
                  onLoadIntoBuilder(parsed);
                  setParsed(null);
                  setSourceFileName('');
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-sky-800 bg-white border border-sky-300 rounded-lg hover:bg-sky-50"
              >
                {tr('فتح في محرر الأسئلة للتعديل', 'Load into Question Builder')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
