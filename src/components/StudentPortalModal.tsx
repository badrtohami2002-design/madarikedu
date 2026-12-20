import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  LogIn,
  Palette,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEMO_STUDENT_PRESETS } from '../lib/studentAuth';
import {
  INSTITUTION_AGREEMENT_LABELS,
  PartnerInstitution,
  STAGE_LABELS,
} from '../types/platform';

export type LoginModalTab = 'institution' | 'student_code' | 'google';

interface StudentPortalModalProps {
  open: boolean;
  initialTab?: LoginModalTab;
  institutions: PartnerInstitution[];
  activeInstitution: PartnerInstitution | null;
  onSelectInstitution: (partnerCode: string | null) => void;
  onOpenBrandingEditor: () => void;
  onClose: () => void;
  onStudentSuccess: () => void;
}

export function StudentPortalModal({
  open,
  initialTab = 'student_code',
  institutions,
  activeInstitution,
  onSelectInstitution,
  onOpenBrandingEditor,
  onClose,
  onStudentSuccess,
}: StudentPortalModalProps) {
  const { signInWithGoogle, signInWithStudentCode, signingIn } = useAuth();
  const [mode, setMode] = useState<LoginModalTab>(initialTab);
  const [studentCode, setStudentCode] = useState('');
  const [password, setPassword] = useState('');
  const [partnerCodeInput, setPartnerCodeInput] = useState(
    activeInstitution?.partnerCode || institutions[0]?.partnerCode || 'NILE-ACADEMY',
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setMode(initialTab);
      setErrorMsg(null);
      if (activeInstitution) {
        setPartnerCodeInput(activeInstitution.partnerCode);
      }
    }
  }, [open, initialTab, activeInstitution]);

  const matchedInstitution = useMemo(() => {
    const q = partnerCodeInput.trim().toLowerCase();
    if (!q) return activeInstitution || institutions[0] || null;
    return (
      institutions.find(
        (inst) =>
          inst.partnerCode.toLowerCase() === q || inst.name.toLowerCase().includes(q),
      ) || null
    );
  }, [institutions, partnerCodeInput, activeInstitution]);

  if (!open) return null;

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await signInWithStudentCode(studentCode, password);
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر تسجيل الدخول. تحقق من كود الطالب وكلمة المرور.');
      return;
    }
    onClose();
    onStudentSuccess();
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    await signInWithGoogle();
    onClose();
  };

  const handleActivateInstitution = (inst: PartnerInstitution, nextMode?: LoginModalTab) => {
    setErrorMsg(null);
    onSelectInstitution(inst.partnerCode);
    setPartnerCodeInput(inst.partnerCode);
    if (nextMode) {
      setMode(nextMode);
    } else {
      onClose();
    }
  };

  const displayBrand = activeInstitution || matchedInstitution;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-login-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl overflow-hidden shadow-xl max-h-[92vh] flex flex-col">
        {/* Modal Header with dynamic Institution Logo */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {activeInstitution?.logoUrl ? (
              <img
                src={activeInstitution.logoUrl}
                alt={activeInstitution.name}
                className="h-10 w-auto max-w-[140px] object-contain rounded border border-slate-200 bg-white p-0.5 shrink-0"
              />
            ) : (
              <GraduationCap className="w-6 h-6 text-sky-700 shrink-0" />
            )}
            <div className="min-w-0">
              <h2
                id="portal-login-title"
                className="text-base sm:text-lg font-bold text-slate-900 font-display truncate"
              >
                {activeInstitution
                  ? `بوابة ${activeInstitution.name}`
                  : 'بوابة الدخول إلى منصة مدارك التعليمية'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {activeInstitution
                  ? `بالشراكة مع منصة مدارك التعليمية — شركة البرجوب للحلول الرقمية (${activeInstitution.partnerCode})`
                  : 'دخول المؤسسات التربوية المتعاقدة، والطلاب، والمعلمين والإدارة'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تسجيل الدخول"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('institution');
                setErrorMsg(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'institution'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              دخول المؤسسات الشريكة
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('student_code');
                setErrorMsg(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'student_code'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              دخول الطالب بالكود
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('google');
                setErrorMsg(null);
              }}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'google'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              المعلمين والإدارة والأهل
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
              {errorMsg}
            </div>
          )}

          {/* TAB 1: Partner Educational Institution Entry & White-Label Activation */}
          {mode === 'institution' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  ابحث باسم المؤسسة التربوية أو أدخل كود التعاقد
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partnerCodeInput}
                    onChange={(e) => setPartnerCodeInput(e.target.value)}
                    placeholder="أدخل كود المؤسسة (مثال: NILE-ACADEMY) أو الاسم..."
                    className="w-full pr-9 pl-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              {/* Highlighted Institution Card with Logo */}
              {displayBrand ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {displayBrand.logoUrl ? (
                        <img
                          src={displayBrand.logoUrl}
                          alt={displayBrand.name}
                          className="h-14 w-auto max-w-[160px] object-contain rounded-lg border border-slate-200 bg-white p-1"
                        />
                      ) : (
                        <div className="h-14 w-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center">
                          <Building2 className="w-7 h-7 text-sky-700" />
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-mono-nums text-sky-700 font-semibold">
                          {displayBrand.partnerCode} ·{' '}
                          {INSTITUTION_AGREEMENT_LABELS[displayBrand.agreementStatus]}
                        </p>
                        <h3 className="text-base font-bold text-slate-900 font-display">
                          {displayBrand.name}
                        </h3>
                        {displayBrand.subtitle && (
                          <p className="text-xs text-slate-600 mt-0.5">{displayBrand.subtitle}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => handleActivateInstitution(displayBrand, 'student_code')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      دخول طلاب المؤسسة
                    </button>
                    <button
                      type="button"
                      onClick={() => handleActivateInstitution(displayBrand, 'google')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      دخول إدارة ومعلمي المؤسسة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectInstitution(displayBrand.partnerCode);
                        onClose();
                        onOpenBrandingEditor();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                      <Palette className="w-3.5 h-3.5 text-sky-700" />
                      تعديل شعار المؤسسة
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    لم يتم العثور على مؤسسة مطابقة. يمكنك إضافة مؤسسة تربوية جديدة ورفع شعارها فوراً.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBrandingEditor();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    تسجيل مؤسسة تربوية جديدة وتعديل شعارها
                  </button>
                </div>
              )}

              {/* Quick Switcher Grid for Contracted Schools */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-500">
                    المؤسسات التربوية المتعاقدة الجاهزة للدخول:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBrandingEditor();
                    }}
                    className="text-xs font-medium text-sky-700 hover:underline"
                  >
                    إدارة المؤسسات والشعارات
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {institutions.map((inst) => {
                    const isCurrent = activeInstitution?.partnerCode === inst.partnerCode;
                    return (
                      <button
                        key={inst.partnerCode}
                        type="button"
                        onClick={() => handleActivateInstitution(inst)}
                        className={`text-right p-2.5 rounded-lg border transition-colors space-y-1.5 ${
                          isCurrent
                            ? 'bg-sky-50 border-sky-600'
                            : 'bg-white border-slate-200 hover:border-sky-300'
                        }`}
                      >
                        {inst.logoUrl && (
                          <img
                            src={inst.logoUrl}
                            alt={inst.name}
                            className="h-8 w-auto object-contain rounded"
                          />
                        )}
                        <p className="text-xs font-bold text-slate-900 line-clamp-1">{inst.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono-nums">
                          {inst.partnerCode}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Student Code Login */}
          {mode === 'student_code' && (
            <form onSubmit={handleStudentSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                أدخل كود الطالب الخاص بك وكلمة المرور للانتقال مباشرة إلى مرحلتك وسنتك الدراسية،
                ومتابعة محاضراتك وواجباتك ورسومك ورفع أنشطتك.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    كود الطالب
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                    placeholder="AFQ-2026-101"
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    كلمة المرور
                  </label>
                  <input
                    type="password"
                    required
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-left focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {signingIn ? 'جاري التحقق والدخول...' : 'دخول إلى حقيبتي الدراسية'}
              </button>

              {/* Quick Demo Presets across all 4 stages */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <p className="text-xs font-medium text-slate-500">
                  أكواد تجريبية جاهزة للمعاينة السريعة (كلمة المرور:{' '}
                  <span className="font-mono-nums font-semibold text-slate-800">123456</span>):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DEMO_STUDENT_PRESETS.map((preset) => (
                    <button
                      key={preset.studentCode}
                      type="button"
                      onClick={() => {
                        setStudentCode(preset.studentCode);
                        setPassword(preset.defaultPassword);
                        setErrorMsg(null);
                      }}
                      className="text-right p-2.5 bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 rounded-lg transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{preset.displayName}</span>
                        <span className="font-mono-nums text-sky-700 font-semibold">
                          {preset.studentCode}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {STAGE_LABELS[preset.stage]} · {preset.gradeLevel}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {/* TAB 3: Google Cloud Login */}
          {mode === 'google' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-slate-900">
                  <ShieldCheck className="w-5 h-5 text-sky-700" />
                  <h3 className="text-sm font-bold font-display">
                    تسجيل الدخول السحابي الموحد (Google)
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  مخصص للمعلمين، والمشرفين التربويين، وموظفي القناة والإذاعة، والمسؤولين الماليين،
                  وأولياء الأمور، ومدير النظام لإدارة المحتوى وصلاحيات المؤسسة.
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {signingIn ? 'جاري الاتصال بحساب Google...' : 'متابعة الدخول عبر Google'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
