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
import { useLanguage } from '../context/LanguageContext';
import { DEMO_STUDENT_PRESETS } from '../lib/studentAuth';
import { PartnerInstitution } from '../types/platform';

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
  const { dir, isEn, tr, stageLabel, gradeLabel, agreementLabel } = useLanguage();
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
      setErrorMsg(
        res.error ||
          tr(
            'تعذر تسجيل الدخول. تحقق من كود الطالب وكلمة المرور.',
            'Sign in failed. Please verify your student code and password.',
          ),
      );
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
      dir={dir}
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
                  ? tr(`بوابة ${activeInstitution.name}`, `${activeInstitution.name} Portal`)
                  : tr(
                      'بوابة الدخول إلى منصة مدارك التعليمية',
                      'Sign In to Madarik Educational Platform',
                    )}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {activeInstitution
                  ? tr(
                      `بالشراكة مع منصة مدارك التعليمية — شركة البرجوب للحلول الرقمية (${activeInstitution.partnerCode})`,
                      `Powered by Madarik Educational Platform — Albarajoub Digital Solutions (${activeInstitution.partnerCode})`,
                    )
                  : tr(
                      'دخول المؤسسات التربوية المتعاقدة، والطلاب، والمعلمين والإدارة',
                      'Partner institutions, students, teachers, parents, and administrators',
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق نافذة تسجيل الدخول', 'Close login modal')}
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
              {tr('دخول المؤسسات الشريكة', 'Partner Institutions')}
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
              {tr('دخول الطالب بالكود', 'Student Code')}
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
              {tr('المعلمين والإدارة والأهل', 'Staff & Parents (Google)')}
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
                  {tr(
                    'ابحث باسم المؤسسة التربوية أو أدخل كود التعاقد',
                    'Search by institution name or enter partner code',
                  )}
                </label>
                <div className="relative">
                  <Search
                    className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
                      isEn ? 'left-3' : 'right-3'
                    }`}
                  />
                  <input
                    type="text"
                    value={partnerCodeInput}
                    onChange={(e) => setPartnerCodeInput(e.target.value)}
                    placeholder={tr(
                      'أدخل كود المؤسسة (مثال: NILE-ACADEMY) أو الاسم...',
                      'Enter partner code (e.g., NILE-ACADEMY) or name...',
                    )}
                    className={`w-full py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 ${
                      isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
                    }`}
                  />
                </div>
              </div>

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
                          {displayBrand.partnerCode} · {agreementLabel(displayBrand.agreementStatus)}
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
                      {tr('دخول طلاب المؤسسة', 'Student Login')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleActivateInstitution(displayBrand, 'google')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {tr('دخول إدارة ومعلمي المؤسسة', 'Staff & Admin Login')}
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
                      {tr('تعديل شعار المؤسسة', 'Edit Logo')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    {tr(
                      'لم يتم العثور على مؤسسة مطابقة. يمكنك إضافة مؤسسة تربوية جديدة ورفع شعارها فوراً.',
                      'No matching institution found. You can register a new institution and upload its logo right away.',
                    )}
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
                    {tr(
                      'تسجيل مؤسسة تربوية جديدة وتعديل شعارها',
                      'Register New Institution & Logo',
                    )}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-500">
                    {tr(
                      'المؤسسات التربوية المتعاقدة الجاهزة للدخول:',
                      'Partner institutions ready for entry:',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBrandingEditor();
                    }}
                    className="text-xs font-medium text-sky-700 hover:underline"
                  >
                    {tr('إدارة المؤسسات والشعارات', 'Manage Institutions & Logos')}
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
                        className={`${isEn ? 'text-left' : 'text-right'} p-2.5 rounded-lg border transition-colors space-y-1.5 ${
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
                {tr(
                  'أدخل كود الطالب الخاص بك وكلمة المرور للانتقال مباشرة إلى مرحلتك وسنتك الدراسية، ومتابعة محاضراتك وواجباتك ورسومك ورفع أنشطتك.',
                  'Enter your student code and password to jump directly to your stage, academic year, lectures, assignments, fees, and activities.',
                )}
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {tr('كود الطالب', 'Student Code')}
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
                    {tr('كلمة المرور', 'Password')}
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
                {signingIn
                  ? tr('جاري التحقق والدخول...', 'Verifying...')
                  : tr('دخول إلى حقيبتي الدراسية', 'Enter My Backpack')}
              </button>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <p className="text-xs font-medium text-slate-500">
                  {tr('أكواد تجريبية جاهزة للمعاينة السريعة (كلمة المرور:', 'Demo student codes for quick preview (password:')}{' '}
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
                      className={`${isEn ? 'text-left' : 'text-right'} p-2.5 bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 rounded-lg transition-colors`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{preset.displayName}</span>
                        <span className="font-mono-nums text-sky-700 font-semibold">
                          {preset.studentCode}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {stageLabel(preset.stage)} · {gradeLabel(preset.gradeLevel)}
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
                    {tr('تسجيل الدخول السحابي الموحد (Google)', 'Unified Cloud Sign-In (Google)')}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {tr(
                    'مخصص للمعلمين، والمشرفين التربويين، وموظفي القناة والإذاعة، والمسؤولين الماليين، وأولياء الأمور، ومدير النظام لإدارة المحتوى وصلاحيات المؤسسة.',
                    'For teachers, supervisors, channel managers, finance officers, parents, and system admins to manage content and permissions.',
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={signingIn}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {signingIn
                  ? tr('جاري الاتصال بحساب Google...', 'Connecting to Google...')
                  : tr('متابعة الدخول عبر Google', 'Continue with Google')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
