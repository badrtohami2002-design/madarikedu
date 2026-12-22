import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  ClipboardCheck,
  GraduationCap,
  Layers,
  Palette,
  Radio,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import {
  AcademicStage,
  PartnerInstitution,
  StageFilter,
} from '../types/platform';

export type WorkspaceSection =
  | 'overview'
  | 'student_space'
  | 'learning'
  | 'broadcast'
  | 'exams'
  | 'activities_parents'
  | 'teacher_finance'
  | 'staff_excellence'
  | 'curriculum'
  | 'partner_institutions';

interface OverviewPortalProps {
  stageFilter: StageFilter;
  setStageFilter: (stage: StageFilter) => void;
  onNavigate: (section: WorkspaceSection) => void;
  counts: {
    lectures: number;
    library: number;
    exams: number;
    activities: number;
  };
  isSignedIn: boolean;
  hasStudentSession?: boolean;
  studentSummary?: string;
  activeInstitution?: PartnerInstitution | null;
  onOpenPartnerLogin?: () => void;
  onSignIn: () => void;
  signingIn: boolean;
}

export function OverviewPortal({
  stageFilter,
  setStageFilter,
  onNavigate,
  counts,
  isSignedIn,
  hasStudentSession = false,
  studentSummary,
  activeInstitution = null,
  onOpenPartnerLogin,
  onSignIn,
  signingIn,
}: OverviewPortalProps) {
  const { isEn, tr, stageLabel, agreementLabel } = useLanguage();
  const DirArrow = isEn ? ArrowRight : ArrowLeft;
  const alignCls = isEn ? 'text-left' : 'text-right';

  const stageCards: { id: AcademicStage; title: string; subtitle: string; tracks: string }[] = [
    {
      id: 'primary',
      title: tr('المرحلة الابتدائية', 'Primary Stage'),
      subtitle: tr(
        'تأسيس القراءة والرياضيات والعلوم المبسطة والمهارات التفاعلية',
        'Foundational reading, math, simplified science, and interactive skills',
      ),
      tracks: tr('الصفوف 1–6 · حصص مرئية وأنشطة صفية', 'Grades 1–6 · Video lessons & activities'),
    },
    {
      id: 'middle',
      title: tr('المرحلة المتوسطة', 'Middle Stage'),
      subtitle: tr(
        'تعميق التفكير العلمي واللغات والمهارات الرقمية المبكرة',
        'Strengthening scientific thinking, languages, and early digital skills',
      ),
      tracks: tr('الصفوف 7–9 · مختبرات وتقييمات مرحلية', 'Grades 7–9 · Labs & periodic assessments'),
    },
    {
      id: 'high',
      title: tr('المرحلة الثانوية', 'Secondary Stage'),
      subtitle: tr(
        'مسارات علمية وأدبية ومراجعات مكثفة واختبارات محاكية',
        'Science and humanities tracks, intensive reviews, and mock exams',
      ),
      tracks: tr('الصفوف 10–12 · بث مباشر وبنوك أسئلة', 'Grades 10–12 · Live stream & question banks'),
    },
    {
      id: 'university',
      title: tr('المرحلة الجامعية', 'University Stage'),
      subtitle: tr(
        'مقررات تخصصية، أبحاث أكاديمية، ومكتبة مراجع محكمة',
        'Specialized courses, academic research, and peer-reviewed reference library',
      ),
      tracks: tr('البكالوريوس والدراسات · ندوات وبحوث', 'Undergraduate & graduate · Seminars & research'),
    },
  ];

  return (
    <div className="space-y-12">
      {/* Hero Split Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-8 lg:p-10 flex flex-col justify-between">
          <div className="space-y-6">
            {activeInstitution && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50/70 border border-sky-200 rounded-xl px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  {activeInstitution.logoUrl ? (
                    <img
                      src={activeInstitution.logoUrl}
                      alt={activeInstitution.name}
                      className="h-11 max-w-[120px] object-contain rounded border border-slate-200 bg-white px-2 py-1 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {activeInstitution.name}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {activeInstitution.city} · {tr('كود', 'Code')}{' '}
                      <span className="font-mono-nums">{activeInstitution.partnerCode}</span> ·{' '}
                      {agreementLabel(activeInstitution.agreementStatus)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('partner_institutions')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{tr('تعديل الشعار', 'Edit Logo')}</span>
                </button>
              </div>
            )}

            <p className="text-base sm:text-lg font-bold text-red-700 font-display">
              {tr(
                'منصة مدارك التعليمية من شركة البرجوب للحلول الرقمية',
                'Madarik Educational Platform by Albarajoub Digital Solutions',
              )}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-tight font-display">
              {activeInstitution
                ? tr(
                    `البوابة الرقمية الموحدة لمؤسسة ${activeInstitution.name}`,
                    `Unified Digital Portal for ${activeInstitution.name}`,
                  )
                : tr(
                    'منصة تعليمية متكاملة للمحاضرات والامتحانات ومتابعة الأسرة والإدارة',
                    'An integrated learning platform for lectures, exams, families, and administration',
                  )}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
              {tr(
                'تجمع منصة مدارك التعليمية بين الفصول الرقمية والمكتبة الإلكترونية والبث الإذاعي والتلفزيوني التعليمي، مع منظومة اختبارات إلكترونية بالتصحيح التلقائي وبوابة لرفع إبداعات الطلاب ومتابعة أولياء الأمور وسجلات الرسوم والمصروفات.',
                'Madarik Educational Platform unifies digital classrooms, an e-library, educational radio and TV broadcasts, auto-graded online exams, student activity showcases, parent follow-up, and tuition/finance management.',
              )}
            </p>
            {studentSummary && (
              <p className="text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-4 py-2.5">
                {studentSummary}
              </p>
            )}
          </div>

          <div className="pt-8 mt-8 border-t border-slate-100 flex flex-wrap items-center gap-3">
            {hasStudentSession ? (
              <button
                type="button"
                onClick={() => onNavigate('student_space')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
              >
                {tr('فتح حقيبتي الدراسية', 'Open My Backpack')}
                <DirArrow className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('learning')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
              >
                {tr('استعراض المحاضرات والمكتبة', 'Browse Lectures & Library')}
                <DirArrow className="w-4 h-4" />
              </button>
            )}
            {!isSignedIn ? (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {signingIn
                  ? tr('جاري تسجيل الدخول...', 'Signing in...')
                  : tr('دخول الطالب بالكود أو Google', 'Student Code or Google Login')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                {tr('دخول قاعة الامتحانات الإلكترونية', 'Enter Online Exam Hall')}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenPartnerLogin ? onOpenPartnerLogin() : onNavigate('partner_institutions')
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Building2 className="w-4 h-4" />
              <span>
                {activeInstitution
                  ? tr('تغيير المؤسسة الشريكة أو شعارها', 'Switch Partner Institution / Logo')
                  : tr(
                      'واجهة دخول المؤسسات الشريكة وتعديل الشعار',
                      'Partner Institution Login & Logo',
                    )}
              </span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 min-h-[340px]">
          <img
            src={PLATFORM_IMAGES.heroCampus}
            alt={tr(
              'الحرم التعليمي والمكتبة الرقمية في منصة مدارك التعليمية',
              'Digital campus and library on Madarik Educational Platform',
            )}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-900/20 to-transparent flex flex-col justify-end p-7">
            <p className="text-xs text-slate-200">
              {tr(
                'المراحل التعليمية الأربع · نظام موحد للتعليم الحضوري والإلكتروني',
                'Four academic stages · Unified system for in-person and online learning',
              )}
            </p>
            <p className="text-lg font-semibold text-white mt-1 font-display">
              {tr(
                'تواصل فوري بين المعلم والطالب وولي الأمر والإدارة المالية',
                'Real-time connection between teachers, students, parents, and finance',
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip directly below hero */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{tr('المحاضرات المتاحة', 'Available Lectures')}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">{counts.lectures}</p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('مسجلة ومباشرة لجميع المراحل', 'Recorded & live for all stages')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{tr('المكتبة الرقمية', 'Digital Library')}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">{counts.library}</p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('مراجع وكتب وملخصات دراسية', 'Books, references & study notes')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{tr('الاختبارات الإلكترونية', 'Online Exams')}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">{counts.exams}</p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('تصحيح آلي للخيارات والنصوص', 'Auto-grading for MCQ & written items')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{tr('إبداعات وأنشطة الطلاب', 'Student Activities')}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">{counts.activities}</p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('مشاريع علمية ومبادرات اجتماعية', 'Science projects & community initiatives')}
          </p>
        </div>
      </section>

      {/* Academic Stages Filter Selector */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 font-display">
              {tr('المسارات الدراسية حسب المرحلة', 'Academic Tracks by Stage')}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {tr(
                'اختر المرحلة الدراسية لتصفية المحاضرات والكتب والامتحانات والأنشطة على مستوى المنصة.',
                'Choose an academic stage to filter lectures, books, exams, and activities across the platform.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStageFilter('all')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              stageFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tr('عرض كل المراحل', 'Show All Stages')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {stageCards.map((card) => {
            const active = stageFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setStageFilter(card.id);
                  onNavigate('learning');
                }}
                className={`${alignCls} rounded-xl p-6 border transition-all flex flex-col justify-between ${
                  active
                    ? 'bg-sky-50/70 border-sky-600'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <p className="text-xs font-medium text-sky-700">{stageLabel(card.id)}</p>
                  <h3 className="text-lg font-bold text-slate-900 font-display">{card.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{card.subtitle}</p>
                </div>
                <p className="text-xs text-slate-500 pt-4 mt-4 border-t border-slate-100">
                  {card.tracks}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Platform Wings Directory */}
      <section className="space-y-5">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 font-display">
            {tr('أقسام وبوابات المنصة', 'Platform Sections & Portals')}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {tr(
              'انتقل مباشرة إلى أي بوابة تعليمية أو إدارية.',
              'Jump straight to any educational or administrative portal.',
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <button
            type="button"
            onClick={() => (isSignedIn ? onNavigate('student_space') : onSignIn())}
            className={`${alignCls} bg-white border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors space-y-3`}
          >
            <GraduationCap className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('حقيبة الطالب حسب الكود والسنة الدراسية', 'Student Backpack by Code & Year')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'الدخول بكود الطالب وكلمة المرور للوصول إلى محاضرات صفك وواجباتك وامتحاناتك ورفع الأنشطة.',
                'Sign in with student code and password to access your stage lectures, assignments, exams, and activities.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('learning')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <BookOpen className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('المحاضرات والمكتبة الرقمية', 'Lectures & Digital Library')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'دروس مرئية مصنفة حسب المرحلة والمادة، مع مكتبة إلكترونية للكتب والملخصات التفاعلية.',
                'Video lessons organized by stage and subject, plus an e-library of books and summaries.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('broadcast')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <Radio className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('القناة التعليمية والإذاعة المدرسية', 'Educational Channel & Radio')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'جدول البث الفضائي التعليمي، البث الإذاعي الصباحي، البودكاست، ودليل رفع المحتوى للمحاضرين.',
                'Video broadcast schedule, school radio, podcasts, and step-by-step upload guides for lecturers.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <ClipboardCheck className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('الامتحانات والتصحيح الإلكتروني', 'Online Exams & Auto-Grading')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'اختبارات أونلاين بأسئلة اختيار من متعدد وأسئلة نصية مقالية مع تصحيح إلكتروني فوري ومراجعة المعلم.',
                'Online MCQ and written exams with instant auto-grading and teacher review.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('activities_parents')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <Sparkles className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('بوابة الأنشطة الاجتماعية وإبداع الطلاب', 'Student Activities & Innovation')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'مساحة مفتوحة لأي طالب لتسجيل الدخول ورفع أنشطته الابتكارية والفنية والتطوعية.',
                'An open showcase for students to upload innovation, arts, and volunteer projects.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('activities_parents')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <Users className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('بوابة متابعة أولياء الأمور', 'Parent Follow-Up Portal')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'ربط الحساب برمز الطالب لمتابعة الحضور والتقييمات السلوكية والدرجات والرسوم الدراسية.',
                'Link with student code to track attendance, behavior, grades, and tuition.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teacher_finance')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <Wallet className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr('ورشة المعلم والشق المالي', 'Teacher Workspace & Finance')}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'رفع المحاضرات والواجبات وبناء الاختبارات وتقييم الطلاب، إلى جانب متابعة دفعيات الرسوم وقيد المنصرفات.',
                'Upload lectures, assignments, exams, and manage fee plans, installments, and statements.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('curriculum')}
            className={`${alignCls} bg-white border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors space-y-3`}
          >
            <Layers className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr(
                'الهيكل الأكاديمي: ربط المرحلة والسنة والمقررات والأساتذة',
                'Academic Structure: Stages, Years, Courses & Teachers',
              )}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'تنظيم ربط الطالب بالمرحلة والسنة الدراسية ومقرراتها، مع إضافة وتعيين الأساتذة للمراحل والسنوات والمقررات.',
                'Connect students to stages, academic years, and courses, and assign teachers to each course.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('staff_excellence')}
            className={`${alignCls} bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3`}
          >
            <Award className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              {tr(
                'إدارة الأساتذة والمشرفين والعاملين ولوحة التكريم',
                'Staff, Supervision & Honors Board',
              )}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {tr(
                'سجل حضور وانصراف الكادر، ومؤشرات مراقبة فاعلية المعلم، ومنظومة تكريم الطالب والمعلم المثالي.',
                'Track staff attendance, teacher effectiveness reviews, and ideal student/teacher awards.',
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('partner_institutions')}
            className={`md:col-span-2 lg:col-span-3 ${alignCls} bg-sky-50/60 border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  {tr(
                    'واجهة دخول المؤسسات التربوية المتعاقدة وتخصيص الشعار (للتسويق والشراكات)',
                    'Partner Institutions Login & Logo Customizer (White-Label)',
                  )}
                </h3>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">
                {tr(
                  'بوابة مخصصة لتسويق منصة مدارك التعليمية للمدارس والجامعات والمؤسسات التربوية المتعاقدة: تسجيل المؤسسة بكود دخول خاص، ورفع أو تعديل شعار المؤسسة ليظهر مباشرة في واجهة المنصة أمام المستفيدين.',
                  'Register contracted schools and universities with a unique partner code and upload or customize their official logo directly in the platform header and hero.',
                )}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 whitespace-nowrap shrink-0">
              {tr('فتح بوابة المؤسسات وتعديل الشعار', 'Open Partner & Logo Portal')}
              <DirArrow className="w-4 h-4" />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
