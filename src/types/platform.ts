export type AcademicStage = 'primary' | 'middle' | 'high' | 'university';
export type StageFilter = AcademicStage | 'all';
export type UserRole =
  | 'student'
  | 'teacher'
  | 'supervisor'
  | 'staff'
  | 'parent'
  | 'finance'
  | 'channel_manager'
  | 'admin';

export const STAGE_LABELS: Record<StageFilter, string> = {
  all: 'كل المراحل الدراسية',
  primary: 'المرحلة الابتدائية',
  middle: 'المرحلة المتوسطة',
  high: 'المرحلة الثانوية',
  university: 'المرحلة الجامعية',
};

export const STAGE_GRADES: Record<AcademicStage, string[]> = {
  primary: [
    'الصف الأول الابتدائي',
    'الصف الثاني الابتدائي',
    'الصف الثالث الابتدائي',
    'الصف الرابع الابتدائي',
    'الصف الخامس الابتدائي',
    'الصف السادس الابتدائي',
  ],
  middle: [
    'الصف الأول المتوسط',
    'الصف الثاني المتوسط',
    'الصف الثالث المتوسط',
  ],
  high: [
    'الصف الأول الثانوي',
    'الصف الثاني الثانوي',
    'الصف الثالث الثانوي',
  ],
  university: [
    'السنة الأولى الجامعية',
    'السنة الثانية الجامعية',
    'السنة الثالثة الجامعية',
    'السنة الرابعة الجامعية',
  ],
};

export const ACADEMIC_YEARS = ['2026 - 2027', '2025 - 2026'] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'طالب',
  teacher: 'معلم / محاضر',
  supervisor: 'مشرف تربوي',
  staff: 'موظف إداري / عامل',
  parent: 'ولي أمر',
  finance: 'مسؤول مالي',
  channel_manager: 'موظف إدارة القناة والإذاعة',
  admin: 'مدير النظام',
};

export const ACTIVITY_CATEGORY_LABELS = {
  science_club: 'النادي العلمي',
  arts: 'الفنون والتصميم',
  sports: 'النشاط الرياضي',
  volunteering: 'العمل التطوعي',
  innovation: 'الابتكار والروبوتيكس',
  cultural: 'النشاط الثقافي والأدبي',
} as const;

export type ActivityCategory = keyof typeof ACTIVITY_CATEGORY_LABELS;

export const BEHAVIOR_LABELS = {
  excellent: 'ممتاز ومبادر',
  very_good: 'جيد جداً ومنضبط',
  good: 'جيد',
  needs_support: 'يحتاج إلى متابعة',
} as const;

export const FINANCE_CATEGORY_LABELS = {
  tuition: 'رسوم دراسية',
  books: 'رسوم كتب ومراجع',
  transport: 'ترحيل ومواصلات',
  salaries: 'رواتب ومكافآت',
  maintenance: 'صيانة وتجهيزات',
  activities: 'دعم الأنشطة',
  utilities: 'تشغيل وكهرباء وإنترنت',
} as const;

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  CODE_PATTERN: /^[a-zA-Z0-9_-]+$/,
  TITLE_MAX: 140,
  NAME_MAX: 80,
  DESC_MAX: 1200,
  LONG_TEXT_MAX: 3000,
  URL_MAX: 400,
  NOTE_MAX: 600,
} as const;

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  stage: StageFilter;
  gradeLevel?: string;
  academicYear?: string;
  studentCode: string;
  enrolledCourseIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParentLink {
  id: string;
  parentId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  relation: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  teacherId: string;
  teacherName: string;
  creditHours: number;
  description: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Lecture {
  id: string;
  title: string;
  subject: string;
  courseId?: string;
  courseTitle?: string;
  stage: AcademicStage;
  gradeLevel?: string;
  academicYear?: string;
  description: string;
  teacherId: string;
  teacherName: string;
  videoUrl?: string;
  attachmentName?: string;
  durationMinutes: number;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface LibraryItem {
  id: string;
  title: string;
  author: string;
  category: string;
  stage: AcademicStage;
  format: 'pdf' | 'epub' | 'notes' | 'interactive';
  pages: number;
  summary: string;
  resourceUrl?: string;
  uploadedBy: string;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface BroadcastChannel {
  id: string;
  title: string;
  channelType: 'tv' | 'radio' | 'podcast';
  stage: StageFilter;
  subject?: string;
  hostName: string;
  scheduleTime: string;
  durationMinutes?: number;
  summary: string;
  streamUrl?: string;
  mediaFileName?: string;
  isLive: boolean;
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface ChannelSettings {
  id: string;
  managerUid?: string;
  managerName: string;
  managerTitle: string;
  shiftNote?: string;
  isActive: boolean;
  assignedBy: string;
  updatedAt?: unknown;
}

export interface Assignment {
  id: string;
  title: string;
  subject: string;
  courseId?: string;
  courseTitle?: string;
  stage: AcademicStage;
  gradeLevel?: string;
  academicYear?: string;
  instructions: string;
  dueDate: string;
  maxScore: number;
  teacherId: string;
  teacherName: string;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  studentId: string;
  studentName: string;
  stage: AcademicStage;
  answerText: string;
  attachmentUrl?: string;
  status: 'submitted' | 'graded';
  score: number;
  maxScore: number;
  feedback?: string;
  gradedBy?: string;
  submittedAt?: unknown;
}

export interface ExamQuestion {
  id: string;
  type: 'mcq' | 'text';
  prompt: string;
  points: number;
  options?: string[];
  correctIndex?: number;
  keywords?: string[];
  modelAnswer?: string;
}

export interface OnlineExam {
  id: string;
  title: string;
  subject: string;
  courseId?: string;
  courseTitle?: string;
  stage: AcademicStage;
  gradeLevel?: string;
  academicYear?: string;
  durationMinutes: number;
  totalPoints: number;
  teacherId: string;
  teacherName: string;
  questions: ExamQuestion[];
  isPublished: boolean;
  createdAt?: unknown;
}

export interface ExamAnswerRecord {
  questionId: string;
  questionType: 'mcq' | 'text';
  prompt: string;
  selectedIndex: number | null;
  textAnswer: string;
  autoPoints: number;
  manualPoints: number;
  maxPoints: number;
  matchedKeywords: string[];
}

export interface ExamSubmission {
  id: string;
  examId: string;
  examTitle: string;
  subject: string;
  stage: AcademicStage;
  studentId: string;
  studentName: string;
  answers: ExamAnswerRecord[];
  autoScore: number;
  finalScore: number;
  totalPoints: number;
  status: 'auto_graded' | 'reviewed';
  teacherNote?: string;
  submittedAt?: unknown;
}

export interface StudentActivity {
  id: string;
  title: string;
  category: ActivityCategory;
  stage: AcademicStage;
  gradeLevel?: string;
  academicYear?: string;
  description: string;
  mediaNote?: string;
  studentId: string;
  studentName: string;
  status: 'pending' | 'featured';
  teacherComment?: string;
  isPublished: boolean;
  createdAt?: unknown;
}

export interface StudentEvaluation {
  id: string;
  studentId: string;
  studentName: string;
  stage: AcademicStage;
  subject: string;
  academicScore: number;
  behaviorRating: 'excellent' | 'very_good' | 'good' | 'needs_support';
  attendanceRate: number;
  teacherId: string;
  teacherName: string;
  notes: string;
  periodLabel: string;
  createdAt?: unknown;
}

export interface FinanceRecord {
  id: string;
  recordType: 'tuition_payment' | 'expense';
  title: string;
  amount: number;
  currency: 'SDG' | 'SAR' | 'USD';
  stage: StageFilter;
  gradeLevel?: string;
  academicYear?: string;
  studentId?: string;
  studentCode?: string;
  studentName?: string;
  planId?: string;
  installmentNumber?: number;
  totalInstallments?: number;
  dueDate?: string;
  category: keyof typeof FINANCE_CATEGORY_LABELS;
  paymentMethod: 'bank_transfer' | 'cash' | 'card';
  status: 'paid' | 'pending' | 'recorded';
  receiptNumber: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentFeePlan {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  tuitionFee: number;
  transportFee: number;
  discountAmount: number;
  totalFee: number;
  currency: 'SDG' | 'SAR' | 'USD';
  installmentCount: number;
  transportRoute?: string;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const ATTENDANCE_STATUS_LABELS = {
  present: 'حاضر في الموعد',
  late: 'حضور متأخر',
  excused: 'غياب بعذر رسمي',
  absent: 'غائب بدون عذر',
} as const;

export type AttendanceStatus = keyof typeof ATTENDANCE_STATUS_LABELS;

export const EFFECTIVENESS_VERDICT_LABELS = {
  exemplary: 'أداء فاعل ومتميز',
  effective: 'أدى دوره بفاعلية',
  needs_coaching: 'يحتاج إلى توجيه وتطوير',
  under_review: 'قيد المتابعة الميدانية',
} as const;

export type EffectivenessVerdict = keyof typeof EFFECTIVENESS_VERDICT_LABELS;

export const AWARD_CATEGORY_LABELS = {
  ideal_student: 'الطالب المثالي',
  ideal_teacher: 'المعلم المثالي',
  ideal_staff: 'الموظف / المشرف المثالي',
} as const;

export type AwardCategory = keyof typeof AWARD_CATEGORY_LABELS;

export interface StaffAttendanceRecord {
  id: string;
  staffUid: string;
  staffName: string;
  staffRole: 'teacher' | 'supervisor' | 'channel_manager' | 'finance' | 'staff' | 'admin';
  department: string;
  date: string;
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  notes?: string;
  recordedBy: string;
  recorderName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherPerformanceReview {
  id: string;
  teacherUid: string;
  teacherName: string;
  subject: string;
  stage: AcademicStage;
  periodLabel: string;
  lessonPrepScore: number;
  curriculumDeliveryScore: number;
  studentInteractionScore: number;
  gradingResponsivenessScore: number;
  digitalToolsScore: number;
  totalEffectivenessScore: number;
  effectivenessVerdict: EffectivenessVerdict;
  evidenceSummary: string;
  supervisorRecommendations: string;
  supervisorUid: string;
  supervisorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HonorAward {
  id: string;
  awardCategory: AwardCategory;
  recipientUid: string;
  recipientName: string;
  stage: StageFilter;
  periodLabel: string;
  meritScore: number;
  honorTitle: string;
  reasonSummary: string;
  proposedReward: string;
  status: 'nominated' | 'awarded';
  isPublished: boolean;
  nominatedBy: string;
  nominatedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentAccountRecord {
  id: string;
  studentCode: string;
  displayName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  passwordHash: string;
  enrolledCourseIds?: string[];
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentPortalSession {
  uid: string;
  studentCode: string;
  displayName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  enrolledCourseIds?: string[];
  isCloudAuth: boolean;
}

export type InstitutionAccent = 'sky' | 'emerald' | 'indigo' | 'amber' | 'red';
export type InstitutionAgreementStatus = 'active' | 'trial' | 'pending';

export const INSTITUTION_AGREEMENT_LABELS: Record<InstitutionAgreementStatus, string> = {
  active: 'اتفاقية مفعّلة',
  trial: 'عرض تسويقي وتجربة',
  pending: 'قيد استكمال التعاقد',
};

export interface PartnerInstitution {
  id: string;
  partnerCode: string;
  name: string;
  subtitle?: string;
  logoUrl?: string;
  city?: string;
  stagesCovered?: string;
  agreementStatus: InstitutionAgreementStatus;
  accentColor: InstitutionAccent;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
