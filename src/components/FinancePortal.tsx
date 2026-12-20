import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Bus,
  CalendarClock,
  CheckCircle,
  Database,
  FileText,
  Printer,
  Receipt,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import { seedInitialAcademicData } from '../lib/seedCurriculum';
import { DEMO_STUDENT_PRESETS } from '../lib/studentAuth';
import {
  ACADEMIC_YEARS,
  AcademicStage,
  FINANCE_CATEGORY_LABELS,
  FinanceRecord,
  ROLE_LABELS,
  STAGE_GRADES,
  STAGE_LABELS,
  StageFilter,
  StudentAccountRecord,
  StudentFeePlan,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
} from '../types/platform';

interface FinancePortalProps {
  financeRecords: FinanceRecord[];
  studentFeePlans: StudentFeePlan[];
  usersList: UserProfile[];
  studentAccounts?: StudentAccountRecord[];
  onRefresh: () => Promise<void>;
}

interface UnifiedStudentOption {
  studentId: string;
  studentCode: string;
  displayName: string;
  stage: AcademicStage;
  gradeLevel: string;
  academicYear: string;
  sourceLabel: string;
}

const PAYMENT_METHOD_LABELS: Record<FinanceRecord['paymentMethod'], string> = {
  bank_transfer: 'تحويل بنكي',
  cash: 'نقدي',
  card: 'بطاقة مصرفية',
};

function addMonthsToDate(isoDate: string, monthsToAdd: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return isoDate;
  }
  const d = new Date(parts[0], parts[1] - 1 + monthsToAdd, parts[2]);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function FinancePortal({
  financeRecords,
  studentFeePlans,
  usersList,
  studentAccounts = [],
  onRefresh,
}: FinancePortalProps) {
  const { user, profile, isAdmin, signInWithGoogle } = useAuth();
  const canFinance = isAdmin || profile?.role === 'finance';

  const [subTab, setSubTab] = useState<'plans' | 'ledger' | 'statement'>('plans');
  const [filterType, setFilterType] = useState<'all' | 'tuition_payment' | 'expense'>('all');

  // Unified Student Directory
  const unifiedStudents = useMemo<UnifiedStudentOption[]>(() => {
    const map = new Map<string, UnifiedStudentOption>();

    for (const acc of studentAccounts) {
      const codeKey = acc.studentCode.toUpperCase();
      map.set(codeKey, {
        studentId: acc.id,
        studentCode: acc.studentCode,
        displayName: acc.displayName,
        stage: acc.stage,
        gradeLevel: acc.gradeLevel,
        academicYear: acc.academicYear,
        sourceLabel: 'كود طالب',
      });
    }

    for (const u of usersList) {
      if (u.role !== 'student') continue;
      const codeKey = u.studentCode.toUpperCase();
      if (!map.has(codeKey)) {
        const st: AcademicStage = u.stage === 'all' ? 'high' : u.stage;
        map.set(codeKey, {
          studentId: u.uid,
          studentCode: u.studentCode,
          displayName: u.displayName,
          stage: st,
          gradeLevel: u.gradeLevel || STAGE_GRADES[st][0],
          academicYear: u.academicYear || ACADEMIC_YEARS[0],
          sourceLabel: 'حساب مسجل',
        });
      }
    }

    for (const preset of DEMO_STUDENT_PRESETS) {
      const codeKey = preset.studentCode.toUpperCase();
      if (!map.has(codeKey)) {
        map.set(codeKey, {
          studentId: `student_${preset.studentCode}`,
          studentCode: preset.studentCode,
          displayName: preset.displayName,
          stage: preset.stage,
          gradeLevel: preset.gradeLevel,
          academicYear: preset.academicYear,
          sourceLabel: 'دليل طلابي',
        });
      }
    }

    for (const plan of studentFeePlans) {
      const codeKey = plan.studentCode.toUpperCase();
      if (!map.has(codeKey)) {
        map.set(codeKey, {
          studentId: plan.studentId,
          studentCode: plan.studentCode,
          displayName: plan.studentName,
          stage: plan.stage,
          gradeLevel: plan.gradeLevel,
          academicYear: plan.academicYear,
          sourceLabel: 'خطة مالية',
        });
      }
    }

    return Array.from(map.values());
  }, [studentAccounts, usersList, studentFeePlans]);

  // Fee Plan + Installments Form State
  const [selectedStudentKey, setSelectedStudentKey] = useState<string>(
    DEMO_STUDENT_PRESETS[0].studentCode,
  );
  const [planStudentName, setPlanStudentName] = useState(DEMO_STUDENT_PRESETS[0].displayName);
  const [planStudentCode, setPlanStudentCode] = useState(DEMO_STUDENT_PRESETS[0].studentCode);
  const [planStudentId, setPlanStudentId] = useState(`student_${DEMO_STUDENT_PRESETS[0].studentCode}`);
  const [planStage, setPlanStage] = useState<AcademicStage>('high');
  const [planGradeLevel, setPlanGradeLevel] = useState(STAGE_GRADES.high[2]);
  const [planAcademicYear, setPlanAcademicYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [tuitionFee, setTuitionFee] = useState(400000);
  const [transportFee, setTransportFee] = useState(120000);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [planCurrency, setPlanCurrency] = useState<'SDG' | 'SAR' | 'USD'>('SDG');
  const [installmentCount, setInstallmentCount] = useState(4);
  const [firstDueDate, setFirstDueDate] = useState('2026-09-15');
  const [firstInstallmentPaidNow, setFirstInstallmentPaidNow] = useState(true);
  const [generateInstallments, setGenerateInstallments] = useState(true);
  const [transportRoute, setTransportRoute] = useState('');
  const [planNotes, setPlanNotes] = useState('');
  const [planStageFilter, setPlanStageFilter] = useState<StageFilter>('all');
  const [planSearch, setPlanSearch] = useState('');

  // Single Ledger Record Form State
  const [recordType, setRecordType] = useState<'tuition_payment' | 'expense'>('tuition_payment');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(50000);
  const [currency, setCurrency] = useState<'SDG' | 'SAR' | 'USD'>('SDG');
  const [stage, setStage] = useState<StageFilter>('high');
  const [gradeLevel, setGradeLevel] = useState(STAGE_GRADES.high[2]);
  const [academicYear, setAcademicYear] = useState<string>(ACADEMIC_YEARS[0]);
  const [studentId, setStudentId] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [studentName, setStudentName] = useState('');
  const [dueDate, setDueDate] = useState('2026-12-20');
  const [category, setCategory] = useState<keyof typeof FINANCE_CATEGORY_LABELS>('tuition');
  const [paymentMethod, setPaymentMethod] =
    useState<FinanceRecord['paymentMethod']>('bank_transfer');
  const [status, setStatus] = useState<FinanceRecord['status']>('paid');
  const [receiptNumber, setReceiptNumber] = useState('');

  // Student Statement Explorer State
  const [statementQuery, setStatementQuery] = useState('');
  const [statementStudentCode, setStatementStudentCode] = useState<string>(
    DEMO_STUDENT_PRESETS[0].studentCode,
  );
  const [statementYearFilter, setStatementYearFilter] = useState<string>('all');

  const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const computedTotalFee = Math.max(
    0,
    Number(tuitionFee || 0) + Number(transportFee || 0) - Number(discountAmount || 0),
  );

  const installmentPreview = useMemo(() => {
    const count = Math.max(1, Math.min(12, Number(installmentCount) || 1));
    if (computedTotalFee <= 0) return [];
    const base = Math.floor(computedTotalFee / count);
    const remainder = computedTotalFee - base * count;
    return Array.from({ length: count }, (_, idx) => {
      const installmentNum = idx + 1;
      const amt = idx === count - 1 ? base + remainder : base;
      return {
        installmentNumber: installmentNum,
        amount: amt,
        dueDate: addMonthsToDate(firstDueDate, idx),
        isPaidNow: firstInstallmentPaidNow && idx === 0,
      };
    });
  }, [computedTotalFee, installmentCount, firstDueDate, firstInstallmentPaidNow]);

  const summary = useMemo(() => {
    let tuitionPaid = 0;
    let tuitionPending = 0;
    let expensesTotal = 0;
    let transportTotal = 0;

    for (const r of financeRecords) {
      if (r.recordType === 'tuition_payment') {
        if (r.status === 'paid') tuitionPaid += r.amount;
        else tuitionPending += r.amount;
        if (r.category === 'transport') transportTotal += r.amount;
      } else {
        expensesTotal += r.amount;
      }
    }
    return {
      tuitionPaid,
      tuitionPending,
      expensesTotal,
      transportTotal,
      netBalance: tuitionPaid - expensesTotal,
    };
  }, [financeRecords]);

  const visibleRecords = financeRecords.filter(
    (r) => filterType === 'all' || r.recordType === filterType,
  );

  const visibleFeePlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return studentFeePlans.filter((p) => {
      const stageOk = planStageFilter === 'all' || p.stage === planStageFilter;
      const qOk =
        !q ||
        p.studentName.toLowerCase().includes(q) ||
        p.studentCode.toLowerCase().includes(q) ||
        p.gradeLevel.toLowerCase().includes(q);
      return stageOk && qOk;
    });
  }, [studentFeePlans, planStageFilter, planSearch]);

  // Statement Resolution for selected student
  const selectedStatementStudent = useMemo(() => {
    const matchFromDirectory = unifiedStudents.find(
      (s) => s.studentCode.toUpperCase() === statementStudentCode.toUpperCase(),
    );
    if (matchFromDirectory) return matchFromDirectory;

    const matchPlan = studentFeePlans.find(
      (p) => p.studentCode.toUpperCase() === statementStudentCode.toUpperCase(),
    );
    if (matchPlan) {
      return {
        studentId: matchPlan.studentId,
        studentCode: matchPlan.studentCode,
        displayName: matchPlan.studentName,
        stage: matchPlan.stage,
        gradeLevel: matchPlan.gradeLevel,
        academicYear: matchPlan.academicYear,
        sourceLabel: 'خطة مالية',
      } satisfies UnifiedStudentOption;
    }
    return unifiedStudents[0] || null;
  }, [unifiedStudents, studentFeePlans, statementStudentCode]);

  const statementPlans = useMemo(() => {
    if (!selectedStatementStudent) return [];
    return studentFeePlans.filter((p) => {
      const sameStudent =
        p.studentCode.toUpperCase() === selectedStatementStudent.studentCode.toUpperCase() ||
        p.studentId === selectedStatementStudent.studentId;
      const yearOk =
        statementYearFilter === 'all' || p.academicYear === statementYearFilter;
      return sameStudent && yearOk;
    });
  }, [studentFeePlans, selectedStatementStudent, statementYearFilter]);

  const statementRecords = useMemo(() => {
    if (!selectedStatementStudent) return [];
    const list = financeRecords.filter((r) => {
      if (r.recordType !== 'tuition_payment') return false;
      const sameStudent =
        (r.studentCode &&
          r.studentCode.toUpperCase() === selectedStatementStudent.studentCode.toUpperCase()) ||
        (r.studentId && r.studentId === selectedStatementStudent.studentId) ||
        (r.studentName && r.studentName === selectedStatementStudent.displayName);
      const yearOk =
        statementYearFilter === 'all' || !r.academicYear || r.academicYear === statementYearFilter;
      return Boolean(sameStudent && yearOk);
    });
    return [...list].sort((a, b) => (a.installmentNumber || 999) - (b.installmentNumber || 999));
  }, [financeRecords, selectedStatementStudent, statementYearFilter]);

  const statementTotals = useMemo(() => {
    const planTuition = statementPlans.reduce((sum, p) => sum + p.tuitionFee, 0);
    const planTransport = statementPlans.reduce((sum, p) => sum + p.transportFee, 0);
    const planDiscount = statementPlans.reduce((sum, p) => sum + p.discountAmount, 0);
    const planTotal = statementPlans.reduce((sum, p) => sum + p.totalFee, 0);

    const paidSum = statementRecords
      .filter((r) => r.status === 'paid')
      .reduce((sum, r) => sum + r.amount, 0);
    const pendingSum = statementRecords
      .filter((r) => r.status !== 'paid')
      .reduce((sum, r) => sum + r.amount, 0);

    const totalRequired = planTotal > 0 ? planTotal : paidSum + pendingSum;
    const remaining = Math.max(0, totalRequired - paidSum);
    const currencyCode =
      statementPlans[0]?.currency || statementRecords[0]?.currency || 'SDG';

    return {
      planTuition,
      planTransport,
      planDiscount,
      totalRequired,
      paidSum,
      pendingSum,
      remaining,
      currencyCode,
    };
  }, [statementPlans, statementRecords]);

  const filteredStatementStudents = useMemo(() => {
    const q = statementQuery.trim().toLowerCase();
    if (!q) return unifiedStudents;
    return unifiedStudents.filter(
      (s) =>
        s.displayName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.gradeLevel.toLowerCase().includes(q),
    );
  }, [unifiedStudents, statementQuery]);

  if (!user || !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <h3 className="text-xl font-bold text-slate-900 font-display">الإدارة المالية والرسوم</h3>
        <p className="text-sm text-slate-600">
          سجّل الدخول لعرض دفعيات الرسوم الدراسية، أو إدارة الترحيل والأقساط، أو استخراج كشف حساب الطالب.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800"
        >
          تسجيل الدخول بحساب Google
        </button>
      </div>
    );
  }

  const handleSelectPlanStudent = (code: string) => {
    setSelectedStudentKey(code);
    const chosen = unifiedStudents.find(
      (s) => s.studentCode.toUpperCase() === code.toUpperCase(),
    );
    if (chosen) {
      setPlanStudentId(chosen.studentId);
      setPlanStudentCode(chosen.studentCode);
      setPlanStudentName(chosen.displayName);
      setPlanStage(chosen.stage);
      setPlanGradeLevel(chosen.gradeLevel);
      setPlanAcademicYear(chosen.academicYear);
    }
  };

  const handleSelectLedgerStudent = (code: string) => {
    const chosen = unifiedStudents.find(
      (s) => s.studentCode.toUpperCase() === code.toUpperCase(),
    );
    if (chosen) {
      setStudentId(chosen.studentId);
      setStudentCode(chosen.studentCode);
      setStudentName(chosen.displayName);
      setStage(chosen.stage);
      setGradeLevel(chosen.gradeLevel);
      setAcademicYear(chosen.academicYear);
    } else {
      setStudentId('');
      setStudentCode('');
      setStudentName('');
    }
  };

  const handleCreateFeePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canFinance || computedTotalFee <= 0) return;
    setBusy(true);
    setNotice(null);

    const safeStudentId = planStudentId.trim() || `student_${planStudentCode.trim()}`;
    const safeCode = clampText(planStudentCode.trim(), 24);
    const safeName = clampText(planStudentName.trim(), VALIDATION_LIMITS.NAME_MAX);
    const safeGrade = clampText(planGradeLevel.trim(), 60);
    const safeYear = clampText(planAcademicYear.trim(), 32);
    const safeCount = Math.max(1, Math.min(12, Number(installmentCount) || 1));

    try {
      const batch = writeBatch(db);
      const planRef = doc(collection(db, 'student_fee_plans'));
      batch.set(planRef, {
        studentId: safeStudentId,
        studentCode: safeCode,
        studentName: safeName,
        stage: planStage,
        gradeLevel: safeGrade,
        academicYear: safeYear,
        tuitionFee: Math.max(0, Number(tuitionFee || 0)),
        transportFee: Math.max(0, Number(transportFee || 0)),
        discountAmount: Math.max(0, Number(discountAmount || 0)),
        totalFee: computedTotalFee,
        currency: planCurrency,
        installmentCount: safeCount,
        ...(transportRoute.trim() ? { transportRoute: clampText(transportRoute, 100) } : {}),
        ...(planNotes.trim() ? { notes: clampText(planNotes, 400) } : {}),
        recordedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (generateInstallments) {
        for (const item of installmentPreview) {
          const recRef = doc(collection(db, 'finance_records'));
          const includesTransport = Number(transportFee || 0) > 0;
          const itemCategory: keyof typeof FINANCE_CATEGORY_LABELS =
            Number(tuitionFee || 0) === 0 && includesTransport
              ? 'transport'
              : includesTransport && safeCount > 1 && item.installmentNumber === 2
                ? 'transport'
                : 'tuition';
          const titleLabel = includesTransport
            ? `القسط ${item.installmentNumber} من ${safeCount} — الرسوم الدراسية والترحيل`
            : `القسط ${item.installmentNumber} من ${safeCount} — الرسوم الدراسية`;

          const recPrefix = item.isPaidNow ? 'RCP' : 'INS';
          const recSuffix = `${safeCode.slice(-3)}-${item.installmentNumber}${Math.floor(10 + Math.random() * 89)}`;

          batch.set(recRef, {
            recordType: 'tuition_payment',
            title: clampText(titleLabel, VALIDATION_LIMITS.TITLE_MAX),
            amount: Math.max(1, item.amount),
            currency: planCurrency,
            stage: planStage,
            gradeLevel: safeGrade,
            academicYear: safeYear,
            studentId: safeStudentId,
            studentCode: safeCode,
            studentName: safeName,
            planId: planRef.id,
            installmentNumber: item.installmentNumber,
            totalInstallments: safeCount,
            dueDate: item.dueDate,
            category: itemCategory,
            paymentMethod: 'bank_transfer',
            status: item.isPaidNow ? 'paid' : 'pending',
            receiptNumber: clampText(`${recPrefix}-${recSuffix}`, 40),
            recordedBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      setNotice(
        generateInstallments
          ? `تم ربط خطة الرسوم والترحيل للطالب (${safeName}) وتوليد ${safeCount} أقساط في السجل المالي.`
          : `تم حفظ خطة الرسوم والترحيل للطالب (${safeName}) بنجاح.`,
      );
      setStatementStudentCode(safeCode);
      setTransportRoute('');
      setPlanNotes('');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'student_fee_plans');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canFinance) return;
    setBusy(true);
    setNotice(null);
    const resolvedName = studentName.trim() || profile.displayName;
    const autoReceipt =
      receiptNumber.trim() ||
      `${recordType === 'tuition_payment' ? 'RCP' : 'EXP'}-${Math.floor(1000 + Math.random() * 9000)}`;

    try {
      await addDoc(collection(db, 'finance_records'), {
        recordType,
        title: clampText(title, VALIDATION_LIMITS.TITLE_MAX),
        amount: Math.max(1, Number(amount)),
        currency,
        stage,
        ...(gradeLevel.trim() ? { gradeLevel: clampText(gradeLevel, 60) } : {}),
        ...(academicYear.trim() ? { academicYear: clampText(academicYear, 32) } : {}),
        ...(recordType === 'tuition_payment'
          ? {
              studentId: studentId || user.uid,
              ...(studentCode.trim() ? { studentCode: clampText(studentCode, 24) } : {}),
              studentName: clampText(resolvedName, VALIDATION_LIMITS.NAME_MAX),
              ...(dueDate.trim() ? { dueDate: clampText(dueDate, 24) } : {}),
            }
          : {}),
        category,
        paymentMethod,
        status: recordType === 'expense' ? 'recorded' : status,
        receiptNumber: clampText(autoReceipt, 40),
        recordedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTitle('');
      setReceiptNumber('');
      setNotice(
        recordType === 'tuition_payment'
          ? 'تم تسجيل دفعة الرسوم الدراسية أو الترحيل في السجل المالي.'
          : 'تم قيد بند المنصرفات بنجاح.',
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'finance_records');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async (rec: FinanceRecord) => {
    if (!canFinance) return;
    try {
      const newReceipt = rec.receiptNumber.startsWith('INS-')
        ? rec.receiptNumber.replace('INS-', 'RCP-')
        : rec.receiptNumber;
      await updateDoc(doc(db, 'finance_records', rec.id), {
        status: 'paid',
        receiptNumber: clampText(newReceipt, 40),
        updatedAt: serverTimestamp(),
      });
      setNotice(`تم تأكيد سداد القيد (${rec.title}) وتحديث كشف حساب الطالب.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `finance_records/${rec.id}`);
    }
  };

  const handleUpdateUserRole = async (targetUser: UserProfile, newRole: UserRole) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });
      setNotice(`تم تحديث صلاحية ${targetUser.displayName} إلى ${ROLE_LABELS[newRole]}.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  };

  const handleSeedAcademicData = async () => {
    if (!isAdmin && profile.role !== 'teacher') return;
    setSeeding(true);
    setNotice(null);
    try {
      await seedInitialAcademicData(user.uid, profile.displayName);
      setNotice('تمت تهيئة وحفظ المناهج والخطط المالية والأقساط والقيود في قاعدة البيانات.');
      await onRefresh();
    } finally {
      setSeeding(false);
    }
  };

  const openStudentStatement = (code: string) => {
    setStatementStudentCode(code);
    setSubTab('statement');
  };

  const computePlanProgress = (plan: StudentFeePlan) => {
    const linked = financeRecords.filter(
      (r) =>
        r.recordType === 'tuition_payment' &&
        (r.planId === plan.id ||
          (r.studentCode && r.studentCode.toUpperCase() === plan.studentCode.toUpperCase()) ||
          r.studentId === plan.studentId),
    );
    const paidAmount = linked
      .filter((r) => r.status === 'paid')
      .reduce((acc, r) => acc + r.amount, 0);
    const paidInstallments = linked.filter((r) => r.status === 'paid').length;
    const remaining = Math.max(0, plan.totalFee - paidAmount);
    return { paidAmount, paidInstallments, remaining };
  };

  return (
    <div className="space-y-8">
      {/* Financial KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 print:hidden">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">إجمالي الرسوم المحصلة</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono-nums">
            {summary.tuitionPaid.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">رسوم دراسة وترحيل مسددة</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">أقساط قيد التحصيل</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 font-mono-nums">
            {summary.tuitionPending.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">مجدولة ومستحقة</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">إجمالي المنصرفات المقيدة</p>
          <p className="text-2xl font-bold text-red-700 mt-1 font-mono-nums">
            {summary.expensesTotal.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">رواتب وصيانة وتشغيل</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">خطط الطلاب النشطة</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {studentFeePlans.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">ربط مرحلة + سنة + ترحيل</p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('plans')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'plans'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarClock className="w-4 h-4 text-sky-700" />
            رسوم الدراسة والترحيل والتقسيط ({studentFeePlans.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('statement')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'statement'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-700" />
            كشف حساب الطالب
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'ledger'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4 text-slate-700" />
            دفتر القيود والمنصرفات ({financeRecords.length})
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {canFinance
            ? 'صلاحية محاسب / إدارة مالية مفعّلة'
            : 'عرض كشوفات الحساب والرسوم المرتبطة بحسابك'}
        </p>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 print:hidden">
          {notice}
        </div>
      )}

      {/* TAB 1: Student Fee Plans (Stage + Grade + Tuition + Transport + Installments) */}
      {subTab === 'plans' && (
        <div className="space-y-8">
          {canFinance && (
            <form
              onSubmit={handleCreateFeePlan}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bus className="w-5 h-5 text-sky-700" />
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 font-display">
                      ربط الطالب بالمرحلة والسنة الدراسية ورسوم الدراسة والترحيل والتقسيط
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      اختر الطالب لملء بياناته تلقائياً ثم حدد رسوم الدراسة والترحيل وعدد الأقساط.
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-nums font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-lg">
                  الصافي المطلوب: {computedTotalFee.toLocaleString()} {planCurrency}
                </span>
              </div>

              {/* Row 1: Student + Stage + Grade + Academic Year */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="lg:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    اختيار الطالب من السجل (أو بالكود)
                  </label>
                  <select
                    value={selectedStudentKey}
                    onChange={(e) => handleSelectPlanStudent(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {unifiedStudents.map((stu) => (
                      <option key={stu.studentCode} value={stu.studentCode}>
                        {stu.displayName} ({stu.studentCode}) — {stu.gradeLevel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">المرحلة الدراسية</label>
                  <select
                    value={planStage}
                    onChange={(e) => {
                      const nextStage = e.target.value as AcademicStage;
                      setPlanStage(nextStage);
                      setPlanGradeLevel(STAGE_GRADES[nextStage][0]);
                    }}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="primary">{STAGE_LABELS.primary}</option>
                    <option value="middle">{STAGE_LABELS.middle}</option>
                    <option value="high">{STAGE_LABELS.high}</option>
                    <option value="university">{STAGE_LABELS.university}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">السنة / الصف</label>
                  <select
                    value={planGradeLevel}
                    onChange={(e) => setPlanGradeLevel(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {STAGE_GRADES[planStage].map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">العام الدراسي</label>
                  <select
                    value={planAcademicYear}
                    onChange={(e) => setPlanAcademicYear(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  >
                    {ACADEMIC_YEARS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Manual Student Code/Name verify + Tuition + Transport + Discount + Currency */}
              <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">كود الطالب</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={planStudentCode}
                    onChange={(e) => setPlanStudentCode(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">اسم الطالب</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={planStudentName}
                    onChange={(e) => setPlanStudentName(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">رسوم الدراسة</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={tuitionFee}
                    onChange={(e) => setTuitionFee(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    رسوم الترحيل (اختياري)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={transportFee}
                    onChange={(e) => setTransportFee(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">الخصم / المنحة</label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">العملة</label>
                  <select
                    value={planCurrency}
                    onChange={(e) => setPlanCurrency(e.target.value as 'SDG' | 'SAR' | 'USD')}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  >
                    <option value="SDG">SDG</option>
                    <option value="SAR">SAR</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>

              {/* Row 3: Installment Scheduling + Transport Route + Notes */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    عدد الأقساط (1 - 12)
                  </label>
                  <select
                    value={installmentCount}
                    onChange={(e) => setInstallmentCount(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? 'دفعة واحدة كاملة' : `${n} أقساط شهرية / دورية`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    تاريخ استحقاق القسط الأول
                  </label>
                  <input
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    خط الترحيل المدرسي (إن وجد)
                  </label>
                  <input
                    type="text"
                    value={transportRoute}
                    onChange={(e) => setTransportRoute(e.target.value)}
                    placeholder="مثال: خط الخرطوم شرق — بري"
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">ملاحظات مالية</label>
                  <input
                    type="text"
                    value={planNotes}
                    onChange={(e) => setPlanNotes(e.target.value)}
                    placeholder="اتفاق تقسيط أو منحة تفوق"
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Installments Live Preview */}
              {installmentPreview.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-bold text-slate-800">
                      معاينة جدول التقسيط ({installmentPreview.length} أقساط · الإجمالي{' '}
                      <span className="font-mono-nums">
                        {computedTotalFee.toLocaleString()} {planCurrency}
                      </span>
                      )
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={generateInstallments}
                          onChange={(e) => setGenerateInstallments(e.target.checked)}
                          className="rounded border-slate-300 text-sky-700"
                        />
                        <span>إنشاء الأقساط تلقائياً في الدفتر</span>
                      </label>
                      {generateInstallments && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={firstInstallmentPaidNow}
                            onChange={(e) => setFirstInstallmentPaidNow(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-700"
                          />
                          <span>تأكيد سداد القسط الأول فوراً</span>
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                    {installmentPreview.map((ins) => (
                      <div
                        key={ins.installmentNumber}
                        className={`p-2.5 rounded-lg border text-xs ${
                          ins.isPaidNow
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-800'
                        }`}
                      >
                        <p className="font-semibold">قسط {ins.installmentNumber}</p>
                        <p className="font-mono-nums font-bold mt-0.5">
                          {ins.amount.toLocaleString()} {planCurrency}
                        </p>
                        <p className="font-mono-nums text-[11px] text-slate-500 mt-0.5">
                          {ins.dueDate}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy || computedTotalFee <= 0}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
              >
                {busy ? 'جاري حفظ الخطة والأقساط...' : 'اعتماد خطة الرسوم والترحيل وتوليد الأقساط'}
              </button>
            </form>
          )}

          {/* Student Fee Plans List */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  سجل ربط الطلاب بالرسوم الدراسية والترحيل والأقساط
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  اضغط على «كشف حساب الطالب» لاستعراض أو طباعة كشف الحساب الكامل في أي وقت.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder="بحث بالاسم أو الكود..."
                    className="pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <select
                  value={planStageFilter}
                  onChange={(e) => setPlanStageFilter(e.target.value as StageFilter)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(STAGE_LABELS) as StageFilter[]).map((k) => (
                    <option key={k} value={k}>
                      {STAGE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {visibleFeePlans.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                لا توجد خطط رسوم مطابقة لبحثك حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 font-medium">الطالب والكود</th>
                      <th className="py-3 font-medium">المرحلة والسنة الدراسية</th>
                      <th className="py-3 font-medium">الدراسة / الترحيل</th>
                      <th className="py-3 font-medium">الإجمالي الصافي</th>
                      <th className="py-3 font-medium">المسدد / المتبقي</th>
                      <th className="py-3 font-medium">الأقساط</th>
                      <th className="py-3 font-medium">كشف الحساب</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleFeePlans.map((plan) => {
                      const prog = computePlanProgress(plan);
                      return (
                        <tr key={plan.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5">
                            <p className="font-semibold text-slate-900">{plan.studentName}</p>
                            <p className="text-xs text-slate-500 font-mono-nums">
                              {plan.studentCode}
                            </p>
                          </td>
                          <td className="py-3.5 text-xs text-slate-700">
                            <p className="font-medium">{STAGE_LABELS[plan.stage]}</p>
                            <p className="text-slate-500">
                              {plan.gradeLevel} ·{' '}
                              <span className="font-mono-nums">{plan.academicYear}</span>
                            </p>
                          </td>
                          <td className="py-3.5 text-xs font-mono-nums text-slate-700">
                            <p>دراسة: {plan.tuitionFee.toLocaleString()}</p>
                            <p className="text-slate-500">
                              ترحيل: {plan.transportFee.toLocaleString()}
                              {plan.discountAmount > 0
                                ? ` · خصم ${plan.discountAmount.toLocaleString()}`
                                : ''}
                            </p>
                            {plan.transportRoute && (
                              <p className="text-[11px] text-sky-700 font-sans mt-0.5">
                                {plan.transportRoute}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 font-mono-nums font-bold text-slate-900">
                            {plan.totalFee.toLocaleString()} {plan.currency}
                          </td>
                          <td className="py-3.5 text-xs font-mono-nums">
                            <p className="text-emerald-700 font-semibold">
                              مسدد: {prog.paidAmount.toLocaleString()}
                            </p>
                            <p
                              className={
                                prog.remaining > 0
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700'
                              }
                            >
                              متبقي: {prog.remaining.toLocaleString()}
                            </p>
                          </td>
                          <td className="py-3.5 text-xs font-mono-nums text-slate-700">
                            {prog.paidInstallments} / {plan.installmentCount} أقساط
                          </td>
                          <td className="py-3.5">
                            <button
                              type="button"
                              onClick={() => openStudentStatement(plan.studentCode)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              كشف حساب الطالب
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: On-Demand Student Account Statement (كشف حساب الطالب في أي وقت) */}
      {subTab === 'statement' && (
        <div className="space-y-6">
          {/* Statement Student Picker & Print Controls (hidden when printing) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  استخراج كشف حساب الطالب في أي وقت
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ابحث باسم الطالب أو كوده لعرض كشف الحساب التفصيلي للرسوم والترحيل والأقساط وطباعته فوراً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Printer className="w-4 h-4" />
                طباعة كشف الحساب
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={statementQuery}
                  onChange={(e) => setStatementQuery(e.target.value)}
                  placeholder="بحث سريع باسم الطالب أو الكود..."
                  className="w-full pr-9 pl-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              <select
                value={selectedStatementStudent?.studentCode || ''}
                onChange={(e) => setStatementStudentCode(e.target.value)}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {filteredStatementStudents.map((stu) => (
                  <option key={stu.studentCode} value={stu.studentCode}>
                    {stu.displayName} ({stu.studentCode}) · {stu.gradeLevel}
                  </option>
                ))}
              </select>

              <select
                value={statementYearFilter}
                onChange={(e) => setStatementYearFilter(e.target.value)}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              >
                <option value="all">كل الأعوام الدراسية</option>
                {ACADEMIC_YEARS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Official Printable Statement Document */}
          {selectedStatementStudent ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 lg:p-8 space-y-6 print:border-slate-300">
              {/* Official Statement Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
                <div className="flex items-center gap-3">
                  <img
                    src="/assets/aistudio/logoADSnew_598ef142.png"
                    alt="شعار المنصة"
                    className="h-10 w-auto object-contain"
                  />
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 font-display">
                      كشف حساب الطالب المالي
                    </h2>
                    <p className="text-xs text-slate-500">
                      منصة مدارك التعليمية · الإدارة المالية والرسوم
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-600 space-y-1 sm:text-left font-mono-nums">
                  <p>
                    تاريخ الإصدار:{' '}
                    <span className="font-semibold text-slate-900">
                      {new Date().toISOString().slice(0, 10)}
                    </span>
                  </p>
                  <p>
                    حالة الحساب:{' '}
                    <span
                      className={`font-bold ${
                        statementTotals.remaining === 0 && statementTotals.totalRequired > 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {statementTotals.totalRequired === 0
                        ? 'بدون خطة رسوم مسجلة'
                        : statementTotals.remaining === 0
                          ? 'خالص السداد بالكامل'
                          : `متبقي ${statementTotals.remaining.toLocaleString()} ${statementTotals.currencyCode}`}
                    </span>
                  </p>
                </div>
              </div>

              {/* Student Academic & Transport Details */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <div>
                  <p className="text-slate-500">اسم الطالب</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {selectedStatementStudent.displayName}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">كود الطالب</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5 font-mono-nums">
                    {selectedStatementStudent.studentCode}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">المرحلة والسنة الدراسية</p>
                  <p className="text-sm font-semibold text-slate-900 mt-0.5">
                    {STAGE_LABELS[selectedStatementStudent.stage]} ·{' '}
                    {selectedStatementStudent.gradeLevel}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">العام الدراسي وخط الترحيل</p>
                  <p className="text-sm font-semibold text-slate-900 mt-0.5 font-mono-nums">
                    {statementPlans[0]?.academicYear || selectedStatementStudent.academicYear}
                  </p>
                  {statementPlans[0]?.transportRoute && (
                    <p className="text-[11px] text-sky-700 mt-0.5">
                      {statementPlans[0].transportRoute}
                    </p>
                  )}
                </div>
              </div>

              {/* 4 Financial Breakdown Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <p className="text-xs text-slate-500">رسوم الدراسة المقررة</p>
                  <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                    {statementTotals.planTuition.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  {statementTotals.planDiscount > 0 && (
                    <p className="text-xs text-emerald-700 mt-1 font-mono-nums">
                      خصم / منحة: -{statementTotals.planDiscount.toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <p className="text-xs text-slate-500">رسوم الترحيل والمواصلات</p>
                  <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                    {statementTotals.planTransport.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {statementPlans[0]?.installmentCount
                      ? `موزعة على ${statementPlans[0].installmentCount} أقساط`
                      : 'حسب الخطة'}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
                  <p className="text-xs text-emerald-800">إجمالي المبالغ المسددة</p>
                  <p className="text-xl font-bold text-emerald-700 mt-1 font-mono-nums">
                    {statementTotals.paidSum.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-emerald-700 mt-1">
                    إيصالات مؤكدة السداد
                  </p>
                </div>

                <div
                  className={`p-4 rounded-xl border ${
                    statementTotals.remaining > 0
                      ? 'border-amber-200 bg-amber-50/60'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <p className="text-xs text-slate-600">الرصيد المتبقي للسداد</p>
                  <p
                    className={`text-xl font-bold mt-1 font-mono-nums ${
                      statementTotals.remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                    }`}
                  >
                    {statementTotals.remaining.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 font-mono-nums">
                    من إجمالي {statementTotals.totalRequired.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Statement Table */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900 font-display">
                  تفاصيل الأقساط والدفعات المالية
                </h4>

                {statementRecords.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                    لا توجد أقساط أو إيصالات دفع مسجلة لهذا الطالب في النطاق المختار.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-right border border-slate-200 rounded-lg">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-3 px-3 font-medium">القسط</th>
                          <th className="py-3 px-3 font-medium">تاريخ الاستحقاق</th>
                          <th className="py-3 px-3 font-medium">البيان والبند</th>
                          <th className="py-3 px-3 font-medium">رقم الإيصال</th>
                          <th className="py-3 px-3 font-medium">الوسيلة</th>
                          <th className="py-3 px-3 font-medium">المبلغ</th>
                          <th className="py-3 px-3 font-medium">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {statementRecords.map((rec, idx) => (
                          <tr key={rec.id}>
                            <td className="py-3 px-3 font-mono-nums text-xs text-slate-700">
                              {rec.installmentNumber
                                ? `${rec.installmentNumber} / ${rec.totalInstallments || statementPlans[0]?.installmentCount || rec.installmentNumber}`
                                : idx + 1}
                            </td>
                            <td className="py-3 px-3 font-mono-nums text-xs text-slate-600">
                              {rec.dueDate || '—'}
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-medium text-slate-900">{rec.title}</p>
                              <p className="text-xs text-slate-500">
                                {FINANCE_CATEGORY_LABELS[rec.category]}
                              </p>
                            </td>
                            <td className="py-3 px-3 font-mono-nums text-xs text-slate-700">
                              {rec.receiptNumber}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              {PAYMENT_METHOD_LABELS[rec.paymentMethod]}
                            </td>
                            <td className="py-3 px-3 font-mono-nums font-bold text-slate-900">
                              {rec.amount.toLocaleString()} {rec.currency}
                            </td>
                            <td className="py-3 px-3 text-xs">
                              {rec.status === 'paid' ? (
                                <span className="text-emerald-700 font-semibold">مسدد</span>
                              ) : canFinance ? (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(rec)}
                                  className="print:hidden inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  سداد القسط الآن
                                </button>
                              ) : (
                                <span className="text-amber-700 font-medium">مستحق السداد</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                        <tr>
                          <td colSpan={5} className="py-3 px-3">
                            ملخص الرصيد النهائي للطالب ({selectedStatementStudent.displayName})
                          </td>
                          <td colSpan={2} className="py-3 px-3 font-mono-nums">
                            المطلوب: {statementTotals.totalRequired.toLocaleString()} · المسدد:{' '}
                            <span className="text-emerald-700">
                              {statementTotals.paidSum.toLocaleString()}
                            </span>{' '}
                            · المتبقي:{' '}
                            <span
                              className={
                                statementTotals.remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                              }
                            >
                              {statementTotals.remaining.toLocaleString()}{' '}
                              {statementTotals.currencyCode}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              اختر طالباً لعرض كشف حسابه المالي.
            </div>
          )}
        </div>
      )}

      {/* TAB 3: General Ledger & Direct Entries */}
      {subTab === 'ledger' && (
        <div className="space-y-8">
          {canFinance && (
            <form
              onSubmit={handleCreateRecord}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-sky-700" />
                  <h3 className="text-lg font-bold text-slate-900 font-display">
                    تسجيل دفعية مباشرة أو قيد منصرفات
                  </h3>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setRecordType('tuition_payment');
                      setCategory('tuition');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                      recordType === 'tuition_payment'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    دفعية رسوم / ترحيل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRecordType('expense');
                      setCategory('salaries');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                      recordType === 'expense'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    قيد منصرفات
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    recordType === 'tuition_payment'
                      ? 'بيان الرسوم (مثال: رسوم الترحيل لشهر يناير)'
                      : 'بيان المنصرف (مثال: فاتورة إنترنت المعمل)'
                  }
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  placeholder="المبلغ"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'SDG' | 'SAR' | 'USD')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                >
                  <option value="SDG">جنيه سوداني (SDG)</option>
                  <option value="SAR">ريال سعودي (SAR)</option>
                  <option value="USD">دولار (USD)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as keyof typeof FINANCE_CATEGORY_LABELS)
                  }
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(
                    Object.keys(FINANCE_CATEGORY_LABELS) as (keyof typeof FINANCE_CATEGORY_LABELS)[]
                  ).map((k) => (
                    <option key={k} value={k}>
                      {FINANCE_CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>

                <select
                  value={stage}
                  onChange={(e) => {
                    const next = e.target.value as StageFilter;
                    setStage(next);
                    if (next !== 'all') setGradeLevel(STAGE_GRADES[next][0]);
                  }}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(STAGE_LABELS) as StageFilter[]).map((k) => (
                    <option key={k} value={k}>
                      {STAGE_LABELS[k]}
                    </option>
                  ))}
                </select>

                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as FinanceRecord['paymentMethod'])
                  }
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="bank_transfer">تحويل بنكي</option>
                  <option value="cash">نقدي</option>
                  <option value="card">بطاقة مصرفية</option>
                </select>

                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="رقم الإيصال / السند (تلقائي إن ترك)"
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
              </div>

              {recordType === 'tuition_payment' && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <select
                    value={studentCode}
                    onChange={(e) => handleSelectLedgerStudent(e.target.value)}
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="">ربط بطالب مسجل</option>
                    {unifiedStudents.map((stu) => (
                      <option key={stu.studentCode} value={stu.studentCode}>
                        {stu.displayName} ({stu.studentCode})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="اسم الطالب"
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'paid' | 'pending')}
                    className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="paid">مدفوعة ومستلمة</option>
                    <option value="pending">معلقة / قيد السداد</option>
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
              >
                {recordType === 'tuition_payment' ? 'حفظ إيصال الرسوم' : 'اعتماد قيد المنصرف'}
              </button>
            </form>
          )}

          {/* Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                دفتر القيود المالية والرسوم
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    filterType === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  الكل
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('tuition_payment')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    filterType === 'tuition_payment'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  دفعيات الرسوم والترحيل
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('expense')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    filterType === 'expense'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  المنصرفات
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 font-medium">النوع والبيان</th>
                    <th className="py-3 font-medium">البند / المرحلة والسنة</th>
                    <th className="py-3 font-medium">رقم الإيصال</th>
                    <th className="py-3 font-medium">الوسيلة</th>
                    <th className="py-3 font-medium">المبلغ</th>
                    <th className="py-3 font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3">
                        <p className="font-semibold text-slate-900">{rec.title}</p>
                        {rec.studentName && (
                          <p className="text-xs text-slate-500">
                            الطالب: {rec.studentName}
                            {rec.studentCode ? ` (${rec.studentCode})` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        <p>
                          {FINANCE_CATEGORY_LABELS[rec.category]} · {STAGE_LABELS[rec.stage]}
                        </p>
                        {(rec.gradeLevel || rec.academicYear) && (
                          <p className="text-slate-400 mt-0.5">
                            {rec.gradeLevel || ''}{' '}
                            {rec.academicYear ? `· ${rec.academicYear}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 font-mono-nums text-xs text-slate-700">
                        <p>{rec.receiptNumber}</p>
                        {rec.dueDate && (
                          <p className="text-[11px] text-slate-400">استحقاق: {rec.dueDate}</p>
                        )}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {PAYMENT_METHOD_LABELS[rec.paymentMethod]}
                      </td>
                      <td
                        className={`py-3 font-mono-nums font-bold ${
                          rec.recordType === 'tuition_payment' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {rec.recordType === 'tuition_payment' ? '+' : '-'}
                        {rec.amount.toLocaleString()} {rec.currency}
                      </td>
                      <td className="py-3 text-xs">
                        {rec.status === 'pending' && canFinance ? (
                          <button
                            type="button"
                            onClick={() => handleMarkPaid(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            تأكيد السداد
                          </button>
                        ) : (
                          <span
                            className={
                              rec.status === 'paid'
                                ? 'text-emerald-700 font-medium'
                                : rec.status === 'pending'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-slate-700 font-medium'
                            }
                          >
                            {rec.status === 'paid'
                              ? 'مدفوعة'
                              : rec.status === 'pending'
                                ? 'معلقة'
                                : 'مقيدة'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Admin Tools: Data Seeding & Role Management */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-sky-700" />
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  إدارة الصلاحيات وتهيئة قاعدة البيانات
                </h3>
                <p className="text-xs text-slate-500">
                  تعيين أدوار المعلمين والمحاسبين وأولياء الأمور وتهيئة المناهج والخطط المالية.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedAcademicData}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'جاري التهيئة...' : 'حفظ البيانات الأكاديمية والمالية في Firestore'}
            </button>
          </div>

          {usersList.length > 0 && (
            <div className="divide-y divide-slate-100">
              {usersList.map((u) => (
                <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                    <p className="text-xs text-slate-500 font-mono-nums">
                      {u.studentCode} · {STAGE_LABELS[u.stage]}
                    </p>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => handleUpdateUserRole(u, e.target.value as UserRole)}
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {ROLE_LABELS[roleKey]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
