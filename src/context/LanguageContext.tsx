import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityCategory,
  AttendanceStatus,
  AwardCategory,
  EffectivenessVerdict,
  FINANCE_CATEGORY_LABELS,
  InstitutionAgreementStatus,
  StageFilter,
  UserRole,
} from '../types/platform';

export type AppLanguage = 'ar' | 'en';

const STORAGE_KEY = 'madarik_lang_v1';

const STAGE_EN: Record<StageFilter, string> = {
  all: 'All Stages',
  primary: 'Primary Stage',
  middle: 'Middle Stage',
  high: 'Secondary Stage',
  university: 'University Stage',
};

const STAGE_AR: Record<StageFilter, string> = {
  all: 'كل المراحل الدراسية',
  primary: 'المرحلة الابتدائية',
  middle: 'المرحلة المتوسطة',
  high: 'المرحلة الثانوية',
  university: 'المرحلة الجامعية',
};

const ROLE_EN: Record<UserRole, string> = {
  student: 'Student',
  teacher: 'Teacher / Lecturer',
  supervisor: 'Academic Supervisor',
  staff: 'Staff / Admin Worker',
  parent: 'Parent / Guardian',
  finance: 'Finance Officer',
  channel_manager: 'Channel & Radio Manager',
  admin: 'System Admin',
};

const ROLE_AR: Record<UserRole, string> = {
  student: 'طالب',
  teacher: 'معلم / محاضر',
  supervisor: 'مشرف تربوي',
  staff: 'موظف إداري / عامل',
  parent: 'ولي أمر',
  finance: 'مسؤول مالي',
  channel_manager: 'موظف إدارة القناة والإذاعة',
  admin: 'مدير النظام',
};

const AGREEMENT_EN: Record<InstitutionAgreementStatus, string> = {
  active: 'Active Agreement',
  trial: 'Marketing Demo & Trial',
  pending: 'Contract Pending',
};

const AGREEMENT_AR: Record<InstitutionAgreementStatus, string> = {
  active: 'اتفاقية مفعّلة',
  trial: 'عرض تسويقي وتجربة',
  pending: 'قيد استكمال التعاقد',
};

const ACTIVITY_CAT_EN: Record<ActivityCategory, string> = {
  science_club: 'Science Club',
  arts: 'Arts & Design',
  sports: 'Sports',
  volunteering: 'Volunteering',
  innovation: 'Innovation & Robotics',
  cultural: 'Culture & Literature',
};

const ACTIVITY_CAT_AR: Record<ActivityCategory, string> = {
  science_club: 'النادي العلمي',
  arts: 'الفنون والتصميم',
  sports: 'النشاط الرياضي',
  volunteering: 'العمل التطوعي',
  innovation: 'الابتكار والروبوتيكس',
  cultural: 'النشاط الثقافي والأدبي',
};

const BEHAVIOR_EN = {
  excellent: 'Excellent & Proactive',
  very_good: 'Very Good & Disciplined',
  good: 'Good',
  needs_support: 'Needs Follow-up',
} as const;

const BEHAVIOR_AR = {
  excellent: 'ممتاز ومبادر',
  very_good: 'جيد جداً ومنضبط',
  good: 'جيد',
  needs_support: 'يحتاج إلى متابعة',
} as const;

const FINANCE_CAT_EN: Record<keyof typeof FINANCE_CATEGORY_LABELS, string> = {
  tuition: 'Tuition Fees',
  books: 'Books & References',
  transport: 'Transport & Bus',
  salaries: 'Salaries & Rewards',
  maintenance: 'Maintenance & Equipment',
  activities: 'Activities Support',
  utilities: 'Utilities & Internet',
};

const ATTENDANCE_EN: Record<AttendanceStatus, string> = {
  present: 'Present on Time',
  late: 'Late Arrival',
  excused: 'Excused Absence',
  absent: 'Unexcused Absence',
};

const ATTENDANCE_AR: Record<AttendanceStatus, string> = {
  present: 'حاضر في الموعد',
  late: 'حضور متأخر',
  excused: 'غياب بعذر رسمي',
  absent: 'غائب بدون عذر',
};

const VERDICT_EN: Record<EffectivenessVerdict, string> = {
  exemplary: 'Exemplary & Effective',
  effective: 'Effective Performance',
  needs_coaching: 'Needs Coaching',
  under_review: 'Under Review',
};

const VERDICT_AR: Record<EffectivenessVerdict, string> = {
  exemplary: 'أداء فاعل ومتميز',
  effective: 'أدى دوره بفاعلية',
  needs_coaching: 'يحتاج إلى توجيه وتطوير',
  under_review: 'قيد المتابعة الميدانية',
};

const AWARD_EN: Record<AwardCategory, string> = {
  ideal_student: 'Ideal Student',
  ideal_teacher: 'Ideal Teacher',
  ideal_staff: 'Ideal Staff / Supervisor',
};

const AWARD_AR: Record<AwardCategory, string> = {
  ideal_student: 'الطالب المثالي',
  ideal_teacher: 'المعلم المثالي',
  ideal_staff: 'الموظف / المشرف المثالي',
};

const GRADE_EN_MAP: Record<string, string> = {
  'الصف الأول الابتدائي': 'Grade 1 (Primary)',
  'الصف الثاني الابتدائي': 'Grade 2 (Primary)',
  'الصف الثالث الابتدائي': 'Grade 3 (Primary)',
  'الصف الرابع الابتدائي': 'Grade 4 (Primary)',
  'الصف الخامس الابتدائي': 'Grade 5 (Primary)',
  'الصف السادس الابتدائي': 'Grade 6 (Primary)',
  'الصف الأول المتوسط': 'Grade 7 (Middle 1)',
  'الصف الثاني المتوسط': 'Grade 8 (Middle 2)',
  'الصف الثالث المتوسط': 'Grade 9 (Middle 3)',
  'الصف الأول الثانوي': 'Grade 10 (Secondary 1)',
  'الصف الثاني الثانوي': 'Grade 11 (Secondary 2)',
  'الصف الثالث الثانوي': 'Grade 12 (Secondary 3)',
  'السنة الأولى الجامعية': 'University Year 1',
  'السنة الثانية الجامعية': 'University Year 2',
  'السنة الثالثة الجامعية': 'University Year 3',
  'السنة الرابعة الجامعية': 'University Year 4',
};

function loadInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ar';
}

interface LanguageContextValue {
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  isEn: boolean;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  tr: (ar: string, en: string) => string;
  stageLabel: (stage: StageFilter) => string;
  roleLabel: (role: UserRole) => string;
  agreementLabel: (status: InstitutionAgreementStatus) => string;
  activityCategoryLabel: (cat: ActivityCategory) => string;
  behaviorLabel: (key: keyof typeof BEHAVIOR_AR) => string;
  financeCategoryLabel: (cat: keyof typeof FINANCE_CATEGORY_LABELS) => string;
  attendanceStatusLabel: (status: AttendanceStatus) => string;
  verdictLabel: (verdict: EffectivenessVerdict) => string;
  awardCategoryLabel: (cat: AwardCategory) => string;
  gradeLabel: (grade: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => loadInitialLanguage());

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'en' : 'ar');
  }, [lang, setLang]);

  const dir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';
  const isEn = lang === 'en';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title =
      lang === 'en'
        ? 'Madarik Educational Platform — Integrated E-Learning'
        : 'منصة مدارك التعليمية — التعليم الإلكتروني المتكامل';
  }, [lang, dir]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir,
      isEn,
      setLang,
      toggleLang,
      tr: (ar: string, en: string) => (isEn ? en : ar),
      stageLabel: (stage) => (isEn ? STAGE_EN[stage] : STAGE_AR[stage]),
      roleLabel: (role) => (isEn ? ROLE_EN[role] : ROLE_AR[role]),
      agreementLabel: (status) => (isEn ? AGREEMENT_EN[status] : AGREEMENT_AR[status]),
      activityCategoryLabel: (cat) => (isEn ? ACTIVITY_CAT_EN[cat] : ACTIVITY_CAT_AR[cat]),
      behaviorLabel: (key) => (isEn ? BEHAVIOR_EN[key] : BEHAVIOR_AR[key]),
      financeCategoryLabel: (cat) => (isEn ? FINANCE_CAT_EN[cat] : FINANCE_CATEGORY_LABELS[cat]),
      attendanceStatusLabel: (status) => (isEn ? ATTENDANCE_EN[status] : ATTENDANCE_AR[status]),
      verdictLabel: (verdict) => (isEn ? VERDICT_EN[verdict] : VERDICT_AR[verdict]),
      awardCategoryLabel: (cat) => (isEn ? AWARD_EN[cat] : AWARD_AR[cat]),
      gradeLabel: (grade) => (isEn ? GRADE_EN_MAP[grade] || grade : grade),
    }),
    [lang, dir, isEn, setLang, toggleLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
