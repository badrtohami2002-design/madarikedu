import React from 'react';
import {
  ArrowLeft,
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
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import {
  AcademicStage,
  INSTITUTION_AGREEMENT_LABELS,
  PartnerInstitution,
  STAGE_LABELS,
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

const STAGE_CARDS: { id: AcademicStage; title: string; subtitle: string; tracks: string }[] = [
  {
    id: 'primary',
    title: 'المرحلة الابتدائية',
    subtitle: 'تأسيس القراءة والرياضيات والعلوم المبسطة والمهارات التفاعلية',
    tracks: 'الصفوف 1–6 · حصص مرئية وأنشطة صفية',
  },
  {
    id: 'middle',
    title: 'المرحلة المتوسطة',
    subtitle: 'تعميق التفكير العلمي واللغات والمهارات الرقمية المبكرة',
    tracks: 'الصفوف 7–9 · مختبرات وتقييمات مرحلية',
  },
  {
    id: 'high',
    title: 'المرحلة الثانوية',
    subtitle: 'مسارات علمية وأدبية ومراجعات مكثفة واختبارات محاكية',
    tracks: 'الصفوف 10–12 · بث مباشر وبنوك أسئلة',
  },
  {
    id: 'university',
    title: 'المرحلة الجامعية',
    subtitle: 'مقررات تخصصية، أبحاث أكاديمية، ومكتبة مراجع محكمة',
    tracks: 'البكالوريوس والدراسات · ندوات وبحوث',
  },
];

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
                      {activeInstitution.city} · كود{' '}
                      <span className="font-mono-nums">{activeInstitution.partnerCode}</span> ·{' '}
                      {INSTITUTION_AGREEMENT_LABELS[activeInstitution.agreementStatus]}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('partner_institutions')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-white border border-sky-200 rounded-lg hover:bg-sky-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>تعديل الشعار</span>
                </button>
              </div>
            )}

            <p className="text-base sm:text-lg font-bold text-red-700 font-display">
              منصة مدارك التعليمية من شركة البرجوب للحلول الرقمية
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-slate-900 leading-tight font-display">
              {activeInstitution
                ? `البوابة الرقمية الموحدة لمؤسسة ${activeInstitution.name}`
                : 'منصة تعليمية متكاملة للمحاضرات والامتحانات ومتابعة الأسرة والإدارة'}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
              تجمع منصة مدارك التعليمية بين الفصول الرقمية والمكتبة الإلكترونية والبث الإذاعي والتلفزيوني
              التعليمي، مع منظومة اختبارات إلكترونية بالتصحيح التلقائي وبوابة لرفع إبداعات
              الطلاب ومتابعة أولياء الأمور وسجلات الرسوم والمصروفات.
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
                فتح حقيبتي الدراسية
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('learning')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
              >
                استعراض المحاضرات والمكتبة
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {!isSignedIn ? (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {signingIn ? 'جاري تسجيل الدخول...' : 'دخول الطالب بالكود أو Google'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                دخول قاعة الامتحانات الإلكترونية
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
                  ? 'تغيير المؤسسة الشريكة أو شعارها'
                  : 'واجهة دخول المؤسسات الشريكة وتعديل الشعار'}
              </span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 min-h-[340px]">
          <img
            src={PLATFORM_IMAGES.heroCampus}
            alt="الحرم التعليمي والمكتبة الرقمية في منصة مدارك التعليمية"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-900/20 to-transparent flex flex-col justify-end p-7">
            <p className="text-xs text-slate-200">
              المراحل التعليمية الأربع · نظام موحد للتعليم الحضوري والإلكتروني
            </p>
            <p className="text-lg font-semibold text-white mt-1 font-display">
              تواصل فوري بين المعلم والطالب وولي الأمر والإدارة المالية
            </p>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip directly below hero */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">المحاضرات المتاحة</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {counts.lectures}
          </p>
          <p className="text-xs text-slate-500 mt-1">مسجلة ومباشرة لجميع المراحل</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">المكتبة الرقمية</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {counts.library}
          </p>
          <p className="text-xs text-slate-500 mt-1">مراجع وكتب وملخصات دراسية</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">الاختبارات الإلكترونية</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {counts.exams}
          </p>
          <p className="text-xs text-slate-500 mt-1">تصحيح آلي للخيارات والنصوص</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">إبداعات وأنشطة الطلاب</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {counts.activities}
          </p>
          <p className="text-xs text-slate-500 mt-1">مشاريع علمية ومبادرات اجتماعية</p>
        </div>
      </section>

      {/* Academic Stages Filter Selector */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 font-display">
              المسارات الدراسية حسب المرحلة
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              اختر المرحلة الدراسية لتصفية المحاضرات والكتب والامتحانات والأنشطة على مستوى المنصة.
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
            عرض كل المراحل
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {STAGE_CARDS.map((card) => {
            const active = stageFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setStageFilter(card.id);
                  onNavigate('learning');
                }}
                className={`text-right rounded-xl p-6 border transition-all flex flex-col justify-between ${
                  active
                    ? 'bg-sky-50/70 border-sky-600'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2">
                  <p className="text-xs font-medium text-sky-700">{STAGE_LABELS[card.id]}</p>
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
          <h2 className="text-2xl font-bold text-slate-900 font-display">أقسام وبوابات المنصة</h2>
          <p className="text-sm text-slate-600 mt-1">
            انتقل مباشرة إلى أي بوابة تعليمية أو إدارية.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <button
            type="button"
            onClick={() => (isSignedIn ? onNavigate('student_space') : onSignIn())}
            className="text-right bg-white border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors space-y-3"
          >
            <GraduationCap className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              حقيبة الطالب حسب الكود والسنة الدراسية
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              الدخول بكود الطالب وكلمة المرور للوصول إلى محاضرات صفك وواجباتك وامتحاناتك ورفع
              الأنشطة.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('learning')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <BookOpen className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              المحاضرات والمكتبة الرقمية
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              دروس مرئية مصنفة حسب المرحلة والمادة، مع مكتبة إلكترونية للكتب والملخصات التفاعلية.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('broadcast')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <Radio className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              القناة التعليمية والإذاعة المدرسية
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              جدول البث الفضائي التعليمي، والبث الصوتي الصباحي للإذاعة المدرسية والبودكاست التربوي.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <ClipboardCheck className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              الامتحانات والتصحيح الإلكتروني
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              اختبارات أونلاين بأسئلة اختيار من متعدد وأسئلة نصية مقالية مع تصحيح إلكتروني فوري ومراجعة المعلم.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('activities_parents')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <Sparkles className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              بوابة الأنشطة الاجتماعية وإبداع الطلاب
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              مساحة مفتوحة لأي طالب لتسجيل الدخول ورفع أنشطته الابتكارية والفنية والتطوعية.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('activities_parents')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <Users className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              بوابة متابعة أولياء الأمور
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              ربط الحساب برمز الطالب لمتابعة الحضور والتقييمات السلوكية والدرجات والرسوم الدراسية.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('teacher_finance')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <Wallet className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              ورشة المعلم والشق المالي
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              رفع المحاضرات والواجبات وبناء الاختبارات وتقييم الطلاب، إلى جانب متابعة دفعيات الرسوم وقيد المنصرفات.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('curriculum')}
            className="text-right bg-white border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors space-y-3"
          >
            <Layers className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              الهيكل الأكاديمي: ربط المرحلة والسنة والمقررات والأساتذة
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              تنظيم ربط الطالب بالمرحلة والسنة الدراسية ومقرراتها، مع إضافة وتعيين الأساتذة
              للمراحل والسنوات والمقررات.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('staff_excellence')}
            className="text-right bg-white border border-slate-200 rounded-xl p-6 hover:border-slate-300 transition-colors space-y-3"
          >
            <Award className="w-5 h-5 text-sky-700" />
            <h3 className="text-lg font-bold text-slate-900 font-display">
              إدارة الأساتذة والمشرفين والعاملين ولوحة التكريم
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              سجل حضور وانصراف الكادر، ومؤشرات مراقبة فاعلية المعلم، ومنظومة تكريم الطالب
              والمعلم المثالي.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('partner_institutions')}
            className="md:col-span-2 lg:col-span-3 text-right bg-sky-50/60 border border-sky-200 rounded-xl p-6 hover:border-sky-400 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  واجهة دخول المؤسسات التربوية المتعاقدة وتخصيص الشعار (للتسويق والشراكات)
                </h3>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed max-w-4xl">
                بوابة مخصصة لتسويق منصة مدارك التعليمية للمدارس والجامعات والمؤسسات التربوية المتعاقدة:
                تسجيل المؤسسة بكود دخول خاص، ورفع أو تعديل شعار المؤسسة ليظهر مباشرة في واجهة
                المنصة أمام المستفيدين.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 whitespace-nowrap shrink-0">
              فتح بوابة المؤسسات وتعديل الشعار
              <ArrowLeft className="w-4 h-4" />
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
