import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  clampText,
  db,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  DEMO_STUDENT_PRESETS,
  hashStudentPassword,
  loadCachedStudentAccounts,
  loadStudentSession,
  saveStudentSession,
  studentSyntheticEmail,
  upsertCachedStudentAccount,
} from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  StageFilter,
  StudentAccountRecord,
  StudentPortalSession,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
} from '../types/platform';

export interface CreateStudentAccountInput {
  studentCode: string;
  displayName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  password: string;
  enrolledCourseIds?: string[];
}

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  studentSession: StudentPortalSession | null;
  activeViewRole: UserRole;
  setActiveViewRole: (role: UserRole) => void;
  isAdmin: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithStudentCode: (
    studentCode: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  createStudentAccount: (
    input: CreateStudentAccountInput,
  ) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updateOwnProfile: (
    displayName: string,
    stage: StageFilter,
    gradeLevel?: string,
    academicYear?: string,
    enrolledCourseIds?: string[],
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function generateStudentCode(uid: string): string {
  const suffix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || '1001';
  return `AFQ-${suffix}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [studentSession, setStudentSession] = useState<StudentPortalSession | null>(() =>
    loadStudentSession(),
  );
  const [activeViewRole, setActiveViewRole] = useState<UserRole>('student');
  const [isAdmin, setIsAdmin] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);

      if (!firebaseUser) {
        setProfile(null);
        setIsAdmin(false);
        setActiveViewRole('student');
        setAuthReady(true);
        return;
      }

      const userRef = doc(db, 'users', firebaseUser.uid);
      const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');
      const adminDocRef = doc(db, 'admins', firebaseUser.uid);

      try {
        const [userSnap, adminSnap] = await Promise.all([
          getDoc(userRef),
          getDoc(adminDocRef).catch(() => null),
        ]);

        const emailMatchesAdmin =
          firebaseUser.email === ADMIN_EMAIL && firebaseUser.emailVerified;
        const adminStatus = Boolean(emailMatchesAdmin || adminSnap?.exists());
        setIsAdmin(adminStatus);

        if (userSnap.exists()) {
          const data = userSnap.data() as UserProfile;
          setProfile(data);
          setActiveViewRole(data.role);
        } else {
          const cachedSession = loadStudentSession();
          const initialRole: UserRole = adminStatus ? 'admin' : 'student';
          const newProfile: UserProfile = {
            uid: firebaseUser.uid,
            displayName: (
              cachedSession?.displayName ||
              firebaseUser.displayName ||
              'مستخدم مدارك'
            ).slice(0, 80),
            role: initialRole,
            stage: cachedSession?.stage || (adminStatus ? 'all' : 'high'),
            ...(cachedSession?.gradeLevel ? { gradeLevel: cachedSession.gradeLevel } : {}),
            academicYear: cachedSession?.academicYear || ACADEMIC_YEARS[0],
            studentCode: cachedSession?.studentCode || generateStudentCode(firebaseUser.uid),
          };
          await setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(privateRef, {
            uid: firebaseUser.uid,
            email: (firebaseUser.email || 'user@afaq.edu').slice(0, 160),
            phone: '',
            updatedAt: serverTimestamp(),
          });
          setProfile(newProfile);
          setActiveViewRole(initialRole);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      saveStudentSession(null);
      setStudentSession(null);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithStudentCode = async (
    studentCode: string,
    password: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    const cleanCode = studentCode.trim().toUpperCase();
    const cleanPass = password.trim();

    if (!cleanCode || !VALIDATION_LIMITS.CODE_PATTERN.test(cleanCode)) {
      return {
        ok: false,
        error: 'أدخل كود الطالب بصيغة صحيحة (حروف إنجليزية وأرقام وشرطة مثل AFQ-2026-101).',
      };
    }
    if (cleanPass.length < 4) {
      return {
        ok: false,
        error: 'كلمة المرور يجب ألا تقل عن 4 أحرف أو أرقام.',
      };
    }

    setSigningIn(true);
    setAuthError(null);
    try {
      const inputHash = await hashStudentPassword(cleanCode, cleanPass);
      const cachedAccounts = loadCachedStudentAccounts();
      const matchedAccount = cachedAccounts.find(
        (acc) => acc.studentCode.toUpperCase() === cleanCode,
      );

      if (matchedAccount) {
        if (!matchedAccount.isActive) {
          return { ok: false, error: 'هذا الحساب غير نشط حالياً. راجع إدارة المدرسة.' };
        }
        if (matchedAccount.passwordHash !== inputHash) {
          return { ok: false, error: 'كلمة المرور غير صحيحة لهذا الكود.' };
        }
      }

      const matchedDemo = !matchedAccount
        ? DEMO_STUDENT_PRESETS.find((preset) => preset.studentCode.toUpperCase() === cleanCode)
        : undefined;

      if (matchedDemo && cleanPass !== matchedDemo.defaultPassword) {
        return {
          ok: false,
          error: 'كلمة المرور غير صحيحة. كلمة المرور الافتراضية للحسابات التجريبية هي 123456.',
        };
      }

      // Attempt Firebase Email/Password sign-in when enabled in Firebase Console
      let isCloudAuth = false;
      try {
        await signInWithEmailAndPassword(auth, studentSyntheticEmail(cleanCode), cleanPass);
        isCloudAuth = true;
      } catch {
        // Fallback smoothly to Student Portal Session when Email/Password provider is not yet enabled
        // or the student credential exists in the local/synced registry.
        if (!matchedAccount && !matchedDemo) {
          return {
            ok: false,
            error:
              'كود الطالب أو كلمة المرور غير مسجلين. تأكد من البيانات أو اطلب من المعلم إنشاء كودك.',
          };
        }
      }

      const resolvedName =
        matchedAccount?.displayName || matchedDemo?.displayName || `طالب (${cleanCode})`;
      const resolvedStage: AcademicStage =
        matchedAccount?.stage || matchedDemo?.stage || 'high';
      const resolvedGrade =
        matchedAccount?.gradeLevel || matchedDemo?.gradeLevel || 'الصف الثالث الثانوي';
      const resolvedYear =
        matchedAccount?.academicYear || matchedDemo?.academicYear || ACADEMIC_YEARS[0];

      const resolvedCourses =
        matchedAccount?.enrolledCourseIds || matchedDemo?.enrolledCourseIds;

      const session: StudentPortalSession = {
        uid: isCloudAuth && auth.currentUser
          ? auth.currentUser.uid
          : `stu_${cleanCode.toLowerCase()}`,
        studentCode: cleanCode,
        displayName: resolvedName,
        stage: resolvedStage,
        gradeLevel: resolvedGrade,
        academicYear: resolvedYear,
        ...(resolvedCourses ? { enrolledCourseIds: resolvedCourses } : {}),
        isCloudAuth,
      };

      saveStudentSession(session);
      setStudentSession(session);
      setActiveViewRole('student');
      return { ok: true };
    } finally {
      setSigningIn(false);
    }
  };

  const createStudentAccount = async (
    input: CreateStudentAccountInput,
  ): Promise<{ ok: boolean; error?: string }> => {
    const canManageStudents =
      isAdmin || profile?.role === 'teacher' || profile?.role === 'supervisor';
    if (!user || !profile || !canManageStudents) {
      return { ok: false, error: 'هذه الصلاحية متاحة للمعلمين والمشرفين وإدارة النظام فقط.' };
    }
    const cleanCode = input.studentCode.trim().toUpperCase();
    const cleanName = clampText(input.displayName, VALIDATION_LIMITS.NAME_MAX);
    const cleanPass = input.password.trim();

    if (!cleanCode || !VALIDATION_LIMITS.CODE_PATTERN.test(cleanCode)) {
      return { ok: false, error: 'كود الطالب يجب أن يحتوي على حروف إنجليزية وأرقام فقط.' };
    }
    if (cleanName.length < 2) {
      return { ok: false, error: 'أدخل اسم الطالب كاملاً.' };
    }
    if (cleanPass.length < 4) {
      return { ok: false, error: 'كلمة المرور يجب أن تكون 4 خانات على الأقل.' };
    }

    try {
      const passwordHash = await hashStudentPassword(cleanCode, cleanPass);
      const cleanCourses = Array.isArray(input.enrolledCourseIds)
        ? input.enrolledCourseIds.slice(0, 30)
        : undefined;
      const recordData = {
        studentCode: cleanCode,
        displayName: cleanName,
        stage: input.stage,
        gradeLevel: clampText(input.gradeLevel, 60),
        academicYear: clampText(input.academicYear || ACADEMIC_YEARS[0], 32),
        passwordHash,
        ...(cleanCourses && cleanCourses.length > 0 ? { enrolledCourseIds: cleanCourses } : {}),
        isActive: true,
        createdBy: user.uid,
      };

      await setDoc(doc(db, 'student_accounts', cleanCode), {
        ...recordData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const cachedRecord: StudentAccountRecord = {
        id: cleanCode,
        ...recordData,
      };
      upsertCachedStudentAccount(cachedRecord);
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `student_accounts/${cleanCode}`);
      return { ok: false, error: 'تعذر حفظ حساب الطالب في قاعدة البيانات.' };
    }
  };

  const signOut = async () => {
    saveStudentSession(null);
    setStudentSession(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
  };

  const updateOwnProfile = async (
    displayName: string,
    stage: StageFilter,
    gradeLevel?: string,
    academicYear?: string,
    enrolledCourseIds?: string[],
  ) => {
    if (!user || !profile) return;
    const cleanName = displayName.trim().slice(0, 80);
    if (cleanName.length < 2) return;
    const userRef = doc(db, 'users', user.uid);
    try {
      await updateDoc(userRef, {
        displayName: cleanName,
        stage,
        ...(gradeLevel ? { gradeLevel: clampText(gradeLevel, 60) } : {}),
        ...(academicYear ? { academicYear: clampText(academicYear, 32) } : {}),
        ...(enrolledCourseIds ? { enrolledCourseIds: enrolledCourseIds.slice(0, 30) } : {}),
        updatedAt: serverTimestamp(),
      });
      setProfile({
        ...profile,
        displayName: cleanName,
        stage,
        ...(gradeLevel ? { gradeLevel } : {}),
        ...(academicYear ? { academicYear } : {}),
        ...(enrolledCourseIds ? { enrolledCourseIds: enrolledCourseIds.slice(0, 30) } : {}),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        studentSession,
        activeViewRole,
        setActiveViewRole,
        isAdmin,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithStudentCode,
        createStudentAccount,
        signOut,
        updateOwnProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
