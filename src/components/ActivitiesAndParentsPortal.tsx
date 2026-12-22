import React, { useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Award, Link2, Printer, Sparkles, Upload, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import { PLATFORM_IMAGES } from '../lib/seedCurriculum';
import { matchesStudentGrade, saveLocalStudentActivity } from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  ACTIVITY_CATEGORY_LABELS,
  AcademicStage,
  ActivityCategory,
  AssignmentSubmission,
  ExamSubmission,
  FinanceRecord,
  ParentLink,
  StageFilter,
  StudentActivity,
  StudentEvaluation,
  StudentFeePlan,
  VALIDATION_LIMITS,
} from '../types/platform';

interface ActivitiesAndParentsPortalProps {
  activities: StudentActivity[];
  evaluations: StudentEvaluation[];
  examSubmissions: ExamSubmission[];
  assignmentSubmissions: AssignmentSubmission[];
  tuitionPayments: FinanceRecord[];
  studentFeePlans?: StudentFeePlan[];
  parentLinks: ParentLink[];
  stageFilter: StageFilter;
  gradeFilter?: string;
  onRefresh: () => Promise<void>;
  onLocalDataChanged?: () => void;
  onOpenLogin?: () => void;
}

export function ActivitiesAndParentsPortal({
  activities,
  evaluations,
  examSubmissions,
  assignmentSubmissions,
  tuitionPayments,
  studentFeePlans = [],
  parentLinks,
  stageFilter,
  gradeFilter = 'all',
  onRefresh,
  onLocalDataChanged,
  onOpenLogin,
}: ActivitiesAndParentsPortalProps) {
  const { user, profile, studentSession, isAdmin, signInWithGoogle } = useAuth();
  const { isEn, tr, stageLabel, activityCategoryLabel, behaviorLabel, gradeLabel } = useLanguage();
  const canFeature = isAdmin || profile?.role === 'teacher';
  const hasStudentAccess = Boolean((user && profile) || studentSession);

  const [subTab, setSubTab] = useState<'activities' | 'parents'>('activities');
  const [catFilter, setCatFilter] = useState<ActivityCategory | 'all'>('all');

  // Student Activity Upload Form
  const [actTitle, setActTitle] = useState('');
  const [actCategory, setActCategory] = useState<ActivityCategory>('innovation');
  const [actStage, setActStage] = useState<AcademicStage>(
    studentSession?.stage || 'high',
  );
  const [actDesc, setActDesc] = useState('');
  const [actMediaNote, setActMediaNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Parent Link Form
  const [linkStudentUid, setLinkStudentUid] = useState('');
  const [linkStudentCode, setLinkStudentCode] = useState('');
  const [linkRelation, setLinkRelation] = useState('ولي أمر');
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [childEvaluations, setChildEvaluations] = useState<StudentEvaluation[] | null>(null);
  const [childExams, setChildExams] = useState<ExamSubmission[] | null>(null);
  const [childTuition, setChildTuition] = useState<FinanceRecord[] | null>(null);
  const [childFeePlans, setChildFeePlans] = useState<StudentFeePlan[] | null>(null);

  const visibleActivities = activities.filter((a) => {
    const stageOk = stageFilter === 'all' || a.stage === stageFilter;
    const gradeOk = matchesStudentGrade(a.gradeLevel, gradeFilter);
    const catOk = catFilter === 'all' || a.category === catFilter;
    return stageOk && gradeOk && catOk;
  });

  const handleUploadActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasStudentAccess) {
      if (onOpenLogin) {
        onOpenLogin();
      } else {
        await signInWithGoogle();
      }
      return;
    }
    setUploading(true);
    setFeedbackMsg(null);
    try {
      if (user && profile) {
        await addDoc(collection(db, 'student_activities'), {
          title: clampText(actTitle, VALIDATION_LIMITS.TITLE_MAX),
          category: actCategory,
          stage: actStage,
          ...(profile.gradeLevel ? { gradeLevel: profile.gradeLevel } : {}),
          academicYear: profile.academicYear || ACADEMIC_YEARS[0],
          description: clampText(actDesc, 1500),
          ...(actMediaNote.trim() ? { mediaNote: clampText(actMediaNote, 300) } : {}),
          studentId: user.uid,
          studentName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
          status: 'pending',
          isPublished: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await onRefresh();
      } else if (studentSession) {
        saveLocalStudentActivity({
          id: `local_act_${Date.now()}`,
          title: clampText(actTitle, VALIDATION_LIMITS.TITLE_MAX),
          category: actCategory,
          stage: studentSession.stage,
          gradeLevel: studentSession.gradeLevel,
          academicYear: studentSession.academicYear,
          description: clampText(actDesc, 1500),
          ...(actMediaNote.trim() ? { mediaNote: clampText(actMediaNote, 300) } : {}),
          studentId: studentSession.uid,
          studentName: studentSession.displayName,
          status: 'pending',
          isPublished: true,
        });
        onLocalDataChanged?.();
      }
      setActTitle('');
      setActDesc('');
      setActMediaNote('');
      setFeedbackMsg(
        tr(
          'تم رفع نشاطك وإضافته إلى ساحة الإبداعات الطلابية بنجاح.',
          'Your activity has been uploaded to the student showcase successfully.',
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'student_activities');
    } finally {
      setUploading(false);
    }
  };

  const handleFeatureActivity = async (act: StudentActivity) => {
    if (!canFeature) return;
    try {
      await updateDoc(doc(db, 'student_activities', act.id), {
        status: 'featured',
        teacherComment: tr(
          'نشاط طلابي متميز ومعتمد في لوحة الشرف',
          'Distinguished student initiative approved for the honor board',
        ),
        isPublished: true,
        updatedAt: serverTimestamp(),
      });
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `student_activities/${act.id}`);
    }
  };

  const handleLinkStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      await signInWithGoogle();
      return;
    }
    const studentId = linkStudentUid.trim();
    const studentCode = linkStudentCode.trim();
    if (!studentId || !studentCode) return;

    const linkId = `${user.uid}_${studentId}`;
    try {
      await setDoc(doc(db, 'parent_links', linkId), {
        parentId: user.uid,
        studentId,
        studentName: `${tr('طالب', 'Student')} (${studentCode})`,
        studentCode,
        relation: clampText(linkRelation, 40),
        createdAt: serverTimestamp(),
      });
      setLinkStudentUid('');
      setLinkStudentCode('');
      setFeedbackMsg(
        tr(
          'تم ربط حساب ولي الأمر بسجل الطالب بنجاح.',
          'Parent account linked to student record successfully.',
        ),
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `parent_links/${linkId}`);
    }
  };

  const loadChildRecords = async (studentId: string) => {
    setSelectedChildId(studentId);
    if (!user) return;
    try {
      const [evSnap, exSnap, finSnap, planSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'student_evaluations'),
            where('studentId', '==', studentId),
            limit(25),
          ),
        ),
        getDocs(
          query(
            collection(db, 'exam_submissions'),
            where('studentId', '==', studentId),
            limit(25),
          ),
        ),
        getDocs(
          query(
            collection(db, 'finance_records'),
            where('recordType', '==', 'tuition_payment'),
            where('studentId', '==', studentId),
            limit(25),
          ),
        ),
        getDocs(
          query(
            collection(db, 'student_fee_plans'),
            where('studentId', '==', studentId),
            limit(10),
          ),
        ),
      ]);
      setChildEvaluations(
        evSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentEvaluation, 'id'>) })),
      );
      setChildExams(
        exSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSubmission, 'id'>) })),
      );
      setChildTuition(
        finSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FinanceRecord, 'id'>) })),
      );
      setChildFeePlans(
        planSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentFeePlan, 'id'>) })),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `parent_child_view/${studentId}`);
    }
  };

  const activeEvaluations = childEvaluations ?? evaluations;
  const activeExams = childExams ?? examSubmissions;
  const activeTuition = childTuition ?? tuitionPayments;
  const activeFeePlans = childFeePlans ?? studentFeePlans;
  const activePlan = activeFeePlans[0] || null;
  const paidTuitionTotal = activeTuition
    .filter((r) => r.status === 'paid')
    .reduce((sum, r) => sum + r.amount, 0);
  const pendingTuitionTotal = activeTuition
    .filter((r) => r.status !== 'paid')
    .reduce((sum, r) => sum + r.amount, 0);
  const expectedTotalFee = activePlan ? activePlan.totalFee : paidTuitionTotal + pendingTuitionTotal;
  const remainingTuitionBalance = Math.max(0, expectedTotalFee - paidTuitionTotal);

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('activities')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'activities'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tr('الأنشطة الاجتماعية ورفع إبداع الطلاب', 'Student Activities & Showcase')} ({visibleActivities.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('parents')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'parents'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tr('بوابة متابعة أولياء الأمور', 'Parents Portal')}
          </button>
        </div>

        {(profile || studentSession) && (
          <p className="text-xs text-slate-600">
            {tr('رمز الطالب الخاص بك:', 'Your student code:')}{' '}
            <span className="font-mono-nums font-bold text-slate-900">
              {profile?.studentCode || studentSession?.studentCode}
            </span>
          </p>
        )}
      </div>

      {feedbackMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900">
          {feedbackMsg}
        </div>
      )}

      {subTab === 'activities' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Student Portal Upload Form */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="aspect-[4/3] overflow-hidden bg-slate-100 relative">
              <img
                src={PLATFORM_IMAGES.studentRobotics}
                alt={tr('الأنشطة الاجتماعية وإبداعات الطلاب', 'Student Activities and Showcase')}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/20 to-transparent flex items-end p-5">
                <div className="text-white space-y-1">
                  <p className="text-xs text-slate-200">{tr('واجهة دخول الطالب', 'Student Portal')}</p>
                  <h3 className="text-lg font-bold font-display">
                    {tr(
                      'شارك مشروعك العلمي أو مبادرتك الاجتماعية',
                      'Share Your Science Project or Community Initiative',
                    )}
                  </h3>
                </div>
              </div>
            </div>

            <form onSubmit={handleUploadActivity} className="p-6 space-y-4">
              {!hasStudentAccess ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    {tr(
                      'يمكن لأي طالب تسجيل الدخول بكود الطالب وكلمة المرور لرفع مشاريعه وأنشطته المدرسية ليتم استعراضها وتكريمها من المعلمين.',
                      'Sign in with your student code and password to publish your projects and activities for teacher review and recognition.',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => (onOpenLogin ? onOpenLogin() : signInWithGoogle())}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
                  >
                    {tr('دخول الطالب لرفع النشاط', 'Student Sign-In to Upload')}
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={actTitle}
                    onChange={(e) => setActTitle(e.target.value)}
                    placeholder={tr('عنوان النشاط أو المشروع الإبداعي', 'Activity or project title')}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={actCategory}
                      onChange={(e) => setActCategory(e.target.value as ActivityCategory)}
                      className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {activityCategoryLabel(cat)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={actStage}
                      onChange={(e) => setActStage(e.target.value as AcademicStage)}
                      className="p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="primary">{stageLabel('primary')}</option>
                      <option value="middle">{stageLabel('middle')}</option>
                      <option value="high">{stageLabel('high')}</option>
                      <option value="university">{stageLabel('university')}</option>
                    </select>
                  </div>

                  <textarea
                    rows={4}
                    required
                    minLength={5}
                    value={actDesc}
                    onChange={(e) => setActDesc(e.target.value)}
                    placeholder={tr(
                      'صف فكرة النشاط وخطوات التنفيذ والأثر المجتمعي أو العلمي...',
                      'Describe your idea, execution steps, and impact...',
                    )}
                    className="w-full p-3 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />

                  <input
                    type="text"
                    value={actMediaNote}
                    onChange={(e) => setActMediaNote(e.target.value)}
                    placeholder={tr(
                      'وصف المرفق أو رابط العرض التقديمي (اختياري)',
                      'Attachment note or presentation link (optional)',
                    )}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />

                  <button
                    type="submit"
                    disabled={uploading}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    {uploading
                      ? tr('جاري رفع النشاط...', 'Uploading...')
                      : tr('رفع ونشر النشاط الطلابي', 'Publish Student Activity')}
                  </button>
                </>
              )}
            </form>
          </div>

          {/* Showcase Feed */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                  catFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {tr('كل الأنشطة', 'All Activities')}
              </button>
              {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    catFilter === cat
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {activityCategoryLabel(cat)}
                </button>
              ))}
            </div>

            {visibleActivities.map((act) => (
              <div
                key={act.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {activityCategoryLabel(act.category)} · {stageLabel(act.stage)}
                  </span>
                  <span
                    className={
                      act.status === 'featured'
                        ? 'text-emerald-700 font-semibold flex items-center gap-1'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {act.status === 'featured' && <Award className="w-3.5 h-3.5" />}
                    {act.status === 'featured'
                      ? tr('مبادرة مميزة ومعتمدة', 'Featured & Approved')
                      : tr('بانتظار الاعتماد', 'Pending Review')}
                  </span>
                </div>

                <h4 className="text-lg font-bold text-slate-900 font-display">{act.title}</h4>
                <p className="text-sm text-slate-700 leading-relaxed">{act.description}</p>
                {act.mediaNote && (
                  <p className="text-xs text-slate-500">
                    {tr('المرفقات:', 'Attachments:')} {act.mediaNote}
                  </p>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    {tr('بواسطة:', 'By:')} {act.studentName}
                  </span>
                  {act.teacherComment ? (
                    <span className="text-sky-700">{act.teacherComment}</span>
                  ) : (
                    canFeature &&
                    act.status !== 'featured' && (
                      <button
                        type="button"
                        onClick={() => handleFeatureActivity(act)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {tr('اعتماد وتمييز النشاط', 'Approve & Feature')}
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Link Child & Selector */}
          <div className="lg:col-span-4 space-y-5">
            <form
              onSubmit={handleLinkStudent}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-slate-900">
                <Link2 className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold font-display">
                  {tr('ربط ولي الأمر بالطالب', 'Link Parent to Student')}
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {tr(
                  'أدخل معرف الطالب (UID) ورمز الطالب الآمن (Student Code) لمتابعة تقارير الأداء، والامتحانات، وحالة سداد الرسوم الدراسية.',
                  'Enter the Student UID and Student Code to monitor academic reports, exams, and tuition payment status.',
                )}
              </p>

              {user && profile && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1">
                  <p>
                    {tr('معرف حسابك الحالي:', 'Your account UID:')}{' '}
                    <span className="font-mono-nums text-slate-900">{user.uid}</span>
                  </p>
                  <p>
                    {tr('رمز الطالب:', 'Student code:')}{' '}
                    <span className="font-mono-nums text-slate-900">{profile.studentCode}</span>
                  </p>
                </div>
              )}

              <input
                type="text"
                required
                dir="ltr"
                value={linkStudentUid}
                onChange={(e) => setLinkStudentUid(e.target.value)}
                placeholder={tr('معرف الطالب (UID)', 'Student UID')}
                className={`w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums ${isEn ? 'text-left' : 'text-right'}`}
              />
              <input
                type="text"
                required
                dir="ltr"
                value={linkStudentCode}
                onChange={(e) => setLinkStudentCode(e.target.value)}
                placeholder={tr('رمز الطالب (مثال: AFQ-1001)', 'Student Code (e.g. AFQ-1001)')}
                className={`w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums ${isEn ? 'text-left' : 'text-right'}`}
              />
              <input
                type="text"
                required
                value={linkRelation}
                onChange={(e) => setLinkRelation(e.target.value)}
                placeholder={tr('صلة القرابة (الأب / الأم / ولي الأمر)', 'Relationship (Father / Mother / Guardian)')}
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
              >
                {tr('ربط سجل الطالب', 'Link Student Record')}
              </button>
            </form>

            {parentLinks.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h4 className="text-sm font-bold text-slate-900 font-display">
                  {tr('الأبناء المرتبطون بالحساب', 'Linked Children')}
                </h4>
                {parentLinks.map((lnk) => (
                  <button
                    key={lnk.id}
                    type="button"
                    onClick={() => loadChildRecords(lnk.studentId)}
                    className={`w-full ${isEn ? 'text-left' : 'text-right'} p-3 rounded-lg border text-xs flex items-center justify-between ${
                      selectedChildId === lnk.studentId
                        ? 'bg-sky-50 border-sky-600 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="font-semibold flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-sky-700" />
                      {lnk.studentName}
                    </span>
                    <span className="font-mono-nums">{lnk.studentCode}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Parent Dashboard View */}
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  {tr('التقييمات الأكاديمية والسلوكية والحضور', 'Academic, Behavior & Attendance Evaluations')}
                </h3>
                {selectedChildId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedChildId('');
                      setChildEvaluations(null);
                      setChildExams(null);
                      setChildTuition(null);
                      setChildFeePlans(null);
                    }}
                    className="text-xs text-sky-700 hover:underline"
                  >
                    {tr('العودة إلى سجلي المباشر', 'Back to my record')}
                  </button>
                )}
              </div>

              {activeEvaluations.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {tr('لا توجد تقارير تقييم مسجلة بعد لهذا الطالب.', 'No evaluation reports recorded yet.')}
                </p>
              ) : (
                <div className="space-y-4">
                  {activeEvaluations.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {ev.periodLabel} · {ev.subject} · {stageLabel(ev.stage)}
                        </span>
                        <span>
                          {tr('المعلم:', 'Teacher:')} {ev.teacherName}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-4 pt-1">
                        <div>
                          <p className="text-xs text-slate-500">{tr('التحصيل الأكاديمي', 'Academic Score')}</p>
                          <p className="text-xl font-bold text-slate-900 font-mono-nums">
                            {ev.academicScore}%
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">{tr('نسبة الحضور', 'Attendance')}</p>
                          <p className="text-xl font-bold text-emerald-700 font-mono-nums">
                            {ev.attendanceRate}%
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">{tr('السلوك والانضباط', 'Behavior')}</p>
                          <p className="text-sm font-semibold text-slate-900 mt-1">
                            {behaviorLabel(ev.behaviorRating)}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm text-slate-700 pt-2 border-t border-slate-200">
                        {ev.notes}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <h4 className="text-base font-bold text-slate-900 font-display">
                  {tr('نتائج الاختبارات والواجبات', 'Exam & Assignment Results')}
                </h4>
                {activeExams.length === 0 && assignmentSubmissions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tr('لا توجد درجات مرصودة بعد.', 'No scores recorded yet.')}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-sm">
                    {activeExams.map((ex) => (
                      <div key={ex.id} className="py-2.5 flex items-center justify-between">
                        <span className="text-slate-800">{ex.examTitle}</span>
                        <span className="font-mono-nums font-bold text-sky-700">
                          {ex.finalScore} / {ex.totalPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-base font-bold text-slate-900 font-display">
                    {tr('كشف حساب الرسوم والترحيل والأقساط', 'Tuition, Transport & Installments')}
                  </h4>
                  {(activePlan || activeTuition.length > 0) && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {tr('طباعة الكشف', 'Print Statement')}
                    </button>
                  )}
                </div>

                {activePlan && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                    <p className="font-semibold text-slate-800">
                      {stageLabel(activePlan.stage)} · {gradeLabel(activePlan.gradeLevel)} (
                      <span className="font-mono-nums">{activePlan.academicYear}</span>)
                    </p>
                    <div className="grid grid-cols-2 gap-2 font-mono-nums text-slate-700">
                      <span>
                        {tr('الدراسة:', 'Tuition:')} {activePlan.tuitionFee.toLocaleString()}
                      </span>
                      <span>
                        {tr('الترحيل:', 'Transport:')} {activePlan.transportFee.toLocaleString()}
                      </span>
                      <span className="text-emerald-700 font-semibold">
                        {tr('المسدد:', 'Paid:')} {paidTuitionTotal.toLocaleString()} {activePlan.currency}
                      </span>
                      <span className="text-amber-800 font-semibold">
                        {tr('المتبقي:', 'Remaining:')} {remainingTuitionBalance.toLocaleString()} {activePlan.currency}
                      </span>
                    </div>
                  </div>
                )}

                {activeTuition.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tr('لا توجد قيود رسوم مسجلة لهذا الحساب.', 'No fee records found for this account.')}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 text-sm">
                    {activeTuition.map((rec) => (
                      <div key={rec.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-slate-800 font-medium">{rec.title}</p>
                          <p className="text-xs text-slate-500 font-mono-nums">
                            {tr('إيصال:', 'Receipt:')} {rec.receiptNumber}
                            {rec.dueDate ? ` · ${tr('استحقاق:', 'Due:')} ${rec.dueDate}` : ''}
                          </p>
                        </div>
                        <div className={isEn ? 'text-right' : 'text-left'}>
                          <p className="font-mono-nums font-bold text-slate-900">
                            {rec.amount.toLocaleString()} {rec.currency}
                          </p>
                          <p
                            className={`text-xs ${
                              rec.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {rec.status === 'paid' ? tr('مدفوعة', 'Paid') : tr('مستحقة', 'Due')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
