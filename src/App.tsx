import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { Globe, LogIn, LogOut, Mail, Menu, Phone, X } from 'lucide-react';
import { ActivitiesAndParentsPortal } from './components/ActivitiesAndParentsPortal';
import { BroadcastPortal } from './components/BroadcastPortal';
import { CurriculumStructurePortal } from './components/CurriculumStructurePortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamsAssignmentsPortal } from './components/ExamsAssignmentsPortal';
import { FinancePortal } from './components/FinancePortal';
import { LearningLibraryPortal } from './components/LearningLibraryPortal';
import { OverviewPortal, WorkspaceSection } from './components/OverviewPortal';
import { PartnerInstitutionsPortal } from './components/PartnerInstitutionsPortal';
import { StaffAndExcellencePortal } from './components/StaffAndExcellencePortal';
import { StudentAcademicSpace } from './components/StudentAcademicSpace';
import { LoginModalTab, StudentPortalModal } from './components/StudentPortalModal';
import { TeacherWorkspace } from './components/TeacherWorkspace';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useLanguage } from './context/LanguageContext';
import { OperationType, db, handleFirestoreError } from './lib/firebase';
import {
  PREVIEW_ACTIVITIES,
  PREVIEW_ASSIGNMENTS,
  PREVIEW_BROADCASTS,
  PREVIEW_COURSES,
  PREVIEW_EVALUATIONS,
  PREVIEW_EXAMS,
  PREVIEW_FEE_PLANS,
  PREVIEW_FINANCE,
  PREVIEW_HONOR_AWARDS,
  PREVIEW_LECTURES,
  PREVIEW_LIBRARY,
  PREVIEW_PARTNER_INSTITUTIONS,
  PREVIEW_STAFF_ATTENDANCE,
  PREVIEW_TEACHER_INSPECTIONS,
} from './lib/seedCurriculum';
import {
  loadActiveInstitutionCode,
  loadLocalAssignmentSubmissions,
  loadLocalExamSubmissions,
  loadLocalInstitutions,
  loadLocalStudentActivities,
  saveActiveInstitutionCode,
  saveCachedStudentAccounts,
} from './lib/studentAuth';
import {
  Assignment,
  AssignmentSubmission,
  BroadcastChannel,
  ChannelSettings,
  Course,
  ExamSubmission,
  FinanceRecord,
  HonorAward,
  Lecture,
  LibraryItem,
  OnlineExam,
  ParentLink,
  PartnerInstitution,
  ROLE_LABELS,
  STAGE_LABELS,
  StaffAttendanceRecord,
  StageFilter,
  StudentAccountRecord,
  StudentActivity,
  StudentEvaluation,
  StudentFeePlan,
  TeacherPerformanceReview,
  UserProfile,
} from './types/platform';

function mergeById<T extends { id: string }>(remote: T[], fallback: T[]): T[] {
  if (remote.length === 0) return fallback;
  const seen = new Set(remote.map((item) => item.id));
  return [...remote, ...fallback.filter((item) => !seen.has(item.id))];
}

function PlatformShell() {
  const {
    authReady,
    user,
    profile,
    studentSession,
    isAdmin,
    signingIn,
    authError,
    signOut,
  } = useAuth();
  const { dir, isEn, tr, toggleLang, stageLabel, roleLabel, gradeLabel } = useLanguage();

  const [section, setSection] = useState<WorkspaceSection>('overview');
  const [portalSubView, setPortalSubView] = useState<
    | 'activities_parents'
    | 'teacher'
    | 'curriculum'
    | 'finance'
    | 'staff_excellence'
    | 'partner_institutions'
  >('activities_parents');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginInitialTab, setLoginInitialTab] = useState<LoginModalTab>('student_code');
  const [localDataTick, setLocalDataTick] = useState(0);

  const [partnerInstitutions, setPartnerInstitutions] = useState<PartnerInstitution[]>(
    PREVIEW_PARTNER_INSTITUTIONS,
  );
  const [activeInstitutionCode, setActiveInstitutionCode] = useState<string | null>(() =>
    loadActiveInstitutionCode(),
  );
  const [courses, setCourses] = useState<Course[]>(PREVIEW_COURSES);
  const [lectures, setLectures] = useState<Lecture[]>(PREVIEW_LECTURES);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(PREVIEW_LIBRARY);
  const [broadcasts, setBroadcasts] = useState<BroadcastChannel[]>(PREVIEW_BROADCASTS);
  const [assignments, setAssignments] = useState<Assignment[]>(PREVIEW_ASSIGNMENTS);
  const [exams, setExams] = useState<OnlineExam[]>(PREVIEW_EXAMS);
  const [activities, setActivities] = useState<StudentActivity[]>(PREVIEW_ACTIVITIES);
  const [evaluations, setEvaluations] = useState<StudentEvaluation[]>(PREVIEW_EVALUATIONS);
  const [examSubmissions, setExamSubmissions] = useState<ExamSubmission[]>([]);
  const [assignmentSubmissions, setAssignmentSubmissions] = useState<AssignmentSubmission[]>([]);
  const [financeRecords, setFinanceRecords] = useState<FinanceRecord[]>(PREVIEW_FINANCE);
  const [studentFeePlans, setStudentFeePlans] = useState<StudentFeePlan[]>(PREVIEW_FEE_PLANS);
  const [staffAttendance, setStaffAttendance] = useState<StaffAttendanceRecord[]>(
    PREVIEW_STAFF_ATTENDANCE,
  );
  const [teacherInspections, setTeacherInspections] = useState<TeacherPerformanceReview[]>(
    PREVIEW_TEACHER_INSPECTIONS,
  );
  const [honorAwards, setHonorAwards] = useState<HonorAward[]>(PREVIEW_HONOR_AWARDS);
  const [parentLinks, setParentLinks] = useState<ParentLink[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [studentAccounts, setStudentAccounts] = useState<StudentAccountRecord[]>([]);
  const [channelSettings, setChannelSettings] = useState<ChannelSettings | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const bumpLocalData = useCallback(() => {
    setLocalDataTick((prev) => prev + 1);
  }, []);

  const openLoginModal = useCallback((tab: LoginModalTab = 'student_code') => {
    setLoginInitialTab(tab);
    setLoginModalOpen(true);
  }, []);

  const handleSelectInstitution = useCallback((partnerCode: string | null) => {
    setActiveInstitutionCode(partnerCode);
    saveActiveInstitutionCode(partnerCode);
  }, []);

  useEffect(() => {
    if (studentSession) {
      setStageFilter(studentSession.stage);
      setGradeFilter(studentSession.gradeLevel);
    }
  }, [studentSession]);

  const fetchAllData = useCallback(async () => {
    if (!authReady || !user) return;
    setLoadingData(true);
    try {
      const role = profile?.role || 'student';
      const canTeach = isAdmin || role === 'teacher';
      const canSupervise = isAdmin || role === 'supervisor';
      const canInspectAcademic = canTeach || canSupervise;
      const canFinance = isAdmin || role === 'finance';

      const coursesQuery = canInspectAcademic
        ? query(collection(db, 'courses'), limit(80))
        : query(collection(db, 'courses'), where('isActive', '==', true), limit(80));
      const partnerQuery = isAdmin
        ? query(collection(db, 'partner_institutions'), limit(40))
        : query(collection(db, 'partner_institutions'), where('isActive', '==', true), limit(40));

      const [
        lecSnap,
        libSnap,
        brdSnap,
        asgSnap,
        exSnap,
        actSnap,
        linkSnap,
        chSetSnap,
        crsSnap,
        partnerSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'lectures'), where('isPublished', '==', true), limit(40))),
        getDocs(
          query(collection(db, 'library_items'), where('isPublished', '==', true), limit(40)),
        ),
        getDocs(query(collection(db, 'broadcasts'), where('isPublished', '==', true), limit(30))),
        getDocs(query(collection(db, 'assignments'), where('isPublished', '==', true), limit(40))),
        getDocs(query(collection(db, 'exams'), where('isPublished', '==', true), limit(30))),
        getDocs(
          query(collection(db, 'student_activities'), where('isPublished', '==', true), limit(40)),
        ),
        getDocs(query(collection(db, 'parent_links'), where('parentId', '==', user.uid), limit(20))),
        getDoc(doc(db, 'channel_settings', 'main')).catch(() => null),
        getDocs(coursesQuery),
        getDocs(partnerQuery).catch(() => null),
      ]);

      if (partnerSnap) {
        setPartnerInstitutions(
          mergeById(
            partnerSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PartnerInstitution, 'id'>),
            })),
            PREVIEW_PARTNER_INSTITUTIONS,
          ),
        );
      }

      setCourses(
        mergeById(
          crsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Course, 'id'>) })),
          PREVIEW_COURSES,
        ),
      );

      if (chSetSnap && chSetSnap.exists()) {
        setChannelSettings({
          id: chSetSnap.id,
          ...(chSetSnap.data() as Omit<ChannelSettings, 'id'>),
        });
      } else {
        setChannelSettings(null);
      }

      setLectures(
        mergeById(
          lecSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Lecture, 'id'>) })),
          PREVIEW_LECTURES,
        ),
      );
      setLibraryItems(
        mergeById(
          libSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LibraryItem, 'id'>) })),
          PREVIEW_LIBRARY,
        ),
      );
      setBroadcasts(
        mergeById(
          brdSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BroadcastChannel, 'id'>) })),
          PREVIEW_BROADCASTS,
        ),
      );
      setAssignments(
        mergeById(
          asgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assignment, 'id'>) })),
          PREVIEW_ASSIGNMENTS,
        ),
      );
      setExams(
        mergeById(
          exSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OnlineExam, 'id'>) })),
          PREVIEW_EXAMS,
        ),
      );
      setActivities(
        mergeById(
          actSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentActivity, 'id'>) })),
          PREVIEW_ACTIVITIES,
        ),
      );
      setParentLinks(
        linkSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ParentLink, 'id'>) })),
      );

      // Scoped queries for submissions & evaluations
      const exSubQuery = canInspectAcademic
        ? query(collection(db, 'exam_submissions'), limit(50))
        : query(collection(db, 'exam_submissions'), where('studentId', '==', user.uid), limit(30));
      const asgSubQuery = canInspectAcademic
        ? query(collection(db, 'assignment_submissions'), limit(50))
        : query(
            collection(db, 'assignment_submissions'),
            where('studentId', '==', user.uid),
            limit(30),
          );
      const evalQuery = canInspectAcademic
        ? query(collection(db, 'student_evaluations'), limit(50))
        : query(
            collection(db, 'student_evaluations'),
            where('studentId', '==', user.uid),
            limit(30),
          );

      const [exSubSnap, asgSubSnap, evalSnap] = await Promise.all([
        getDocs(exSubQuery),
        getDocs(asgSubQuery),
        getDocs(evalQuery),
      ]);

      setExamSubmissions(
        exSubSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSubmission, 'id'>) })),
      );
      setAssignmentSubmissions(
        asgSubSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AssignmentSubmission, 'id'>),
        })),
      );
      const remoteEvals = evalSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudentEvaluation, 'id'>),
      }));
      setEvaluations(remoteEvals.length > 0 ? remoteEvals : PREVIEW_EVALUATIONS);

      // Scoped finance & student fee plan queries
      const finQuery = canFinance
        ? query(collection(db, 'finance_records'), limit(80))
        : query(
            collection(db, 'finance_records'),
            where('recordType', '==', 'tuition_payment'),
            where('studentId', '==', user.uid),
            limit(30),
          );
      const feePlanQuery = canFinance
        ? query(collection(db, 'student_fee_plans'), limit(60))
        : query(
            collection(db, 'student_fee_plans'),
            where('studentId', '==', user.uid),
            limit(20),
          );
      const [finSnap, feePlanSnap] = await Promise.all([
        getDocs(finQuery),
        getDocs(feePlanQuery),
      ]);
      const remoteFin = finSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FinanceRecord, 'id'>),
      }));
      const remoteFeePlans = feePlanSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StudentFeePlan, 'id'>),
      }));
      setFinanceRecords(
        remoteFin.length > 0 ? remoteFin : canFinance || studentSession ? PREVIEW_FINANCE : [],
      );
      setStudentFeePlans(
        remoteFeePlans.length > 0
          ? remoteFeePlans
          : canFinance || studentSession
            ? PREVIEW_FEE_PLANS
            : [],
      );

      if (isAdmin || canInspectAcademic || canFinance) {
        const usersSnap = await getDocs(query(collection(db, 'users'), limit(60)));
        setUsersList(usersSnap.docs.map((d) => d.data() as UserProfile));
      }

      if (canInspectAcademic || canFinance) {
        const stuAccSnap = await getDocs(query(collection(db, 'student_accounts'), limit(60)));
        const fetchedAccs = stuAccSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StudentAccountRecord, 'id'>),
        }));
        setStudentAccounts(fetchedAccs);
        if (fetchedAccs.length > 0) {
          saveCachedStudentAccounts(fetchedAccs);
        }
      } else {
        setStudentAccounts([]);
      }

      // Scoped queries for staff attendance, teacher inspections, and honor awards
      const attQuery = canSupervise
        ? query(collection(db, 'staff_attendance'), limit(60))
        : query(collection(db, 'staff_attendance'), where('staffUid', '==', user.uid), limit(30));
      const inspQuery = canSupervise
        ? query(collection(db, 'teacher_inspections'), limit(40))
        : query(
            collection(db, 'teacher_inspections'),
            where('teacherUid', '==', user.uid),
            limit(20),
          );
      const honorQuery = canSupervise
        ? query(collection(db, 'honor_awards'), limit(40))
        : query(collection(db, 'honor_awards'), where('isPublished', '==', true), limit(30));

      const [attSnap, inspSnap, honorSnap] = await Promise.all([
        getDocs(attQuery),
        getDocs(inspQuery),
        getDocs(honorQuery),
      ]);

      const remoteAtt = attSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StaffAttendanceRecord, 'id'>),
      }));
      const remoteInsp = inspSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TeacherPerformanceReview, 'id'>),
      }));
      const remoteHonors = honorSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<HonorAward, 'id'>),
      }));

      setStaffAttendance(mergeById(remoteAtt, PREVIEW_STAFF_ATTENDANCE));
      setTeacherInspections(mergeById(remoteInsp, PREVIEW_TEACHER_INSPECTIONS));
      setHonorAwards(mergeById(remoteHonors, PREVIEW_HONOR_AWARDS));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'platform_collections');
    } finally {
      setLoadingData(false);
    }
  }, [authReady, user, profile?.role, isAdmin, studentSession]);

  useEffect(() => {
    if (authReady && user && profile) {
      fetchAllData();
    } else if (authReady && !user) {
      setCourses(PREVIEW_COURSES);
      setLectures(PREVIEW_LECTURES);
      setLibraryItems(PREVIEW_LIBRARY);
      setBroadcasts(PREVIEW_BROADCASTS);
      setAssignments(PREVIEW_ASSIGNMENTS);
      setExams(PREVIEW_EXAMS);
      setActivities(PREVIEW_ACTIVITIES);
      setEvaluations(PREVIEW_EVALUATIONS);
      setFinanceRecords(PREVIEW_FINANCE);
      setStudentFeePlans(PREVIEW_FEE_PLANS);
      setStaffAttendance(PREVIEW_STAFF_ATTENDANCE);
      setTeacherInspections(PREVIEW_TEACHER_INSPECTIONS);
      setHonorAwards(PREVIEW_HONOR_AWARDS);
      setExamSubmissions([]);
      setAssignmentSubmissions([]);
      setParentLinks([]);
      setUsersList([]);
      setStudentAccounts([]);
      setChannelSettings(null);
      // Fetch public active partner institutions even before user sign-in
      getDocs(query(collection(db, 'partner_institutions'), where('isActive', '==', true), limit(40)))
        .then((snap) => {
          setPartnerInstitutions(
            mergeById(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<PartnerInstitution, 'id'>),
              })),
              PREVIEW_PARTNER_INSTITUTIONS,
            ),
          );
        })
        .catch(() => {
          setPartnerInstitutions(PREVIEW_PARTNER_INSTITUTIONS);
        });
    }
  }, [authReady, user, profile, fetchAllData]);

  const mergedInstitutions = useMemo(
    () => mergeById(loadLocalInstitutions(), partnerInstitutions),
    [partnerInstitutions, localDataTick],
  );
  const activeInstitution = useMemo(
    () =>
      activeInstitutionCode
        ? mergedInstitutions.find(
            (item) => item.partnerCode.toUpperCase() === activeInstitutionCode.toUpperCase(),
          ) || null
        : null,
    [mergedInstitutions, activeInstitutionCode],
  );
  const mergedActivities = useMemo(
    () => mergeById(loadLocalStudentActivities(), activities),
    [activities, localDataTick],
  );
  const mergedExamSubmissions = useMemo(
    () => mergeById(loadLocalExamSubmissions(), examSubmissions),
    [examSubmissions, localDataTick],
  );
  const mergedAssignmentSubmissions = useMemo(
    () => mergeById(loadLocalAssignmentSubmissions(), assignmentSubmissions),
    [assignmentSubmissions, localDataTick],
  );

  const navigateTo = (target: WorkspaceSection) => {
    if (target === 'teacher_finance') {
      setSection('activities_parents');
      setPortalSubView('finance');
    } else if (target === 'staff_excellence') {
      setSection('activities_parents');
      setPortalSubView('staff_excellence');
    } else if (target === 'curriculum') {
      setSection('activities_parents');
      setPortalSubView('curriculum');
    } else if (target === 'partner_institutions') {
      setSection('activities_parents');
      setPortalSubView('partner_institutions');
    } else if (target === 'activities_parents') {
      setSection('activities_parents');
      setPortalSubView('activities_parents');
    } else {
      setSection(target);
    }
    setMobileMenuOpen(false);
  };

  const handleSignOutAll = async () => {
    await signOut();
    setStageFilter('all');
    setGradeFilter('all');
    setSection('overview');
  };

  const hasStudentAccess = Boolean(studentSession || (user && profile?.role === 'student'));
  const isAnySignedIn = Boolean((user && profile) || studentSession);

  const navItems: { id: WorkspaceSection; label: string }[] = hasStudentAccess
    ? [
        { id: 'student_space', label: tr('حقيبتي الدراسية', 'My Backpack') },
        { id: 'learning', label: tr('الأكاديمية', 'Academy') },
        { id: 'broadcast', label: tr('الإذاعة والقناة', 'Radio & Channel') },
        { id: 'exams', label: tr('الامتحانات', 'Exams') },
        { id: 'activities_parents', label: tr('الأنشطة والأهل', 'Activities & Parents') },
      ]
    : [
        { id: 'overview', label: tr('الرئيسية', 'Home') },
        { id: 'learning', label: tr('الأكاديمية', 'Academy') },
        { id: 'broadcast', label: tr('الإذاعة والقناة', 'Radio & Channel') },
        { id: 'exams', label: tr('الامتحانات', 'Exams') },
        { id: 'activities_parents', label: tr('البوابات والإدارة', 'Portals & Admin') },
      ];

  const tuitionOnly = financeRecords.filter((r) => r.recordType === 'tuition_payment');

  const studentSummaryText = studentSession
    ? isEn
      ? `Signed in with code ${studentSession.studentCode} · ${stageLabel(studentSession.stage)} · ${gradeLabel(studentSession.gradeLevel)} (${studentSession.academicYear})`
      : `مسجل بكود ${studentSession.studentCode} · ${stageLabel(studentSession.stage)} · ${studentSession.gradeLevel} (${studentSession.academicYear})`
    : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900" dir={dir}>
      <StudentPortalModal
        open={loginModalOpen}
        initialTab={loginInitialTab}
        institutions={mergedInstitutions}
        activeInstitution={activeInstitution}
        onSelectInstitution={handleSelectInstitution}
        onOpenBrandingEditor={() => navigateTo('partner_institutions')}
        onClose={() => setLoginModalOpen(false)}
        onStudentSuccess={() => setSection('student_space')}
      />

      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 print:hidden">
        <div className="max-w-[1360px] mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
          {/* Zone 1: Brand logo lockup (with dynamic active Partner Institution logo) */}
          <button
            type="button"
            onClick={() => navigateTo('overview')}
            aria-label={tr('منصة مدارك التعليمية - الصفحة الرئيسية', 'Madarik Educational Platform - Home')}
            className="flex items-center gap-3 shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-md"
          >
            <img
              src="/assets/aistudio/logoADSnew_598ef142.png"
              alt="ALBARAJOUB DIGITAL SOLUTIONS"
              className="h-10 w-auto object-contain"
            />
            <span className="h-6 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
            <img
              src="/assets/aistudio/logo_f7081ca7.png"
              alt="Albarajoub Group"
              className="h-7 w-auto object-contain hidden sm:inline-block"
            />
            {activeInstitution && (
              <>
                <span className="h-6 w-px bg-sky-200 hidden lg:inline-block" aria-hidden="true" />
                <div className="hidden lg:flex items-center gap-2">
                  {activeInstitution.logoUrl && (
                    <img
                      src={activeInstitution.logoUrl}
                      alt={activeInstitution.name}
                      className="h-8 max-w-[96px] object-contain rounded border border-slate-200 bg-white px-1.5 py-0.5"
                    />
                  )}
                  <span className="text-xs font-semibold text-sky-900 max-w-[150px] truncate">
                    {activeInstitution.name}
                  </span>
                </div>
              </>
            )}
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-slate-900 border-sky-700 font-semibold'
                      : 'border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Language Switcher + Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={tr('تبديل اللغة إلى الإنجليزية', 'Switch language to Arabic')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-sky-700" />
              <span>{isEn ? 'عربي' : 'EN'}</span>
            </button>

            {studentSession ? (
              <button
                type="button"
                onClick={handleSignOutAll}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {studentSession.displayName} ({gradeLabel(studentSession.gradeLevel)})
                </span>
              </button>
            ) : user && profile ? (
              <button
                type="button"
                onClick={handleSignOutAll}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {profile.displayName} ({roleLabel(profile.role)})
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openLoginModal('institution')}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  {signingIn
                    ? tr('جاري الدخول...', 'Signing in...')
                    : tr('دخول المنصة', 'Sign In')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 text-slate-700 rounded-lg hover:bg-slate-100"
              aria-label={tr('قائمة التنقل', 'Navigation menu')}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-3 flex flex-col gap-2">
            {hasStudentAccess && (
              <button
                type="button"
                onClick={() => navigateTo('overview')}
                className={`py-2 text-sm font-medium ${isEn ? 'text-left' : 'text-right'} ${
                  section === 'overview' ? 'text-sky-700 font-semibold' : 'text-slate-700'
                }`}
              >
                {tr('الرئيسية', 'Home')}
              </button>
            )}
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`py-2 text-sm font-medium ${isEn ? 'text-left' : 'text-right'} ${
                  section === item.id ? 'text-sky-700 font-semibold' : 'text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 lg:py-10 space-y-6">
        {authError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900">
            {authError}
          </div>
        )}

        {loadingData && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-hidden="true">
            <div className="h-24 bg-slate-200/60 rounded-xl" />
            <div className="h-24 bg-slate-200/60 rounded-xl" />
            <div className="h-24 bg-slate-200/60 rounded-xl" />
          </div>
        )}

        {section === 'overview' && (
          <OverviewPortal
            stageFilter={stageFilter}
            setStageFilter={(stage) => {
              setStageFilter(stage);
              setGradeFilter('all');
            }}
            onNavigate={navigateTo}
            counts={{
              lectures: lectures.length,
              library: libraryItems.length,
              exams: exams.length,
              activities: mergedActivities.length,
            }}
            isSignedIn={isAnySignedIn}
            hasStudentSession={hasStudentAccess}
            studentSummary={studentSummaryText}
            activeInstitution={activeInstitution}
            onOpenPartnerLogin={() => openLoginModal('institution')}
            onSignIn={() => openLoginModal('student_code')}
            signingIn={signingIn}
          />
        )}

        {section === 'student_space' && (
          <StudentAcademicSpace
            courses={courses}
            lectures={lectures}
            assignments={assignments}
            assignmentSubmissions={mergedAssignmentSubmissions}
            exams={exams}
            examSubmissions={mergedExamSubmissions}
            activities={mergedActivities}
            feePlans={studentFeePlans}
            tuitionRecords={tuitionOnly}
            onRefresh={fetchAllData}
            onLocalDataChanged={bumpLocalData}
            onOpenExams={() => navigateTo('exams')}
            onOpenLogin={() => openLoginModal('student_code')}
          />
        )}

        {section === 'learning' && (
          <LearningLibraryPortal
            lectures={lectures}
            libraryItems={libraryItems}
            courses={courses}
            stageFilter={stageFilter}
            setStageFilter={setStageFilter}
            gradeFilter={gradeFilter}
            setGradeFilter={setGradeFilter}
            onRefresh={fetchAllData}
            onOpenLogin={() => setLoginModalOpen(true)}
          />
        )}

        {section === 'broadcast' && (
          <BroadcastPortal
            broadcasts={broadcasts}
            channelSettings={channelSettings}
            usersList={usersList}
            stageFilter={stageFilter}
            onRefresh={fetchAllData}
          />
        )}

        {section === 'exams' && (
          <ExamsAssignmentsPortal
            exams={exams}
            examSubmissions={mergedExamSubmissions}
            assignments={assignments}
            assignmentSubmissions={mergedAssignmentSubmissions}
            courses={courses}
            stageFilter={stageFilter}
            gradeFilter={gradeFilter}
            onRefresh={fetchAllData}
            onLocalDataChanged={bumpLocalData}
            onOpenLogin={() => setLoginModalOpen(true)}
          />
        )}

        {section === 'activities_parents' && (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPortalSubView('activities_parents')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'activities_parents'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('بوابة الطالب وولي الأمر والأنشطة', 'Student, Parent & Activities')}
                </button>
                <button
                  type="button"
                  onClick={() => setPortalSubView('teacher')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'teacher'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('ورشة المعلم والتقييم', 'Teacher Workspace')}
                </button>
                <button
                  type="button"
                  onClick={() => setPortalSubView('curriculum')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'curriculum'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('الهيكل والمقررات والأساتذة', 'Curriculum & Teachers')}
                </button>
                <button
                  type="button"
                  onClick={() => setPortalSubView('finance')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'finance'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('الشق المالي والرسوم والصلاحيات', 'Finance & Permissions')}
                </button>
                <button
                  type="button"
                  onClick={() => setPortalSubView('staff_excellence')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'staff_excellence'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('شؤون الكادر والإشراف والتكريم', 'Staff, Supervision & Honors')}
                </button>
                <button
                  type="button"
                  onClick={() => setPortalSubView('partner_institutions')}
                  className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    portalSubView === 'partner_institutions'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tr('المؤسسات الشريكة وتعديل الشعار', 'Partner Institutions & Logos')}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                {tr(
                  'اختر البوابة المناسبة لدورك الأكاديمي أو الإداري',
                  'Select the portal matching your academic or administrative role',
                )}
              </p>
            </div>

            {portalSubView === 'activities_parents' && (
              <ActivitiesAndParentsPortal
                activities={mergedActivities}
                evaluations={evaluations}
                examSubmissions={mergedExamSubmissions}
                assignmentSubmissions={mergedAssignmentSubmissions}
                tuitionPayments={tuitionOnly}
                studentFeePlans={studentFeePlans}
                parentLinks={parentLinks}
                stageFilter={stageFilter}
                gradeFilter={gradeFilter}
                onRefresh={fetchAllData}
                onLocalDataChanged={bumpLocalData}
                onOpenLogin={() => openLoginModal('student_code')}
              />
            )}

            {portalSubView === 'teacher' && (
              <TeacherWorkspace
                courses={courses}
                assignmentSubmissions={assignmentSubmissions}
                examSubmissions={examSubmissions}
                students={usersList}
                studentAccounts={studentAccounts}
                onRefresh={fetchAllData}
                onOpenCurriculum={() => navigateTo('curriculum')}
              />
            )}

            {portalSubView === 'curriculum' && (
              <CurriculumStructurePortal
                courses={courses}
                usersList={usersList}
                studentAccounts={studentAccounts}
                onRefresh={fetchAllData}
              />
            )}

            {portalSubView === 'finance' && (
              <FinancePortal
                financeRecords={financeRecords}
                studentFeePlans={studentFeePlans}
                usersList={usersList}
                studentAccounts={studentAccounts}
                onRefresh={fetchAllData}
              />
            )}

            {portalSubView === 'staff_excellence' && (
              <StaffAndExcellencePortal
                attendanceRecords={staffAttendance}
                teacherInspections={teacherInspections}
                honorAwards={honorAwards}
                lectures={lectures}
                broadcasts={broadcasts}
                assignments={assignments}
                exams={exams}
                assignmentSubmissions={assignmentSubmissions}
                examSubmissions={examSubmissions}
                evaluations={evaluations}
                activities={mergedActivities}
                usersList={usersList}
                onRefresh={fetchAllData}
              />
            )}

            {portalSubView === 'partner_institutions' && (
              <PartnerInstitutionsPortal
                institutions={mergedInstitutions}
                activeInstitution={activeInstitution}
                onSelectInstitution={handleSelectInstitution}
                onRefresh={fetchAllData}
                onLocalDataChanged={bumpLocalData}
                onOpenLoginModal={openLoginModal}
              />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12 print:hidden">
        <div className="max-w-[1360px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <img
              src="/assets/aistudio/logoADSnew_598ef142.png"
              alt="ALBARAJOUB DIGITAL SOLUTIONS"
              className="h-9 w-auto object-contain shrink-0"
            />
            <span className="h-6 w-px bg-slate-200" aria-hidden="true" />
            <img
              src="/assets/aistudio/logo_f7081ca7.png"
              alt="Albarajoub Group"
              className="h-7 w-auto object-contain shrink-0"
            />
            <p className="font-bold text-red-700 text-sm">
              {tr(
                'منصة مدارك التعليمية من شركة البرجوب للحلول الرقمية',
                'Madarik Educational Platform by Albarajoub Digital Solutions',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="mailto:info.ads@albarajoub.com"
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-sky-700 transition-colors"
              dir="ltr"
            >
              <Mail className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>info.ads@albarajoub.com</span>
            </a>
            <span className="h-4 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
            <div className="inline-flex items-center gap-2 font-medium text-slate-700">
              <Phone className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <span>{tr('للتواصل:', 'Contact:')}</span>
              <a
                href="tel:0912945122"
                dir="ltr"
                className="font-mono-nums hover:text-sky-700 transition-colors"
              >
                0912945122
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="tel:2330"
                dir="ltr"
                className="font-mono-nums hover:text-sky-700 transition-colors"
              >
                2330
              </a>
            </div>
            <span className="h-4 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
            <button type="button" onClick={() => navigateTo('learning')} className="hover:text-slate-800">
              {tr('المكتبة والمحاضرات', 'Library & Lectures')}
            </button>
            <button type="button" onClick={() => navigateTo('broadcast')} className="hover:text-slate-800">
              {tr('القناة والإذاعة', 'Channel & Radio')}
            </button>
            <button type="button" onClick={() => navigateTo('exams')} className="hover:text-slate-800">
              {tr('الامتحانات الإلكترونية', 'Online Exams')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlatformShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
