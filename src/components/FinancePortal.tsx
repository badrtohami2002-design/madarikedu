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
import { useLanguage } from '../context/LanguageContext';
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

const PAYMENT_METHOD_LABELS_AR: Record<FinanceRecord['paymentMethod'], string> = {
  bank_transfer: 'تحويل بنكي',
  cash: 'نقدي',
  card: 'بطاقة مصرفية',
};

const PAYMENT_METHOD_LABELS_EN: Record<FinanceRecord['paymentMethod'], string> = {
  bank_transfer: 'Bank Transfer',
  cash: 'Cash',
  card: 'Card',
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
  const { isEn, tr, stageLabel, gradeLabel, roleLabel, financeCategoryLabel } = useLanguage();
  const paymentMethodLabel = (m: FinanceRecord['paymentMethod']) =>
    isEn ? PAYMENT_METHOD_LABELS_EN[m] : PAYMENT_METHOD_LABELS_AR[m];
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
        <h3 className="text-xl font-bold text-slate-900 font-display">
          {tr('الإدارة المالية والرسوم', 'Finance & Tuition Management')}
        </h3>
        <p className="text-sm text-slate-600">
          {tr(
            'سجّل الدخول لعرض دفعيات الرسوم الدراسية، أو إدارة الترحيل والأقساط، أو استخراج كشف حساب الطالب.',
            'Sign in to view tuition payments, manage transport and installments, or print student account statements.',
          )}
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800"
        >
          {tr('تسجيل الدخول بحساب Google', 'Sign In with Google')}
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
          ? isEn
            ? `Linked fee & transport plan for (${safeName}) and generated ${safeCount} installments.`
            : `تم ربط خطة الرسوم والترحيل للطالب (${safeName}) وتوليد ${safeCount} أقساط في السجل المالي.`
          : isEn
            ? `Saved fee & transport plan for (${safeName}).`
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
          ? tr(
              'تم تسجيل دفعة الرسوم الدراسية أو الترحيل في السجل المالي.',
              'Tuition or transport payment recorded in the ledger.',
            )
          : tr('تم قيد بند المنصرفات بنجاح.', 'Expense entry recorded successfully.'),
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
      setNotice(
        isEn
          ? `Payment confirmed for (${rec.title}) and student statement updated.`
          : `تم تأكيد سداد القيد (${rec.title}) وتحديث كشف حساب الطالب.`,
      );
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
      setNotice(
        isEn
          ? `Updated role for ${targetUser.displayName} to ${roleLabel(newRole)}.`
          : `تم تحديث صلاحية ${targetUser.displayName} إلى ${roleLabel(newRole)}.`,
      );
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
      setNotice(
        tr(
          'تمت تهيئة وحفظ المناهج والخطط المالية والأقساط والقيود في قاعدة البيانات.',
          'Initial curricula, fee plans, installments, and ledger entries saved to Firestore.',
        ),
      );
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
          <p className="text-xs text-slate-500">
            {tr('إجمالي الرسوم المحصلة', 'Total Fees Collected')}
          </p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono-nums">
            {summary.tuitionPaid.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('رسوم دراسة وترحيل مسددة', 'Paid tuition & transport')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">
            {tr('أقساط قيد التحصيل', 'Pending Installments')}
          </p>
          <p className="text-2xl font-bold text-amber-700 mt-1 font-mono-nums">
            {summary.tuitionPending.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('مجدولة ومستحقة', 'Scheduled & due')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">
            {tr('إجمالي المنصرفات المقيدة', 'Recorded Expenses')}
          </p>
          <p className="text-2xl font-bold text-red-700 mt-1 font-mono-nums">
            {summary.expensesTotal.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('رواتب وصيانة وتشغيل', 'Salaries, maintenance & ops')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">
            {tr('خطط الطلاب النشطة', 'Active Student Plans')}
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono-nums">
            {studentFeePlans.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {tr('ربط مرحلة + سنة + ترحيل', 'Stage + Grade + Transport')}
          </p>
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
            {isEn
              ? `Tuition, Transport & Installments (${studentFeePlans.length})`
              : `رسوم الدراسة والترحيل والتقسيط (${studentFeePlans.length})`}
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
            {tr('كشف حساب الطالب', 'Student Statement')}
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
            {isEn
              ? `General Ledger (${financeRecords.length})`
              : `دفتر القيود والمنصرفات (${financeRecords.length})`}
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {canFinance
            ? tr('صلاحية محاسب / إدارة مالية مفعّلة', 'Finance / Accountant permissions active')
            : tr(
                'عرض كشوفات الحساب والرسوم المرتبطة بحسابك',
                'Viewing statements and fees linked to your account',
              )}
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
                      {tr(
                        'ربط الطالب بالمرحلة والسنة الدراسية ورسوم الدراسة والترحيل والتقسيط',
                        'Link Student Fee Plan, Transport & Installments',
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {tr(
                        'اختر الطالب لملء بياناته تلقائياً ثم حدد رسوم الدراسة والترحيل وعدد الأقساط.',
                        'Select a student to autofill details, then configure tuition, transport, and installments.',
                      )}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-nums font-bold text-sky-800 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-lg">
                  {tr('الصافي المطلوب:', 'Net Due:')} {computedTotalFee.toLocaleString()}{' '}
                  {planCurrency}
                </span>
              </div>

              {/* Row 1: Student + Stage + Grade + Academic Year */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="lg:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('اختيار الطالب من السجل (أو بالكود)', 'Select Student (or by code)')}
                  </label>
                  <select
                    value={selectedStudentKey}
                    onChange={(e) => handleSelectPlanStudent(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {unifiedStudents.map((stu) => (
                      <option key={stu.studentCode} value={stu.studentCode}>
                        {stu.displayName} ({stu.studentCode}) — {gradeLabel(stu.gradeLevel)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('المرحلة الدراسية', 'Academic Stage')}
                  </label>
                  <select
                    value={planStage}
                    onChange={(e) => {
                      const nextStage = e.target.value as AcademicStage;
                      setPlanStage(nextStage);
                      setPlanGradeLevel(STAGE_GRADES[nextStage][0]);
                    }}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="primary">{stageLabel('primary')}</option>
                    <option value="middle">{stageLabel('middle')}</option>
                    <option value="high">{stageLabel('high')}</option>
                    <option value="university">{stageLabel('university')}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('السنة / الصف', 'Grade / Year')}
                  </label>
                  <select
                    value={planGradeLevel}
                    onChange={(e) => setPlanGradeLevel(e.target.value)}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {STAGE_GRADES[planStage].map((g) => (
                      <option key={g} value={g}>
                        {gradeLabel(g)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('العام الدراسي', 'Academic Year')}
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('كود الطالب', 'Student Code')}
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('اسم الطالب', 'Student Name')}
                  </label>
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
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('رسوم الدراسة', 'Tuition Fee')}
                  </label>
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
                    {tr('رسوم الترحيل (اختياري)', 'Transport Fee (optional)')}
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
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('الخصم / المنحة', 'Discount / Aid')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('العملة', 'Currency')}
                  </label>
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
                    {tr('عدد الأقساط (1 - 12)', 'Installments (1 - 12)')}
                  </label>
                  <select
                    value={installmentCount}
                    onChange={(e) => setInstallmentCount(Number(e.target.value))}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        {n === 1
                          ? tr('دفعة واحدة كاملة', 'Single full payment')
                          : isEn
                            ? `${n} installments`
                            : `${n} أقساط شهرية / دورية`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('تاريخ استحقاق القسط الأول', 'First Due Date')}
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
                    {tr('خط الترحيل المدرسي (إن وجد)', 'Bus Route (optional)')}
                  </label>
                  <input
                    type="text"
                    value={transportRoute}
                    onChange={(e) => setTransportRoute(e.target.value)}
                    placeholder={tr('مثال: خط الخرطوم شرق — بري', 'e.g., East Route — Burri')}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    {tr('ملاحظات مالية', 'Financial Notes')}
                  </label>
                  <input
                    type="text"
                    value={planNotes}
                    onChange={(e) => setPlanNotes(e.target.value)}
                    placeholder={tr('اتفاق تقسيط أو منحة تفوق', 'Installment plan or scholarship')}
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Installments Live Preview */}
              {installmentPreview.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-bold text-slate-800">
                      {isEn
                        ? `Installment Preview (${installmentPreview.length} installments · Total `
                        : `معاينة جدول التقسيط (${installmentPreview.length} أقساط · الإجمالي `}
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
                        <span>
                          {tr(
                            'إنشاء الأقساط تلقائياً في الدفتر',
                            'Auto-generate installments in ledger',
                          )}
                        </span>
                      </label>
                      {generateInstallments && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={firstInstallmentPaidNow}
                            onChange={(e) => setFirstInstallmentPaidNow(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-700"
                          />
                          <span>
                            {tr('تأكيد سداد القسط الأول فوراً', 'Mark 1st installment paid now')}
                          </span>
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
                        <p className="font-semibold">
                          {isEn ? `Installment ${ins.installmentNumber}` : `قسط ${ins.installmentNumber}`}
                        </p>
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
                {busy
                  ? tr('جاري حفظ الخطة والأقساط...', 'Saving plan & installments...')
                  : tr(
                      'اعتماد خطة الرسوم والترحيل وتوليد الأقساط',
                      'Approve Plan & Generate Installments',
                    )}
              </button>
            </form>
          )}

          {/* Student Fee Plans List */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  {tr(
                    'سجل ربط الطلاب بالرسوم الدراسية والترحيل والأقساط',
                    'Student Fee Plans & Transport Registry',
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'اضغط على «كشف حساب الطالب» لاستعراض أو طباعة كشف الحساب الكامل في أي وقت.',
                    'Click "Student Statement" to view or print the complete account statement anytime.',
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search
                    className={`w-4 h-4 text-slate-400 absolute ${isEn ? 'left-3' : 'right-3'} top-1/2 -translate-y-1/2`}
                  />
                  <input
                    type="text"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder={tr('بحث بالاسم أو الكود...', 'Search name or code...')}
                    className={`${isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'} py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg`}
                  />
                </div>
                <select
                  value={planStageFilter}
                  onChange={(e) => setPlanStageFilter(e.target.value as StageFilter)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {(Object.keys(STAGE_LABELS) as StageFilter[]).map((k) => (
                    <option key={k} value={k}>
                      {stageLabel(k)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {visibleFeePlans.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                {tr(
                  'لا توجد خطط رسوم مطابقة لبحثك حالياً.',
                  'No fee plans match your search.',
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className={`w-full text-sm ${isEn ? 'text-left' : 'text-right'}`}>
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 font-medium">{tr('الطالب والكود', 'Student & Code')}</th>
                      <th className="py-3 font-medium">
                        {tr('المرحلة والسنة الدراسية', 'Stage & Grade')}
                      </th>
                      <th className="py-3 font-medium">
                        {tr('الدراسة / الترحيل', 'Tuition / Transport')}
                      </th>
                      <th className="py-3 font-medium">{tr('الإجمالي الصافي', 'Net Total')}</th>
                      <th className="py-3 font-medium">
                        {tr('المسدد / المتبقي', 'Paid / Remaining')}
                      </th>
                      <th className="py-3 font-medium">{tr('الأقساط', 'Installments')}</th>
                      <th className="py-3 font-medium">{tr('كشف الحساب', 'Statement')}</th>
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
                            <p className="font-medium">{stageLabel(plan.stage)}</p>
                            <p className="text-slate-500">
                              {gradeLabel(plan.gradeLevel)} ·{' '}
                              <span className="font-mono-nums">{plan.academicYear}</span>
                            </p>
                          </td>
                          <td className="py-3.5 text-xs font-mono-nums text-slate-700">
                            <p>
                              {tr('دراسة:', 'Tuition:')} {plan.tuitionFee.toLocaleString()}
                            </p>
                            <p className="text-slate-500">
                              {tr('ترحيل:', 'Transport:')} {plan.transportFee.toLocaleString()}
                              {plan.discountAmount > 0
                                ? ` · ${tr('خصم', 'Discount')} ${plan.discountAmount.toLocaleString()}`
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
                              {tr('مسدد:', 'Paid:')} {prog.paidAmount.toLocaleString()}
                            </p>
                            <p
                              className={
                                prog.remaining > 0
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700'
                              }
                            >
                              {tr('متبقي:', 'Due:')} {prog.remaining.toLocaleString()}
                            </p>
                          </td>
                          <td className="py-3.5 text-xs font-mono-nums text-slate-700">
                            {isEn
                              ? `${prog.paidInstallments} / ${plan.installmentCount} paid`
                              : `${prog.paidInstallments} / ${plan.installmentCount} أقساط`}
                          </td>
                          <td className="py-3.5">
                            <button
                              type="button"
                              onClick={() => openStudentStatement(plan.studentCode)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {tr('كشف حساب الطالب', 'Student Statement')}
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

      {/* TAB 2: On-Demand Student Account Statement */}
      {subTab === 'statement' && (
        <div className="space-y-6">
          {/* Statement Student Picker & Print Controls (hidden when printing) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-display">
                  {tr(
                    'استخراج كشف حساب الطالب في أي وقت',
                    'Generate Student Account Statement Anytime'
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {tr(
                    'ابحث باسم الطالب أو كوده لعرض كشف الحساب التفصيلي للرسوم والترحيل والأقساط وطباعته فوراً.',
                    'Search by student name or code to view and print the itemized tuition, transport, and installment statement.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Printer className="w-4 h-4" />
                {tr('طباعة كشف الحساب', 'Print Statement')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="relative">
                <Search
                  className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
                    isEn ? 'left-3' : 'right-3'
                  }`}
                />
                <input
                  type="text"
                  value={statementQuery}
                  onChange={(e) => setStatementQuery(e.target.value)}
                  placeholder={tr(
                    'بحث سريع باسم الطالب أو الكود...',
                    'Quick search by student name or code...'
                  )}
                  className={`w-full py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg ${
                    isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
                  }`}
                />
              </div>

              <select
                value={selectedStatementStudent?.studentCode || ''}
                onChange={(e) => setStatementStudentCode(e.target.value)}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {filteredStatementStudents.map((stu) => (
                  <option key={stu.studentCode} value={stu.studentCode}>
                    {stu.displayName} ({stu.studentCode}) · {gradeLabel(stu.gradeLevel)}
                  </option>
                ))}
              </select>

              <select
                value={statementYearFilter}
                onChange={(e) => setStatementYearFilter(e.target.value)}
                className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
              >
                <option value="all">{tr('كل الأعوام الدراسية', 'All Academic Years')}</option>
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
                    alt={tr('شعار المنصة', 'Platform Logo')}
                    className="h-10 w-auto object-contain"
                  />
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 font-display">
                      {tr('كشف حساب الطالب المالي', 'Student Financial Account Statement')}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {tr(
                        'منصة مدارك التعليمية · الإدارة المالية والرسوم',
                        'Madarik Educational Platform · Finance & Tuition Office'
                      )}
                    </p>
                  </div>
                </div>

                <div
                  className={`text-xs text-slate-600 space-y-1 font-mono-nums ${
                    isEn ? 'sm:text-right' : 'sm:text-left'
                  }`}
                >
                  <p>
                    {tr('تاريخ الإصدار:', 'Issue Date:')}{' '}
                    <span className="font-semibold text-slate-900">
                      {new Date().toISOString().slice(0, 10)}
                    </span>
                  </p>
                  <p>
                    {tr('حالة الحساب:', 'Account Status:')}{' '}
                    <span
                      className={`font-bold ${
                        statementTotals.remaining === 0 && statementTotals.totalRequired > 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {statementTotals.totalRequired === 0
                        ? tr('بدون خطة رسوم مسجلة', 'No fee plan assigned')
                        : statementTotals.remaining === 0
                          ? tr('خالص السداد بالكامل', 'Paid in full')
                          : tr(
                              `متبقي ${statementTotals.remaining.toLocaleString()} ${statementTotals.currencyCode}`,
                              `Due ${statementTotals.remaining.toLocaleString()} ${statementTotals.currencyCode}`
                            )}
                    </span>
                  </p>
                </div>
              </div>

              {/* Student Academic & Transport Details */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                <div>
                  <p className="text-slate-500">{tr('اسم الطالب', 'Student Name')}</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {selectedStatementStudent.displayName}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">{tr('كود الطالب', 'Student Code')}</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5 font-mono-nums">
                    {selectedStatementStudent.studentCode}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">{tr('المرحلة والسنة الدراسية', 'Stage & Grade')}</p>
                  <p className="text-sm font-semibold text-slate-900 mt-0.5">
                    {stageLabel(selectedStatementStudent.stage)} ·{' '}
                    {gradeLabel(selectedStatementStudent.gradeLevel)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">
                    {tr('العام الدراسي وخط الترحيل', 'Academic Year & Transport Route')}
                  </p>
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
                  <p className="text-xs text-slate-500">
                    {tr('رسوم الدراسة المقررة', 'Tuition Fees')}
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                    {statementTotals.planTuition.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  {statementTotals.planDiscount > 0 && (
                    <p className="text-xs text-emerald-700 mt-1 font-mono-nums">
                      {tr('خصم / منحة:', 'Discount / Grant:')} -
                      {statementTotals.planDiscount.toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <p className="text-xs text-slate-500">
                    {tr('رسوم الترحيل والمواصلات', 'Transport Fees')}
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1 font-mono-nums">
                    {statementTotals.planTransport.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {statementPlans[0]?.installmentCount
                      ? tr(
                          `موزعة على ${statementPlans[0].installmentCount} أقساط`,
                          `Split across ${statementPlans[0].installmentCount} installments`
                        )
                      : tr('حسب الخطة', 'Per plan')}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
                  <p className="text-xs text-emerald-800">
                    {tr('إجمالي المبالغ المسددة', 'Total Amount Paid')}
                  </p>
                  <p className="text-xl font-bold text-emerald-700 mt-1 font-mono-nums">
                    {statementTotals.paidSum.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-emerald-700 mt-1">
                    {tr('إيصالات مؤكدة السداد', 'Confirmed receipts')}
                  </p>
                </div>

                <div
                  className={`p-4 rounded-xl border ${
                    statementTotals.remaining > 0
                      ? 'border-amber-200 bg-amber-50/60'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <p className="text-xs text-slate-600">
                    {tr('الرصيد المتبقي للسداد', 'Remaining Balance')}
                  </p>
                  <p
                    className={`text-xl font-bold mt-1 font-mono-nums ${
                      statementTotals.remaining > 0 ? 'text-amber-800' : 'text-emerald-700'
                    }`}
                  >
                    {statementTotals.remaining.toLocaleString()} {statementTotals.currencyCode}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 font-mono-nums">
                    {tr('من إجمالي', 'of total')} {statementTotals.totalRequired.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Statement Table */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900 font-display">
                  {tr('تفاصيل الأقساط والدفعات المالية', 'Installment & Payment Details')}
                </h4>

                {statementRecords.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                    {tr(
                      'لا توجد أقساط أو إيصالات دفع مسجلة لهذا الطالب في النطاق المختار.',
                      'No installments or payment receipts recorded for this student in the selected range.'
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table
                      className={`w-full text-sm border border-slate-200 rounded-lg ${
                        isEn ? 'text-left' : 'text-right'
                      }`}
                    >
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-3 px-3 font-medium">{tr('القسط', 'Installment')}</th>
                          <th className="py-3 px-3 font-medium">
                            {tr('تاريخ الاستحقاق', 'Due Date')}
                          </th>
                          <th className="py-3 px-3 font-medium">
                            {tr('البيان والبند', 'Description & Category')}
                          </th>
                          <th className="py-3 px-3 font-medium">{tr('رقم الإيصال', 'Receipt #')}</th>
                          <th className="py-3 px-3 font-medium">{tr('الوسيلة', 'Method')}</th>
                          <th className="py-3 px-3 font-medium">{tr('المبلغ', 'Amount')}</th>
                          <th className="py-3 px-3 font-medium">{tr('الحالة', 'Status')}</th>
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
                                {financeCategoryLabel(rec.category)}
                              </p>
                            </td>
                            <td className="py-3 px-3 font-mono-nums text-xs text-slate-700">
                              {rec.receiptNumber}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              {paymentMethodLabel(rec.paymentMethod)}
                            </td>
                            <td className="py-3 px-3 font-mono-nums font-bold text-slate-900">
                              {rec.amount.toLocaleString()} {rec.currency}
                            </td>
                            <td className="py-3 px-3 text-xs">
                              {rec.status === 'paid' ? (
                                <span className="text-emerald-700 font-semibold">
                                  {tr('مسدد', 'Paid')}
                                </span>
                              ) : canFinance ? (
                                <button
                                  type="button"
                                  onClick={() => handleMarkPaid(rec)}
                                  className="print:hidden inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded hover:bg-amber-100"
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  {tr('سداد القسط الآن', 'Mark Paid Now')}
                                </button>
                              ) : (
                                <span className="text-amber-700 font-medium">
                                  {tr('مستحق السداد', 'Due')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                        <tr>
                          <td colSpan={5} className="py-3 px-3">
                            {tr(
                              `ملخص الرصيد النهائي للطالب (${selectedStatementStudent.displayName})`,
                              `Final Balance Summary (${selectedStatementStudent.displayName})`
                            )}
                          </td>
                          <td colSpan={2} className="py-3 px-3 font-mono-nums">
                            {tr('المطلوب:', 'Total:')} {statementTotals.totalRequired.toLocaleString()} ·{' '}
                            {tr('المسدد:', 'Paid:')}{' '}
                            <span className="text-emerald-700">
                              {statementTotals.paidSum.toLocaleString()}
                            </span>{' '}
                            · {tr('المتبقي:', 'Due:')}{' '}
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
              {tr('اختر طالباً لعرض كشف حسابه المالي.', 'Select a student to view their statement.')}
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
                    {tr(
                      'تسجيل دفعية مباشرة أو قيد منصرفات',
                      'Record Direct Payment or Expense Entry'
                    )}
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
                    {tr('دفعية رسوم / ترحيل', 'Tuition / Transport Payment')}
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
                    {tr('قيد منصرفات', 'Expense Entry')}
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
                      ? tr(
                          'بيان الرسوم (مثال: رسوم الترحيل لشهر يناير)',
                          'Payment description (e.g., January transport fee)'
                        )
                      : tr(
                          'بيان المنصرف (مثال: فاتورة إنترنت المعمل)',
                          'Expense description (e.g., Lab internet bill)'
                        )
                  }
                  className="md:col-span-2 p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  placeholder={tr('المبلغ', 'Amount')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                />
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as 'SDG' | 'SAR' | 'USD')}
                  className="p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums"
                >
                  <option value="SDG">{tr('جنيه سوداني (SDG)', 'Sudanese Pound (SDG)')}</option>
                  <option value="SAR">{tr('ريال سعودي (SAR)', 'Saudi Riyal (SAR)')}</option>
                  <option value="USD">{tr('دولار (USD)', 'US Dollar (USD)')}</option>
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
                      {financeCategoryLabel(k)}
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
                      {stageLabel(k)}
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
                  <option value="bank_transfer">{tr('تحويل بنكي', 'Bank Transfer')}</option>
                  <option value="cash">{tr('نقدي', 'Cash')}</option>
                  <option value="card">{tr('بطاقة مصرفية', 'Bank Card')}</option>
                </select>

                <input
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder={tr(
                    'رقم الإيصال / السند (تلقائي إن ترك)',
                    'Receipt / voucher # (auto if blank)'
                  )}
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
                    <option value="">{tr('ربط بطالب مسجل', 'Link to registered student')}</option>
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
                    placeholder={tr('اسم الطالب', 'Student Name')}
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
                    <option value="paid">{tr('مدفوعة ومستلمة', 'Paid & Received')}</option>
                    <option value="pending">{tr('معلقة / قيد السداد', 'Pending / Due')}</option>
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
              >
                {recordType === 'tuition_payment'
                  ? tr('حفظ إيصال الرسوم', 'Save Payment Receipt')
                  : tr('اعتماد قيد المنصرف', 'Post Expense Entry')}
              </button>
            </form>
          )}

          {/* Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {tr('دفتر القيود المالية والرسوم', 'General Financial Ledger')}
              </h3>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    filterType === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {tr('الكل', 'All')}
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
                  {tr('دفعيات الرسوم والترحيل', 'Tuition & Transport')}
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
                  {tr('المنصرفات', 'Expenses')}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className={`w-full text-sm ${isEn ? 'text-left' : 'text-right'}`}>
                <thead className="border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 font-medium">
                      {tr('النوع والبيان', 'Type & Description')}
                    </th>
                    <th className="py-3 font-medium">
                      {tr('البند / المرحلة والسنة', 'Category / Stage & Year')}
                    </th>
                    <th className="py-3 font-medium">{tr('رقم الإيصال', 'Receipt #')}</th>
                    <th className="py-3 font-medium">{tr('الوسيلة', 'Method')}</th>
                    <th className="py-3 font-medium">{tr('المبلغ', 'Amount')}</th>
                    <th className="py-3 font-medium">{tr('الحالة', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3">
                        <p className="font-semibold text-slate-900">{rec.title}</p>
                        {rec.studentName && (
                          <p className="text-xs text-slate-500">
                            {tr('الطالب:', 'Student:')} {rec.studentName}
                            {rec.studentCode ? ` (${rec.studentCode})` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        <p>
                          {financeCategoryLabel(rec.category)} · {stageLabel(rec.stage)}
                        </p>
                        {(rec.gradeLevel || rec.academicYear) && (
                          <p className="text-slate-400 mt-0.5">
                            {rec.gradeLevel ? gradeLabel(rec.gradeLevel) : ''}{' '}
                            {rec.academicYear ? `· ${rec.academicYear}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 font-mono-nums text-xs text-slate-700">
                        <p>{rec.receiptNumber}</p>
                        {rec.dueDate && (
                          <p className="text-[11px] text-slate-400">
                            {tr('استحقاق:', 'Due:')} {rec.dueDate}
                          </p>
                        )}
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {paymentMethodLabel(rec.paymentMethod)}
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
                            {tr('تأكيد السداد', 'Confirm Payment')}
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
                              ? tr('مدفوعة', 'Paid')
                              : rec.status === 'pending'
                                ? tr('معلقة', 'Pending')
                                : tr('مقيدة', 'Recorded')}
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
                  {tr(
                    'إدارة الصلاحيات وتهيئة قاعدة البيانات',
                    'Role Management & Database Initialization'
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {tr(
                    'تعيين أدوار المعلمين والمحاسبين وأولياء الأمور وتهيئة المناهج والخطط المالية.',
                    'Assign roles for teachers, accountants, and parents, and initialize curricula and fee plans.'
                  )}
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
              {seeding
                ? tr('جاري التهيئة...', 'Initializing...')
                : tr(
                    'حفظ البيانات الأكاديمية والمالية في Firestore',
                    'Seed Academic & Finance Data in Firestore'
                  )}
            </button>
          </div>

          {usersList.length > 0 && (
            <div className="divide-y divide-slate-100">
              {usersList.map((u) => (
                <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                    <p className="text-xs text-slate-500 font-mono-nums">
                      {u.studentCode} · {stageLabel(u.stage)}
                    </p>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => handleUpdateUserRole(u, e.target.value as UserRole)}
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {roleLabel(roleKey)}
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
