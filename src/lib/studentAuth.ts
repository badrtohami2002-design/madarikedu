import {
  AcademicStage,
  AssignmentSubmission,
  Course,
  ExamSubmission,
  PartnerInstitution,
  StudentAccountRecord,
  StudentActivity,
  StudentPortalSession,
} from '../types/platform';

const STUDENT_ACCOUNTS_STORAGE_KEY = 'afaq_student_accounts_v1';
const STUDENT_SESSION_STORAGE_KEY = 'afaq_student_session_v1';
const LOCAL_ACTIVITIES_STORAGE_KEY = 'afaq_student_local_activities_v1';
const LOCAL_ASSIGNMENT_SUBS_KEY = 'afaq_student_local_asg_subs_v1';
const LOCAL_EXAM_SUBS_KEY = 'afaq_student_local_exam_subs_v1';

export async function hashStudentPassword(studentCode: string, password: string): Promise<string> {
  const normalized = `${studentCode.trim().toUpperCase()}::${password}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder();
    const digest = await window.crypto.subtle.digest('SHA-256', encoder.encode(normalized));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash if SubtleCrypto unavailable in non-HTTPS test context
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fallback_${(h >>> 0).toString(16).padStart(32, '0')}`;
}

export interface DemoStudentPreset {
  studentCode: string;
  defaultPassword: string;
  displayName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  enrolledCourseIds?: string[];
}

export const DEMO_STUDENT_PRESETS: DemoStudentPreset[] = [
  {
    studentCode: 'AFQ-2026-101',
    defaultPassword: '123456',
    displayName: 'محمد عبد الرحمن الفكي',
    stage: 'high',
    gradeLevel: 'الصف الثالث الثانوي',
    academicYear: '2026 - 2027',
  },
  {
    studentCode: 'AFQ-2026-102',
    defaultPassword: '123456',
    displayName: 'آمنة الطيب البشير',
    stage: 'middle',
    gradeLevel: 'الصف الثاني المتوسط',
    academicYear: '2026 - 2027',
  },
  {
    studentCode: 'AFQ-2026-103',
    defaultPassword: '123456',
    displayName: 'عمر الصادق المهدي',
    stage: 'primary',
    gradeLevel: 'الصف الخامس الابتدائي',
    academicYear: '2026 - 2027',
  },
  {
    studentCode: 'AFQ-2026-104',
    defaultPassword: '123456',
    displayName: 'ريم بابكر عثمان',
    stage: 'university',
    gradeLevel: 'السنة الثانية الجامعية',
    academicYear: '2026 - 2027',
  },
];

export function studentSyntheticEmail(studentCode: string): string {
  const clean = studentCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return `${clean}@students.afaq.edu`;
}

export function loadCachedStudentAccounts(): StudentAccountRecord[] {
  try {
    const raw = localStorage.getItem(STUDENT_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedStudentAccounts(accounts: StudentAccountRecord[]): void {
  try {
    localStorage.setItem(STUDENT_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertCachedStudentAccount(account: StudentAccountRecord): void {
  const existing = loadCachedStudentAccounts();
  const next = [
    account,
    ...existing.filter((a) => a.studentCode.toUpperCase() !== account.studentCode.toUpperCase()),
  ];
  saveCachedStudentAccounts(next);
}

export function loadStudentSession(): StudentPortalSession | null {
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudentPortalSession;
  } catch {
    return null;
  }
}

export function saveStudentSession(session: StudentPortalSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(STUDENT_SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(STUDENT_SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function matchesStudentGrade(
  itemGrade: string | undefined,
  activeGrade: string | null | undefined,
): boolean {
  if (!activeGrade || activeGrade === 'all') return true;
  if (!itemGrade || itemGrade === 'كل الصفوف') return true;
  return itemGrade === activeGrade;
}

export function resolveStudentCourses(
  courses: Course[],
  stage: AcademicStage,
  gradeLevel: string,
  academicYear: string,
  enrolledCourseIds?: string[],
): Course[] {
  const yearMatches = courses.filter(
    (c) =>
      c.isActive &&
      c.stage === stage &&
      c.gradeLevel === gradeLevel &&
      (!c.academicYear || c.academicYear === academicYear),
  );
  if (enrolledCourseIds && enrolledCourseIds.length > 0) {
    const idSet = new Set(enrolledCourseIds);
    const explicit = courses.filter((c) => c.isActive && idSet.has(c.id));
    if (explicit.length > 0) return explicit;
  }
  return yearMatches;
}

export function loadLocalStudentActivities(): StudentActivity[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVITIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalStudentActivity(act: StudentActivity): StudentActivity[] {
  const next = [act, ...loadLocalStudentActivities()];
  try {
    localStorage.setItem(LOCAL_ACTIVITIES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadLocalAssignmentSubmissions(): AssignmentSubmission[] {
  try {
    const raw = localStorage.getItem(LOCAL_ASSIGNMENT_SUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalAssignmentSubmission(sub: AssignmentSubmission): AssignmentSubmission[] {
  const next = [sub, ...loadLocalAssignmentSubmissions()];
  try {
    localStorage.setItem(LOCAL_ASSIGNMENT_SUBS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadLocalExamSubmissions(): ExamSubmission[] {
  try {
    const raw = localStorage.getItem(LOCAL_EXAM_SUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalExamSubmission(sub: ExamSubmission): ExamSubmission[] {
  const next = [sub, ...loadLocalExamSubmissions()];
  try {
    localStorage.setItem(LOCAL_EXAM_SUBS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

const ACTIVE_INSTITUTION_KEY = 'afaq_active_institution_code_v1';
const LOCAL_INSTITUTIONS_KEY = 'afaq_local_partner_institutions_v1';

export function loadActiveInstitutionCode(): string | null {
  try {
    return localStorage.getItem(ACTIVE_INSTITUTION_KEY);
  } catch {
    return null;
  }
}

export function saveActiveInstitutionCode(code: string | null): void {
  try {
    if (!code) {
      localStorage.removeItem(ACTIVE_INSTITUTION_KEY);
    } else {
      localStorage.setItem(ACTIVE_INSTITUTION_KEY, code);
    }
  } catch {
    // Ignore
  }
}

export function loadLocalInstitutions(): PartnerInstitution[] {
  try {
    const raw = localStorage.getItem(LOCAL_INSTITUTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertLocalInstitution(inst: PartnerInstitution): PartnerInstitution[] {
  const existing = loadLocalInstitutions();
  const next = [
    inst,
    ...existing.filter((item) => item.partnerCode.toUpperCase() !== inst.partnerCode.toUpperCase()),
  ];
  try {
    localStorage.setItem(LOCAL_INSTITUTIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function resizeLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الشعار'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('ملف الشعار فارغ'));
        return;
      }
      if (file.type === 'image/svg+xml' && result.length <= 65000) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('تنسيق الصورة غير مدعوم'));
      img.onload = () => {
        const maxW = 280;
        const maxH = 120;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const pngData = canvas.toDataURL('image/png');
        if (pngData.length <= 70000) {
          resolve(pngData);
        } else {
          resolve(canvas.toDataURL('image/webp', 0.85));
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
