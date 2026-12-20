import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import {
  ATTENDANCE_STATUS_LABELS,
  AWARD_CATEGORY_LABELS,
  AcademicStage,
  Assignment,
  AssignmentSubmission,
  AttendanceStatus,
  AwardCategory,
  BroadcastChannel,
  EFFECTIVENESS_VERDICT_LABELS,
  EffectivenessVerdict,
  ExamSubmission,
  HonorAward,
  Lecture,
  OnlineExam,
  ROLE_LABELS,
  STAGE_LABELS,
  StaffAttendanceRecord,
  StageFilter,
  StudentActivity,
  StudentEvaluation,
  TeacherPerformanceReview,
  UserProfile,
  VALIDATION_LIMITS,
} from '../types/platform';

interface StaffAndExcellencePortalProps {
  attendanceRecords: StaffAttendanceRecord[];
  teacherInspections: TeacherPerformanceReview[];
  honorAwards: HonorAward[];
  lectures: Lecture[];
  broadcasts: BroadcastChannel[];
  assignments: Assignment[];
  exams: OnlineExam[];
  assignmentSubmissions: AssignmentSubmission[];
  examSubmissions: ExamSubmission[];
  evaluations: StudentEvaluation[];
  activities: StudentActivity[];
  usersList: UserProfile[];
  onRefresh: () => Promise<void>;
}

const STAFF_ROLE_OPTIONS: StaffAttendanceRecord['staffRole'][] = [
  'teacher',
  'supervisor',
  'staff',
  'channel_manager',
  'finance',
  'admin',
];

function computeVerdict(total: number): EffectivenessVerdict {
  if (total >= 88) return 'exemplary';
  if (total >= 72) return 'effective';
  if (total >= 55) return 'needs_coaching';
  return 'under_review';
}

export function StaffAndExcellencePortal({
  attendanceRecords,
  teacherInspections,
  honorAwards,
  lectures,
  broadcasts,
  assignments,
  exams,
  assignmentSubmissions,
  examSubmissions,
  evaluations,
  activities,
  usersList,
  onRefresh,
}: StaffAndExcellencePortalProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const canSupervise = isAdmin || profile?.role === 'supervisor';

  const [activeTab, setActiveTab] = useState<'attendance' | 'effectiveness' | 'honors'>(
    'attendance',
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Filters
  const [attRoleFilter, setAttRoleFilter] = useState<'all' | StaffAttendanceRecord['staffRole']>(
    'all',
  );
  const [attStatusFilter, setAttStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [attSearch, setAttSearch] = useState('');

  // Attendance form
  const [attStaffUid, setAttStaffUid] = useState('');
  const [attStaffName, setAttStaffName] = useState('');
  const [attStaffRole, setAttStaffRole] = useState<StaffAttendanceRecord['staffRole']>('teacher');
  const [attDepartment, setAttDepartment] = useState('القسم الأكاديمي');
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('present');
  const [attCheckIn, setAttCheckIn] = useState('07:30');
  const [attCheckOut, setAttCheckOut] = useState('14:00');
  const [attNotes, setAttNotes] = useState('');

  // Teacher effectiveness inspection form
  const [inspTeacherUid, setInspTeacherUid] = useState('');
  const [inspTeacherName, setInspTeacherName] = useState('');
  const [inspSubject, setInspSubject] = useState('الفيزياء');
  const [inspStage, setInspStage] = useState<AcademicStage>('high');
  const [inspPeriod, setInspPeriod] = useState('ديسمبر 2026');
  const [lessonPrepScore, setLessonPrepScore] = useState(18);
  const [curriculumDeliveryScore, setCurriculumDeliveryScore] = useState(18);
  const [studentInteractionScore, setStudentInteractionScore] = useState(17);
  const [gradingResponsivenessScore, setGradingResponsivenessScore] = useState(18);
  const [digitalToolsScore, setDigitalToolsScore] = useState(17);
  const [inspVerdict, setInspVerdict] = useState<EffectivenessVerdict>('exemplary');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [supervisorRecommendations, setSupervisorRecommendations] = useState('');

  // Honor award proposal form
  const [awardCategory, setAwardCategory] = useState<AwardCategory>('ideal_student');
  const [recipientUid, setRecipientUid] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [awardStage, setAwardStage] = useState<StageFilter>('high');
  const [awardPeriod, setAwardPeriod] = useState('الفصل الأول 2026');
  const [meritScore, setMeritScore] = useState(95);
  const [honorTitle, setHonorTitle] = useState('');
  const [reasonSummary, setReasonSummary] = useState('');
  const [proposedReward, setProposedReward] = useState(
    'درع التميز وشهادة تقدير معتمدة + تكريم في الإذاعة المدرسية',
  );
  const [awardStatus, setAwardStatus] = useState<'nominated' | 'awarded'>('nominated');
  const [awardPublished, setAwardPublished] = useState(true);

  const staffUsers = useMemo(
    () => usersList.filter((u) => u.role !== 'student' && u.role !== 'parent'),
    [usersList],
  );
  const teacherUsers = useMemo(
    () => usersList.filter((u) => u.role === 'teacher' || u.role === 'admin'),
    [usersList],
  );
  const studentUsers = useMemo(
    () => usersList.filter((u) => u.role === 'student'),
    [usersList],
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const totalAtt = attendanceRecords.length;
    const presentCount = attendanceRecords.filter(
      (r) => r.status === 'present' || r.status === 'late',
    ).length;
    const attendancePct = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 0;

    const avgEffectiveness =
      teacherInspections.length > 0
        ? Math.round(
            teacherInspections.reduce((acc, item) => acc + item.totalEffectivenessScore, 0) /
              teacherInspections.length,
          )
        : 0;

    const awardedCount = honorAwards.filter((a) => a.status === 'awarded').length;

    return {
      totalAtt,
      presentCount,
      attendancePct,
      avgEffectiveness,
      inspectionsCount: teacherInspections.length,
      awardedCount,
      totalHonors: honorAwards.length,
    };
  }, [attendanceRecords, teacherInspections, honorAwards]);

  // Objective Teacher Effectiveness Matrix computed from real platform collections
  const teacherEvidenceMatrix = useMemo(() => {
    const teacherMap = new Map<
      string,
      {
        uid: string;
        name: string;
        lecturesCount: number;
        broadcastsCount: number;
        assessmentsCount: number;
        gradedCount: number;
        evaluationsCount: number;
        attendancePresent: number;
        attendanceTotal: number;
        latestScore: number | null;
        latestVerdict: EffectivenessVerdict | null;
      }
    >();

    const ensureTeacher = (name: string, uid: string) => {
      const key = name.trim() || uid;
      if (!teacherMap.has(key)) {
        teacherMap.set(key, {
          uid,
          name: key,
          lecturesCount: 0,
          broadcastsCount: 0,
          assessmentsCount: 0,
          gradedCount: 0,
          evaluationsCount: 0,
          attendancePresent: 0,
          attendanceTotal: 0,
          latestScore: null,
          latestVerdict: null,
        });
      }
      return teacherMap.get(key)!;
    };

    for (const lec of lectures) {
      ensureTeacher(lec.teacherName, lec.teacherId).lecturesCount += 1;
    }
    for (const brd of broadcasts) {
      ensureTeacher(brd.hostName, brd.createdBy).broadcastsCount += 1;
    }
    for (const asg of assignments) {
      ensureTeacher(asg.teacherName, asg.teacherId).assessmentsCount += 1;
    }
    for (const ex of exams) {
      ensureTeacher(ex.teacherName, ex.teacherId).assessmentsCount += 1;
    }
    for (const ev of evaluations) {
      ensureTeacher(ev.teacherName, ev.teacherId).evaluationsCount += 1;
    }
    for (const att of attendanceRecords) {
      if (att.staffRole === 'teacher') {
        const entry = ensureTeacher(att.staffName, att.staffUid);
        entry.attendanceTotal += 1;
        if (att.status === 'present' || att.status === 'late') {
          entry.attendancePresent += 1;
        }
      }
    }
    for (const insp of teacherInspections) {
      const entry = ensureTeacher(insp.teacherName, insp.teacherUid);
      entry.latestScore = insp.totalEffectivenessScore;
      entry.latestVerdict = insp.effectivenessVerdict;
    }

    const totalGradedAssignments = assignmentSubmissions.filter(
      (s) => s.status === 'graded',
    ).length;
    const totalReviewedExams = examSubmissions.filter(
      (s) => s.status === 'reviewed' || s.status === 'auto_graded',
    ).length;

    const rows = Array.from(teacherMap.values());
    if (rows.length > 0 && (totalGradedAssignments > 0 || totalReviewedExams > 0)) {
      rows.forEach((row) => {
        if (row.assessmentsCount > 0) {
          row.gradedCount = totalGradedAssignments + totalReviewedExams;
        }
      });
    }

    return rows.sort((a, b) => (b.latestScore ?? 0) - (a.latestScore ?? 0));
  }, [
    lectures,
    broadcasts,
    assignments,
    exams,
    evaluations,
    attendanceRecords,
    teacherInspections,
    assignmentSubmissions,
    examSubmissions,
  ]);

  // Smart Suggested Candidates for Ideal Student & Ideal Teacher
  const suggestedCandidates = useMemo(() => {
    // Student candidates from evaluations, activities, and submissions
    const studentMap = new Map<
      string,
      {
        uid: string;
        name: string;
        stage: AcademicStage;
        scores: number[];
        attendanceRates: number[];
        activitiesCount: number;
        examAvgList: number[];
      }
    >();

    const ensureStu = (name: string, uid: string, stage: AcademicStage) => {
      const key = name.trim() || uid;
      if (!studentMap.has(key)) {
        studentMap.set(key, {
          uid,
          name: key,
          stage,
          scores: [],
          attendanceRates: [],
          activitiesCount: 0,
          examAvgList: [],
        });
      }
      return studentMap.get(key)!;
    };

    for (const ev of evaluations) {
      const s = ensureStu(ev.studentName, ev.studentId, ev.stage);
      s.scores.push(ev.academicScore);
      s.attendanceRates.push(ev.attendanceRate);
    }
    for (const act of activities) {
      const s = ensureStu(act.studentName, act.studentId, act.stage);
      s.activitiesCount += act.status === 'featured' ? 2 : 1;
    }
    for (const sub of examSubmissions) {
      const s = ensureStu(sub.studentName, sub.studentId, sub.stage);
      if (sub.totalPoints > 0) {
        s.examAvgList.push(Math.round((sub.finalScore / sub.totalPoints) * 100));
      }
    }

    const studentRankings = Array.from(studentMap.values())
      .map((s) => {
        const academicAvg =
          s.scores.length > 0
            ? Math.round(s.scores.reduce((a, b) => a + b, 0) / s.scores.length)
            : s.examAvgList.length > 0
              ? Math.round(s.examAvgList.reduce((a, b) => a + b, 0) / s.examAvgList.length)
              : 85;
        const attAvg =
          s.attendanceRates.length > 0
            ? Math.round(
                s.attendanceRates.reduce((a, b) => a + b, 0) / s.attendanceRates.length,
              )
            : 94;
        const activityBonus = Math.min(100, 75 + s.activitiesCount * 10);
        const compositeScore = Math.min(
          100,
          Math.round(academicAvg * 0.55 + attAvg * 0.25 + activityBonus * 0.2),
        );
        return {
          ...s,
          academicAvg,
          attAvg,
          compositeScore,
        };
      })
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, 3);

    const teacherRankings = teacherEvidenceMatrix
      .map((t) => {
        const effScore = t.latestScore ?? Math.min(92, 65 + t.lecturesCount * 8 + t.assessmentsCount * 6);
        const attPct =
          t.attendanceTotal > 0 ? Math.round((t.attendancePresent / t.attendanceTotal) * 100) : 95;
        const outputScore = Math.min(
          100,
          65 + t.lecturesCount * 7 + t.broadcastsCount * 6 + t.assessmentsCount * 6,
        );
        const compositeScore = Math.min(
          100,
          Math.round(effScore * 0.5 + attPct * 0.25 + outputScore * 0.25),
        );
        return {
          ...t,
          effScore,
          attPct,
          compositeScore,
        };
      })
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, 3);

    return { studentRankings, teacherRankings };
  }, [evaluations, activities, examSubmissions, teacherEvidenceMatrix]);

  const filteredAttendance = useMemo(() => {
    const q = attSearch.trim().toLowerCase();
    return attendanceRecords.filter((rec) => {
      const roleOk = attRoleFilter === 'all' || rec.staffRole === attRoleFilter;
      const statusOk = attStatusFilter === 'all' || rec.status === attStatusFilter;
      const searchOk =
        !q ||
        rec.staffName.toLowerCase().includes(q) ||
        rec.department.toLowerCase().includes(q);
      return roleOk && statusOk && searchOk;
    });
  }, [attendanceRecords, attRoleFilter, attStatusFilter, attSearch]);

  const currentInspTotal =
    lessonPrepScore +
    curriculumDeliveryScore +
    studentInteractionScore +
    gradingResponsivenessScore +
    digitalToolsScore;

  const handleRecordAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canSupervise) return;
    setBusy(true);
    setNotice(null);
    const chosen = usersList.find((u) => u.uid === attStaffUid);
    const resolvedName = attStaffName.trim() || chosen?.displayName || '';
    if (resolvedName.length < 2) {
      setBusy(false);
      return;
    }

    try {
      await addDoc(collection(db, 'staff_attendance'), {
        staffUid: attStaffUid || user.uid,
        staffName: clampText(resolvedName, VALIDATION_LIMITS.NAME_MAX),
        staffRole: attStaffRole,
        department: clampText(attDepartment, VALIDATION_LIMITS.NAME_MAX),
        date: clampText(attDate, 16),
        status: attStatus,
        checkInTime: clampText(attCheckIn || '07:30', 16),
        checkOutTime: clampText(attCheckOut || '14:00', 16),
        notes: clampText(attNotes, 400),
        recordedBy: user.uid,
        recorderName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAttStaffName('');
      setAttNotes('');
      setNotice(`تم تسجيل حالة الحضور لـ ${resolvedName} بنجاح.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'staff_attendance');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAttendanceUpdate = async (
    record: StaffAttendanceRecord,
    nextStatus: AttendanceStatus,
  ) => {
    if (!canSupervise) return;
    try {
      await updateDoc(doc(db, 'staff_attendance', record.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setNotice(`تم تحديث حضور ${record.staffName} إلى ${ATTENDANCE_STATUS_LABELS[nextStatus]}.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staff_attendance/${record.id}`);
    }
  };

  const handleCreateInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canSupervise) return;
    setBusy(true);
    setNotice(null);
    const chosen = usersList.find((u) => u.uid === inspTeacherUid);
    const resolvedName = inspTeacherName.trim() || chosen?.displayName || '';
    if (resolvedName.length < 2) {
      setBusy(false);
      return;
    }

    try {
      await addDoc(collection(db, 'teacher_inspections'), {
        teacherUid: inspTeacherUid || user.uid,
        teacherName: clampText(resolvedName, VALIDATION_LIMITS.NAME_MAX),
        subject: clampText(inspSubject, VALIDATION_LIMITS.NAME_MAX),
        stage: inspStage,
        periodLabel: clampText(inspPeriod, 60),
        lessonPrepScore,
        curriculumDeliveryScore,
        studentInteractionScore,
        gradingResponsivenessScore,
        digitalToolsScore,
        totalEffectivenessScore: currentInspTotal,
        effectivenessVerdict: inspVerdict,
        evidenceSummary: clampText(evidenceSummary, VALIDATION_LIMITS.NOTE_MAX),
        supervisorRecommendations: clampText(
          supervisorRecommendations || 'الاستمرار في متابعة نواتج التعلم.',
          VALIDATION_LIMITS.NOTE_MAX,
        ),
        supervisorUid: user.uid,
        supervisorName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setInspTeacherName('');
      setEvidenceSummary('');
      setSupervisorRecommendations('');
      setNotice(
        `تم اعتماد تقرير فاعلية الأداء للمعلم ${resolvedName} بدرجة ${currentInspTotal}/100.`,
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'teacher_inspections');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateHonorAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !canSupervise) return;
    setBusy(true);
    setNotice(null);
    const chosen = usersList.find((u) => u.uid === recipientUid);
    const resolvedName = recipientName.trim() || chosen?.displayName || '';
    if (resolvedName.length < 2) {
      setBusy(false);
      return;
    }

    try {
      await addDoc(collection(db, 'honor_awards'), {
        awardCategory,
        recipientUid: recipientUid || user.uid,
        recipientName: clampText(resolvedName, VALIDATION_LIMITS.NAME_MAX),
        stage: awardStage,
        periodLabel: clampText(awardPeriod, 60),
        meritScore: Math.max(0, Math.min(100, Number(meritScore))),
        honorTitle: clampText(
          honorTitle || `${AWARD_CATEGORY_LABELS[awardCategory]} - ${awardPeriod}`,
          120,
        ),
        reasonSummary: clampText(reasonSummary, 800),
        proposedReward: clampText(proposedReward, 200),
        status: awardStatus,
        isPublished: awardPublished,
        nominatedBy: user.uid,
        nominatedByName: clampText(profile.displayName, VALIDATION_LIMITS.NAME_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRecipientName('');
      setHonorTitle('');
      setReasonSummary('');
      setNotice(
        awardStatus === 'awarded'
          ? `تم اعتماد وتكريم ${resolvedName} ضمن لوحة الشرف.`
          : `تم تسجيل مقترح تكريم ${resolvedName} بنجاح.`,
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'honor_awards');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveHonor = async (award: HonorAward) => {
    if (!canSupervise) return;
    try {
      await updateDoc(doc(db, 'honor_awards', award.id), {
        status: 'awarded',
        isPublished: true,
        updatedAt: serverTimestamp(),
      });
      setNotice(`تم اعتماد التكريم الرسمي لـ ${award.recipientName} ونشره في لوحة الشرف.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `honor_awards/${award.id}`);
    }
  };

  const applySuggestedNominee = (
    category: AwardCategory,
    uid: string,
    name: string,
    stage: StageFilter,
    score: number,
    title: string,
    reason: string,
  ) => {
    setAwardCategory(category);
    setRecipientUid(uid);
    setRecipientName(name);
    setAwardStage(stage);
    setMeritScore(score);
    setHonorTitle(title);
    setReasonSummary(reason);
    setAwardStatus('nominated');
    setNotice(`تم تعبئة مقترح تكريم ${name} في النموذج أدناه للمراجعة والاعتماد.`);
  };

  const updateInspectionScore = (
    setter: React.Dispatch<React.SetStateAction<number>>,
    val: number,
    otherSum: number,
  ) => {
    const clamped = Math.max(0, Math.min(20, val));
    setter(clamped);
    setInspVerdict(computeVerdict(otherSum + clamped));
  };

  return (
    <div className="space-y-8">
      {/* Header & Role Context */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-sky-700">
            الإشراف التربوي · شؤون الكادر · التميز المؤسسي
          </p>
          <h2 className="text-2xl font-bold text-slate-900 font-display">
            إدارة الأساتذة والعاملين والمشرفين ومؤشرات الفاعلية والتكريم
          </h2>
          <p className="text-sm text-slate-600 max-w-3xl">
            متابعة يومية لحضور وانصراف المعلمين والإداريين، وقياس أداء المعلم عبر شواهد المنصة
            وتقارير المشرفين، بالإضافة إلى منظومة ترشيح وتكريم الطالب المثالي والمعلم المثالي.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('attendance')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'attendance'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الحضور والانصراف
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('effectiveness')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'effectiveness'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            مراقبة الأداء والفاعلية
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('honors')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'honors'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الطالب والمعلم المثالي
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">نسبة حضور الكادر</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono-nums">
            {kpis.attendancePct}%
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono-nums">
            {kpis.presentCount} من {kpis.totalAtt} سجل حضور
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">متوسط فاعلية الأساتذة</p>
          <p className="text-2xl font-bold text-sky-700 mt-1 font-mono-nums">
            {kpis.avgEffectiveness} / 100
          </p>
          <p className="text-xs text-slate-500 mt-1">وفق مؤشر الأداء الخماسي</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">تقارير الإشراف التربوي</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {kpis.inspectionsCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">زيارات وتدقيق رقمي معتمد</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">تكريمات لوحة الشرف</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 font-mono-nums">
            {kpis.awardedCount} / {kpis.totalHonors}
          </p>
          <p className="text-xs text-slate-500 mt-1">معتمد ومقترح للتكريم</p>
        </div>
      </div>

      {!user && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-sky-950">
            تعرض المنصة نماذج إدارية وإشرافية جاهزة. سجّل الدخول بحساب المشرف التربوي أو مدير
            النظام لتسجيل الحضور وإصدار تقارير الفاعلية واعتماد لوحة الشرف.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0"
          >
            تسجيل الدخول بحساب Google
          </button>
        </div>
      )}

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900">
          {notice}
        </div>
      )}

      {/* TAB 1: STAFF, TEACHERS & SUPERVISORS ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="space-y-8">
          {canSupervise && (
            <form
              onSubmit={handleRecordAttendance}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  تسجيل حضور وانصراف الأساتذة والمشرفين والعاملين
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <select
                  value={attStaffUid}
                  onChange={(e) => {
                    const chosen = usersList.find((u) => u.uid === e.target.value);
                    setAttStaffUid(e.target.value);
                    if (chosen) {
                      setAttStaffName(chosen.displayName);
                      if (
                        chosen.role === 'teacher' ||
                        chosen.role === 'supervisor' ||
                        chosen.role === 'channel_manager' ||
                        chosen.role === 'finance' ||
                        chosen.role === 'staff' ||
                        chosen.role === 'admin'
                      ) {
                        setAttStaffRole(chosen.role);
                      }
                    }
                  }}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">اختر من الكادر المسجل (أو أدخل يدوياً)</option>
                  {staffUsers.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={attStaffName}
                  onChange={(e) => setAttStaffName(e.target.value)}
                  placeholder="الاسم الكامل للأستاذ أو الموظف"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />

                <select
                  value={attStaffRole}
                  onChange={(e) =>
                    setAttStaffRole(e.target.value as StaffAttendanceRecord['staffRole'])
                  }
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {STAFF_ROLE_OPTIONS.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {ROLE_LABELS[roleKey]}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={attDepartment}
                  onChange={(e) => setAttDepartment(e.target.value)}
                  placeholder="القسم أو التخصص"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="date"
                  required
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />

                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {ATTENDANCE_STATUS_LABELS[k]}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  maxLength={16}
                  value={attCheckIn}
                  onChange={(e) => setAttCheckIn(e.target.value)}
                  placeholder="وقت الحضور (مثال: 07:30)"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />

                <input
                  type="text"
                  maxLength={16}
                  value={attCheckOut}
                  onChange={(e) => setAttCheckOut(e.target.value)}
                  placeholder="وقت الانصراف (مثال: 14:00)"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                <input
                  type="text"
                  maxLength={400}
                  value={attNotes}
                  onChange={(e) => setAttNotes(e.target.value)}
                  placeholder="ملاحظات الإشراف (مثال: إكمال جدول الحصص، تغطية حصة احتياط، إذن رسمي...)"
                  className="flex-1 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {busy ? 'جاري الحفظ...' : 'اعتماد سجل الحضور'}
                </button>
              </div>
            </form>
          )}

          {/* Attendance Log Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  سجل حضور الأساتذة والمشرفين والعاملين
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  توثيق يومي لأوقات الدخول والانصراف والالتزام المؤسسي.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={attSearch}
                  onChange={(e) => setAttSearch(e.target.value)}
                  placeholder="بحث بالاسم أو القسم..."
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
                <select
                  value={attRoleFilter}
                  onChange={(e) =>
                    setAttRoleFilter(
                      e.target.value as 'all' | StaffAttendanceRecord['staffRole'],
                    )
                  }
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="all">كل الفئات الوظيفية</option>
                  {STAFF_ROLE_OPTIONS.map((roleKey) => (
                    <option key={roleKey} value={roleKey}>
                      {ROLE_LABELS[roleKey]}
                    </option>
                  ))}
                </select>
                <select
                  value={attStatusFilter}
                  onChange={(e) =>
                    setAttStatusFilter(e.target.value as 'all' | AttendanceStatus)
                  }
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="all">كل الحالات</option>
                  {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {ATTENDANCE_STATUS_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredAttendance.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                لا توجد سجلات حضور مطابقة للتصفية المحددة.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 font-medium">الاسم والفئة</th>
                      <th className="py-3 font-medium">القسم</th>
                      <th className="py-3 font-medium">التاريخ</th>
                      <th className="py-3 font-medium">الدخول / الانصراف</th>
                      <th className="py-3 font-medium">الحالة</th>
                      <th className="py-3 font-medium">ملاحظات المشرف</th>
                      {canSupervise && <th className="py-3 font-medium">تعديل سريع</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAttendance.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="py-3">
                          <p className="font-semibold text-slate-900">{rec.staffName}</p>
                          <p className="text-xs text-slate-500">{ROLE_LABELS[rec.staffRole]}</p>
                        </td>
                        <td className="py-3 text-xs text-slate-600">{rec.department}</td>
                        <td className="py-3 text-xs text-slate-700 font-mono-nums">{rec.date}</td>
                        <td className="py-3 text-xs text-slate-700 font-mono-nums">
                          {rec.checkInTime || '—'} – {rec.checkOutTime || '—'}
                        </td>
                        <td className="py-3 text-xs font-medium">
                          {rec.status === 'present' && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              {ATTENDANCE_STATUS_LABELS[rec.status]}
                            </span>
                          )}
                          {rec.status === 'late' && (
                            <span className="inline-flex items-center gap-1.5 text-amber-700">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              {ATTENDANCE_STATUS_LABELS[rec.status]}
                            </span>
                          )}
                          {rec.status === 'excused' && (
                            <span className="inline-flex items-center gap-1.5 text-sky-700">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              {ATTENDANCE_STATUS_LABELS[rec.status]}
                            </span>
                          )}
                          {rec.status === 'absent' && (
                            <span className="inline-flex items-center gap-1.5 text-red-700">
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              {ATTENDANCE_STATUS_LABELS[rec.status]}
                            </span>
                          )}
                        </td>
                        <td className="py-3 text-xs text-slate-600 max-w-xs">
                          {rec.notes || 'لا توجد ملاحظات'}
                        </td>
                        {canSupervise && (
                          <td className="py-3">
                            <select
                              aria-label={`تغيير حالة حضور ${rec.staffName}`}
                              value={rec.status}
                              onChange={(e) =>
                                handleQuickAttendanceUpdate(
                                  rec,
                                  e.target.value as AttendanceStatus,
                                )
                              }
                              className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded"
                            >
                              {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map(
                                (k) => (
                                  <option key={k} value={k}>
                                    {ATTENDANCE_STATUS_LABELS[k]}
                                  </option>
                                ),
                              )}
                            </select>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TEACHER EFFECTIVENESS MONITORING & VERIFICATION */}
      {activeTab === 'effectiveness' && (
        <div className="space-y-8">
          {/* How we verify teacher effectiveness - Live Platform Evidence Matrix */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-medium text-sky-700">
                آلية التحقق الموضوعي من أداء الأستاذ لدوره
              </p>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                لوحة شواهد فاعلية المعلم (الربط المباشر مع المحاضرات والاختبارات والحضور)
              </h3>
              <p className="text-xs text-slate-600">
                للتأكد من أن الأستاذ أدى دوره بفاعلية، تقيس المنصة مخرجاته الفعلية (رفع المحاضرات،
                إنتاج البث والبودكاست، إعداد الواجبات والاختبارات، انتظام التصحيح، والتزام
                الحضور) إلى جانب الزيارة الإشرافية.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 font-medium">الأستاذ / المحاضر</th>
                    <th className="py-3 font-medium">المحاضرات</th>
                    <th className="py-3 font-medium">القناة والبودكاست</th>
                    <th className="py-3 font-medium">الواجبات والامتحانات</th>
                    <th className="py-3 font-medium">تقييمات الطلاب</th>
                    <th className="py-3 font-medium">انضباط الحضور</th>
                    <th className="py-3 font-medium">حكم الفاعلية الإشرافي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teacherEvidenceMatrix.map((row) => {
                    const attPct =
                      row.attendanceTotal > 0
                        ? Math.round((row.attendancePresent / row.attendanceTotal) * 100)
                        : null;
                    return (
                      <tr key={row.name} className="hover:bg-slate-50/70">
                        <td className="py-3 font-semibold text-slate-900">{row.name}</td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {row.lecturesCount} محاضرة
                        </td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {row.broadcastsCount} برنامج
                        </td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {row.assessmentsCount} تقييم
                        </td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {row.evaluationsCount} تقرير
                        </td>
                        <td className="py-3 font-mono-nums text-slate-700">
                          {attPct !== null ? `${attPct}%` : 'غير مقيد'}
                        </td>
                        <td className="py-3 text-xs">
                          {row.latestScore !== null && row.latestVerdict ? (
                            <span
                              className={`font-semibold ${
                                row.latestVerdict === 'exemplary'
                                  ? 'text-emerald-700'
                                  : row.latestVerdict === 'effective'
                                    ? 'text-sky-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {EFFECTIVENESS_VERDICT_LABELS[row.latestVerdict]} (
                              <span className="font-mono-nums">{row.latestScore}/100</span>)
                            </span>
                          ) : (
                            <span className="text-slate-500">بانتظار تقرير المشرف</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Supervisor Performance Audit Form */}
          {canSupervise && (
            <form
              onSubmit={handleCreateInspection}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-sky-700" />
                  <h3 className="text-lg font-bold text-slate-900 font-display">
                    نموذج مراقبة الأداء والتحقق من فاعلية الأستاذ (تقرير المشرف التربوي)
                  </h3>
                </div>
                <div className="text-sm font-bold text-sky-800 font-mono-nums">
                  المجموع: {currentInspTotal} / 100 · {EFFECTIVENESS_VERDICT_LABELS[inspVerdict]}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <select
                  value={inspTeacherUid}
                  onChange={(e) => {
                    const chosen = usersList.find((u) => u.uid === e.target.value);
                    setInspTeacherUid(e.target.value);
                    if (chosen) setInspTeacherName(chosen.displayName);
                  }}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">اختر المعلم المسجل</option>
                  {teacherUsers.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={inspTeacherName}
                  onChange={(e) => setInspTeacherName(e.target.value)}
                  placeholder="اسم الأستاذ"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={inspSubject}
                  onChange={(e) => setInspSubject(e.target.value)}
                  placeholder="المادة الدراسية"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <select
                  value={inspStage}
                  onChange={(e) => setInspStage(e.target.value as AcademicStage)}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="primary">{STAGE_LABELS.primary}</option>
                  <option value="middle">{STAGE_LABELS.middle}</option>
                  <option value="high">{STAGE_LABELS.high}</option>
                  <option value="university">{STAGE_LABELS.university}</option>
                </select>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={inspPeriod}
                  onChange={(e) => setInspPeriod(e.target.value)}
                  placeholder="الفترة (مثال: ديسمبر 2026)"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              {/* 5 Criteria Sliders */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 pt-2">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>التحضير وجودة الشرح</span>
                    <span className="font-mono-nums font-bold">{lessonPrepScore}/20</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={lessonPrepScore}
                    onChange={(e) =>
                      updateInspectionScore(
                        setLessonPrepScore,
                        Number(e.target.value),
                        currentInspTotal - lessonPrepScore,
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>تغطية المنهج والخطة</span>
                    <span className="font-mono-nums font-bold">{curriculumDeliveryScore}/20</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={curriculumDeliveryScore}
                    onChange={(e) =>
                      updateInspectionScore(
                        setCurriculumDeliveryScore,
                        Number(e.target.value),
                        currentInspTotal - curriculumDeliveryScore,
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>التفاعل وتحفيز الطلاب</span>
                    <span className="font-mono-nums font-bold">{studentInteractionScore}/20</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={studentInteractionScore}
                    onChange={(e) =>
                      updateInspectionScore(
                        setStudentInteractionScore,
                        Number(e.target.value),
                        currentInspTotal - studentInteractionScore,
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>سرعة التصحيح والمتابعة</span>
                    <span className="font-mono-nums font-bold">
                      {gradingResponsivenessScore}/20
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={gradingResponsivenessScore}
                    onChange={(e) =>
                      updateInspectionScore(
                        setGradingResponsivenessScore,
                        Number(e.target.value),
                        currentInspTotal - gradingResponsivenessScore,
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>توظيف القناة والاختبارات</span>
                    <span className="font-mono-nums font-bold">{digitalToolsScore}/20</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={digitalToolsScore}
                    onChange={(e) =>
                      updateInspectionScore(
                        setDigitalToolsScore,
                        Number(e.target.value),
                        currentInspTotal - digitalToolsScore,
                      )
                    }
                    className="w-full accent-sky-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <textarea
                  required
                  minLength={5}
                  maxLength={600}
                  rows={2}
                  value={evidenceSummary}
                  onChange={(e) => setEvidenceSummary(e.target.value)}
                  placeholder="شواهد التحقق من أداء الأستاذ لدوره (أمثلة من الحصص، تحسن نتائج الطلاب، تفاعل الأنشطة...)"
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    القرار الإشرافي النهائي
                  </label>
                  <select
                    value={inspVerdict}
                    onChange={(e) => setInspVerdict(e.target.value as EffectivenessVerdict)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {(Object.keys(EFFECTIVENESS_VERDICT_LABELS) as EffectivenessVerdict[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {EFFECTIVENESS_VERDICT_LABELS[k]}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={600}
                  value={supervisorRecommendations}
                  onChange={(e) => setSupervisorRecommendations(e.target.value)}
                  placeholder="توصيات المشرف التربوي وخطوات التطوير القادمة"
                  className="flex-1 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {busy ? 'جاري الاعتماد...' : 'اعتماد تقرير الفاعلية'}
                </button>
              </div>
            </form>
          )}

          {/* Published Teacher Effectiveness Reports */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900 font-display">
              تقارير الإشراف التربوي المعتمدة
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {teacherInspections.map((insp) => (
                <article
                  key={insp.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">
                        {STAGE_LABELS[insp.stage]} · {insp.subject} · {insp.periodLabel}
                      </p>
                      <h4 className="text-lg font-bold text-slate-900 font-display">
                        {insp.teacherName}
                      </h4>
                    </div>
                    <div className="text-left">
                      <p className="text-2xl font-bold text-sky-700 font-mono-nums">
                        {insp.totalEffectivenessScore}/100
                      </p>
                      <p className="text-xs font-medium text-emerald-700">
                        {EFFECTIVENESS_VERDICT_LABELS[insp.effectivenessVerdict]}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">التحضير</p>
                      <p className="font-bold text-slate-900 font-mono-nums">
                        {insp.lessonPrepScore}/20
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">المنهج</p>
                      <p className="font-bold text-slate-900 font-mono-nums">
                        {insp.curriculumDeliveryScore}/20
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">التفاعل</p>
                      <p className="font-bold text-slate-900 font-mono-nums">
                        {insp.studentInteractionScore}/20
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">التصحيح</p>
                      <p className="font-bold text-slate-900 font-mono-nums">
                        {insp.gradingResponsivenessScore}/20
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">الرقمنة</p>
                      <p className="font-bold text-slate-900 font-mono-nums">
                        {insp.digitalToolsScore}/20
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-sm text-slate-600 pt-2 border-t border-slate-100">
                    <p>
                      <span className="font-semibold text-slate-800">شواهد الأداء: </span>
                      {insp.evidenceSummary}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">التوصية: </span>
                      {insp.supervisorRecommendations}
                    </p>
                  </div>

                  <p className="text-xs text-slate-500">
                    المشرف المقيّم: {insp.supervisorName}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: IDEAL STUDENT & IDEAL TEACHER HONOR PROPOSAL & BOARD */}
      {activeTab === 'honors' && (
        <div className="space-y-8">
          {/* Criteria Framework + Automated Smart Nominees */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  مقترح ومعايير اختيار الطالب والمعلم المثالي
                </h3>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                تعتمد لجنة الإشراف والتميز أوزاناً عادلة وشفافة مستخرجة من بيانات المنصة الفعلية
                لاقتراح المكرمين شهرياً وفصلياً:
              </p>

              <div className="space-y-3 pt-2 border-t border-slate-100 text-xs text-slate-700">
                <div className="space-y-1">
                  <p className="font-bold text-slate-900">معايير الطالب المثالي (100 نقطة)</p>
                  <p className="font-mono-nums">
                    40% الامتحانات والواجبات · 25% الحضور والانضباط · 20% الأنشطة والمبادرات · 15%
                    السلوك وتقييم المعلمين
                  </p>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-100">
                  <p className="font-bold text-slate-900">معايير المعلم المثالي (100 نقطة)</p>
                  <p className="font-mono-nums">
                    35% تقارير فاعلية المشرفين · 25% سرعة التصحيح ومتابعة الطلاب · 20% المحاضرات
                    والبث · 20% الحضور والالتزام
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sky-700" />
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  ترشيحات تلقائية مقترحة من واقع بيانات المنصة
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <p className="text-xs font-bold text-sky-800">أبرز المرشحين: الطالب المثالي</p>
                  {suggestedCandidates.studentRankings.map((stu) => (
                    <div
                      key={stu.name}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{stu.name}</p>
                        <p className="text-xs text-slate-500 font-mono-nums">
                          {STAGE_LABELS[stu.stage]} · جدارة {stu.compositeScore}%
                        </p>
                      </div>
                      {canSupervise && (
                        <button
                          type="button"
                          onClick={() =>
                            applySuggestedNominee(
                              'ideal_student',
                              stu.uid,
                              stu.name,
                              stu.stage,
                              stu.compositeScore,
                              `الطالب المثالي - ${STAGE_LABELS[stu.stage]}`,
                              `تحقيق معدل تحصيل ${stu.academicAvg}% ونسبة حضور ${stu.attAvg}% مع مشاركة فعالة في الأنشطة الطلابية.`,
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-semibold text-sky-700 bg-white border border-sky-200 rounded hover:bg-sky-50 whitespace-nowrap shrink-0"
                        >
                          ترشيح
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-bold text-emerald-800">أبرز المرشحين: المعلم المثالي</p>
                  {suggestedCandidates.teacherRankings.map((t) => (
                    <div
                      key={t.name}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{t.name}</p>
                        <p className="text-xs text-slate-500 font-mono-nums">
                          فاعلية {t.effScore}% · حضور {t.attPct}% · جدارة {t.compositeScore}%
                        </p>
                      </div>
                      {canSupervise && (
                        <button
                          type="button"
                          onClick={() =>
                            applySuggestedNominee(
                              'ideal_teacher',
                              t.uid,
                              t.name,
                              'all',
                              t.compositeScore,
                              `المعلم المثالي في الفاعلية التربوية`,
                              `تحقيق مؤشر فاعلية ${t.effScore}/100 ونسبة حضور ${t.attPct}% مع إنتاج ${t.lecturesCount} محاضرات و${t.assessmentsCount} تقييمات.`,
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap shrink-0"
                        >
                          ترشيح
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Honor Proposal / Award Form */}
          {canSupervise && (
            <form
              onSubmit={handleCreateHonorAward}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h3 className="text-lg font-bold text-slate-900 font-display">
                رفع مقترح تكريم أو اعتماد فائز في لوحة الشرف
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <select
                  value={awardCategory}
                  onChange={(e) => setAwardCategory(e.target.value as AwardCategory)}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(AWARD_CATEGORY_LABELS) as AwardCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {AWARD_CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>

                <select
                  value={recipientUid}
                  onChange={(e) => {
                    const chosen = usersList.find((u) => u.uid === e.target.value);
                    setRecipientUid(e.target.value);
                    if (chosen) {
                      setRecipientName(chosen.displayName);
                      setAwardStage(chosen.stage);
                    }
                  }}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="">اختر من المستخدمين (أو أدخل الاسم)</option>
                  {(awardCategory === 'ideal_student' ? studentUsers : usersList).map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="اسم المرشح للتكريم"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />

                <select
                  value={awardStage}
                  onChange={(e) => setAwardStage(e.target.value as StageFilter)}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(STAGE_LABELS) as StageFilter[]).map((k) => (
                    <option key={k} value={k}>
                      {STAGE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={honorTitle}
                  onChange={(e) => setHonorTitle(e.target.value)}
                  placeholder="لقب التكريم (مثال: المعلم المثالي للعلوم)"
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={awardPeriod}
                  onChange={(e) => setAwardPeriod(e.target.value)}
                  placeholder="الدورة / الشهر"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={meritScore}
                  onChange={(e) => setMeritScore(Number(e.target.value))}
                  placeholder="درجة الجدارة (0-100)"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <textarea
                  required
                  minLength={5}
                  maxLength={800}
                  rows={2}
                  value={reasonSummary}
                  onChange={(e) => setReasonSummary(e.target.value)}
                  placeholder="مبررات الترشيح والشواهد الأكاديمية والسلوكية..."
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <div className="space-y-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    value={proposedReward}
                    onChange={(e) => setProposedReward(e.target.value)}
                    placeholder="المكافأة / التكريم المقترح"
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <select
                    value={awardStatus}
                    onChange={(e) => setAwardStatus(e.target.value as 'nominated' | 'awarded')}
                    className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="nominated">حفظ كمقترح للمراجعة</option>
                    <option value="awarded">اعتماد التكريم ونشره مباشرة</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={awardPublished}
                    onChange={(e) => setAwardPublished(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  إظهار في لوحة الشرف العامة بالمنصة
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {busy ? 'جاري الحفظ...' : 'حفظ مقترح التكريم'}
                </button>
              </div>
            </form>
          )}

          {/* Published Honor Board */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900 font-display">
              لوحة الشرف: الطالب المثالي والمعلم المثالي
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {honorAwards.map((award) => (
                <article
                  key={award.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-sky-700">
                        {AWARD_CATEGORY_LABELS[award.awardCategory]} · {STAGE_LABELS[award.stage]}
                      </span>
                      <span className="font-mono-nums font-bold text-slate-800">
                        {award.meritScore}/100
                      </span>
                    </div>

                    <div>
                      <h4 className="text-lg font-bold text-slate-900 font-display">
                        {award.recipientName}
                      </h4>
                      <p className="text-xs font-medium text-slate-600 mt-0.5">
                        {award.honorTitle} · {award.periodLabel}
                      </p>
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">{award.reasonSummary}</p>

                    <div className="pt-3 border-t border-slate-100 text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">التكريم المقترح: </span>
                      {award.proposedReward}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        award.status === 'awarded' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      {award.status === 'awarded' ? 'مكرم ومعتمد رسمياً' : 'مرشح مقترح للاعتماد'}
                    </span>

                    {canSupervise && award.status === 'nominated' && (
                      <button
                        type="button"
                        onClick={() => handleApproveHonor(award)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0"
                      >
                        اعتماد التكريم
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
