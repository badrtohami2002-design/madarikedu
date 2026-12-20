import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  Image as ImageIcon,
  LogIn,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OperationType, clampText, db, handleFirestoreError } from '../lib/firebase';
import { resizeLogoFileToDataUrl, upsertLocalInstitution } from '../lib/studentAuth';
import {
  INSTITUTION_AGREEMENT_LABELS,
  InstitutionAccent,
  InstitutionAgreementStatus,
  PartnerInstitution,
  VALIDATION_LIMITS,
} from '../types/platform';

interface PartnerInstitutionsPortalProps {
  institutions: PartnerInstitution[];
  activeInstitution: PartnerInstitution | null;
  onSelectInstitution: (partnerCode: string | null) => void;
  onRefresh: () => Promise<void>;
  onLocalDataChanged: () => void;
  onOpenLoginModal: (initialTab?: 'institution' | 'student_code' | 'google') => void;
}

const ACCENT_HEX: Record<InstitutionAccent, { bg: string; sub: string; label: string }> = {
  sky: { bg: '#0369a1', sub: '#bae6fd', label: 'أزرق سماوي' },
  emerald: { bg: '#047857', sub: '#a7f3d0', label: 'أخضر زمردي' },
  indigo: { bg: '#3730a3', sub: '#c7d2fe', label: 'نيلي أكاديمي' },
  amber: { bg: '#b45309', sub: '#fde68a', label: 'ذهبي عنبري' },
  red: { bg: '#b91c1c', sub: '#fecaca', label: 'أحمر قيادي' },
};

function buildGeneratedSvgLogo(name: string, code: string, accent: InstitutionAccent): string {
  const palette = ACCENT_HEX[accent] || ACCENT_HEX.sky;
  const safeTitle = (name.trim() || 'مؤسسة تعليمية').slice(0, 20);
  const safeCode = (code.trim() || 'PARTNER').slice(0, 18);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 68"><rect width="200" height="68" rx="10" fill="${palette.bg}"/><circle cx="34" cy="34" r="18" fill="#ffffff" opacity="0.18"/><path d="M24 38l10-14 10 14M28 33h12" stroke="#ffffff" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="124" y="32" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="bold">${safeTitle}</text><text x="124" y="49" text-anchor="middle" fill="${palette.sub}" font-family="sans-serif" font-size="9">${safeCode}</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

export function PartnerInstitutionsPortal({
  institutions,
  activeInstitution,
  onSelectInstitution,
  onRefresh,
  onLocalDataChanged,
  onOpenLoginModal,
}: PartnerInstitutionsPortalProps) {
  const { user, isAdmin } = useAuth();

  const [mode, setMode] = useState<'edit' | 'create'>('edit');
  const [editingCode, setEditingCode] = useState<string>(
    activeInstitution?.partnerCode || institutions[0]?.partnerCode || 'NILE-ACADEMY',
  );

  const editingTarget = useMemo(
    () =>
      mode === 'edit'
        ? institutions.find((i) => i.partnerCode.toUpperCase() === editingCode.toUpperCase()) ||
          institutions[0] ||
          null
        : null,
    [mode, institutions, editingCode],
  );

  const [partnerCode, setPartnerCode] = useState(
    editingTarget?.partnerCode || 'NILE-ACADEMY',
  );
  const [name, setName] = useState(editingTarget?.name || '');
  const [subtitle, setSubtitle] = useState(editingTarget?.subtitle || '');
  const [logoUrl, setLogoUrl] = useState(editingTarget?.logoUrl || '');
  const [city, setCity] = useState(editingTarget?.city || 'الخرطوم');
  const [stagesCovered, setStagesCovered] = useState(
    editingTarget?.stagesCovered || 'الابتدائية · المتوسطة · الثانوية',
  );
  const [agreementStatus, setAgreementStatus] = useState<InstitutionAgreementStatus>(
    editingTarget?.agreementStatus || 'active',
  );
  const [accentColor, setAccentColor] = useState<InstitutionAccent>(
    editingTarget?.accentColor || 'sky',
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInstitutionIntoForm = (inst: PartnerInstitution) => {
    setMode('edit');
    setEditingCode(inst.partnerCode);
    setPartnerCode(inst.partnerCode);
    setName(inst.name);
    setSubtitle(inst.subtitle || '');
    setLogoUrl(inst.logoUrl || '');
    setCity(inst.city || '');
    setStagesCovered(inst.stagesCovered || '');
    setAgreementStatus(inst.agreementStatus);
    setAccentColor(inst.accentColor);
    setNotice(null);
    setErrorMsg(null);
  };

  const startNewInstitution = () => {
    setMode('create');
    setPartnerCode('');
    setName('');
    setSubtitle('');
    setLogoUrl('');
    setCity('الخرطوم');
    setStagesCovered('الابتدائية · المتوسطة · الثانوية');
    setAgreementStatus('trial');
    setAccentColor('sky');
    setNotice(null);
    setErrorMsg(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const optimized = await resizeLogoFileToDataUrl(file);
      setLogoUrl(optimized);
      setNotice('تم تجهيز الشعار المرفوع بنجاح. اضغط «حفظ التعديلات» لاعتماده للمؤسسة.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل ملف الشعار.');
    }
  };

  const handleSaveInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);

    const cleanCode = partnerCode.trim().toUpperCase();
    const cleanName = clampText(name, 100);
    if (!cleanCode || cleanCode.length < 3 || !VALIDATION_LIMITS.CODE_PATTERN.test(cleanCode)) {
      setErrorMsg('كود المؤسسة يجب أن يتكون من 3 أحرف إنجليزية وأرقام على الأقل (مثال: ALNOOR-EDU).');
      return;
    }
    if (cleanName.length < 2) {
      setErrorMsg('أدخل اسم المؤسسة التربوية كاملاً.');
      return;
    }

    const resolvedLogo =
      logoUrl.trim() || buildGeneratedSvgLogo(cleanName, cleanCode, accentColor);

    setBusy(true);
    try {
      const payload: PartnerInstitution = {
        id: cleanCode,
        partnerCode: cleanCode,
        name: cleanName,
        ...(subtitle.trim() ? { subtitle: clampText(subtitle, 160) } : {}),
        logoUrl: clampText(resolvedLogo, 80000),
        ...(city.trim() ? { city: clampText(city, 60) } : {}),
        ...(stagesCovered.trim() ? { stagesCovered: clampText(stagesCovered, 80) } : {}),
        agreementStatus,
        accentColor,
        isActive: true,
        createdBy: user?.uid || 'marketing_demo',
      };

      if (isAdmin && user) {
        const ref = doc(db, 'partner_institutions', cleanCode);
        if (mode === 'edit' && editingTarget && editingTarget.createdBy !== 'seed_admin') {
          await updateDoc(ref, {
            name: payload.name,
            subtitle: payload.subtitle || '',
            logoUrl: payload.logoUrl || '',
            city: payload.city || '',
            stagesCovered: payload.stagesCovered || '',
            agreementStatus: payload.agreementStatus,
            accentColor: payload.accentColor,
            isActive: true,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ...payload,
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        upsertLocalInstitution(payload);
        onLocalDataChanged();
        await onRefresh();
      } else {
        upsertLocalInstitution(payload);
        onLocalDataChanged();
      }

      onSelectInstitution(cleanCode);
      setMode('edit');
      setEditingCode(cleanCode);
      setLogoUrl(resolvedLogo);
      setNotice(`تم حفظ وتفعيل شعار وبيانات مؤسسة «${cleanName}» على المنصة.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `partner_institutions/${cleanCode}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Active Partner Institution Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          {activeInstitution?.logoUrl ? (
            <img
              src={activeInstitution.logoUrl}
              alt={activeInstitution.name}
              className="h-14 w-auto max-w-[180px] object-contain rounded-lg border border-slate-200 bg-white p-1 shrink-0"
            />
          ) : (
            <div className="h-14 w-14 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
              <Building2 className="w-7 h-7 text-sky-700" />
            </div>
          )}
          <div className="space-y-1">
            <p className="text-xs font-medium text-sky-700">
              بوابة تسويق المنصة وتخصيص هوية المؤسسات التربوية المتعاقدة
            </p>
            <h2 className="text-xl font-bold text-slate-900 font-display">
              {activeInstitution
                ? `المؤسسة المفعّلة حالياً: ${activeInstitution.name}`
                : 'الهوية الافتراضية: منصة مدارك التعليمية (شركة البرجوب للحلول الرقمية)'}
            </h2>
            <p className="text-xs text-slate-600">
              {activeInstitution
                ? `${activeInstitution.city || 'السودان'} · كود المؤسسة ${activeInstitution.partnerCode} · ${INSTITUTION_AGREEMENT_LABELS[activeInstitution.agreementStatus]}`
                : 'اختر مؤسسة متعاقدة أو أضف مؤسسة جديدة وعدّل شعارها لعرضها فورياً لعملاء التسويق.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onOpenLoginModal('institution')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            فتح شاشة دخول المؤسسات
          </button>
          {activeInstitution && (
            <button
              type="button"
              onClick={() => onSelectInstitution(null)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              العودة لشعار مدارك الافتراضي
            </button>
          )}
        </div>
      </section>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Institution Directory */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                المؤسسات التربوية المسجلة ({institutions.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                فعّل أي مؤسسة أو اضغط لتعديل شعارها فوراً.
              </p>
            </div>
            <button
              type="button"
              onClick={startNewInstitution}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              مؤسسة جديدة
            </button>
          </div>

          <div className="space-y-3">
            {institutions.map((inst) => {
              const isSelected = activeInstitution?.partnerCode === inst.partnerCode;
              const isEditing = mode === 'edit' && editingCode === inst.partnerCode;
              return (
                <div
                  key={inst.partnerCode}
                  className={`bg-white border rounded-xl p-4 space-y-3 transition-colors ${
                    isSelected
                      ? 'border-sky-600 bg-sky-50/40'
                      : isEditing
                        ? 'border-slate-400'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {inst.logoUrl ? (
                        <img
                          src={inst.logoUrl}
                          alt={inst.name}
                          className="h-11 w-20 object-contain rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div className="h-11 w-11 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                          <Building2 className="w-5 h-5 text-slate-600" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{inst.name}</h4>
                        <p className="text-xs text-slate-500 font-mono-nums">
                          {inst.partnerCode} · {inst.city || 'السودان'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-medium text-slate-600 shrink-0">
                      {INSTITUTION_AGREEMENT_LABELS[inst.agreementStatus]}
                    </span>
                  </div>

                  {inst.subtitle && (
                    <p className="text-xs text-slate-600 line-clamp-2">{inst.subtitle}</p>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectInstitution(isSelected ? null : inst.partnerCode)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-sky-700 text-white hover:bg-sky-800'
                      }`}
                    >
                      {isSelected ? 'مفعّلة الآن (اضغط للإلغاء)' : 'الدخول وتفعيل الشعار'}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadInstitutionIntoForm(inst)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      تعديل الشعار والبيانات
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Logo & Institution Editor */}
        <form
          onSubmit={handleSaveInstitution}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Palette className="w-5 h-5 text-sky-700" />
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {mode === 'create'
                  ? 'إضافة مؤسسة تربوية متعاقدة جديدة'
                  : `تعديل شعار وبيانات: ${editingTarget?.name || partnerCode}`}
              </h3>
            </div>
            {mode === 'create' && institutions.length > 0 && (
              <button
                type="button"
                onClick={() => loadInstitutionIntoForm(institutions[0])}
                className="text-xs text-sky-700 hover:underline"
              >
                تعديل مؤسسة قائمة بدلاً من ذلك
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                كود دخول المؤسسة (Partner Code)
              </label>
              <input
                type="text"
                required
                minLength={3}
                dir="ltr"
                disabled={mode === 'edit'}
                value={partnerCode}
                onChange={(e) => setPartnerCode(e.target.value.toUpperCase())}
                placeholder="ALMAAREF-SCH"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-nums text-left disabled:opacity-60"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                اسم المؤسسة التربوية / المدرسة / الجامعة
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: مدارس المعارف الأهلية النموذجية"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700">
                الشعار اللفظي أو الوصف التعريفي للمؤسسة
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="مثال: بيئة رقمية متكاملة للتفوق التربوي والعلمي"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">المدينة / الفرع</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="الخرطوم"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">حالة الاتفاقية</label>
              <select
                value={agreementStatus}
                onChange={(e) => setAgreementStatus(e.target.value as InstitutionAgreementStatus)}
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {(Object.keys(INSTITUTION_AGREEMENT_LABELS) as InstitutionAgreementStatus[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {INSTITUTION_AGREEMENT_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">لون الشعار والهوية</label>
              <select
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value as InstitutionAccent)}
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              >
                {(Object.keys(ACCENT_HEX) as InstitutionAccent[]).map((c) => (
                  <option key={c} value={c}>
                    {ACCENT_HEX[c].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">المراحل المشمولة</label>
              <input
                type="text"
                value={stagesCovered}
                onChange={(e) => setStagesCovered(e.target.value)}
                placeholder="الابتدائية · المتوسطة · الثانوية"
                className="w-full p-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Logo Upload + URL + Auto Emblem Generator */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">تعديل ورفع شعار المؤسسة</h4>
                <p className="text-xs text-slate-500">
                  ارفع صورة شعار المؤسسة مباشرة (PNG / JPG / SVG)، أو أدخل رابط الصورة، أو ولّد شعاراً باسمها.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>رفع صورة شعار</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setLogoUrl(buildGeneratedSvgLogo(name || 'مؤسسة تعليمية', partnerCode, accentColor))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                  توليد شعار باسم المؤسسة
                </button>
              </div>
            </div>

            <input
              type="text"
              dir="ltr"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://example.com/school-logo.png أو يتم تعبئته تلقائياً عند الرفع"
              className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg text-left font-mono-nums"
            />

            {/* Live Header Preview */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
              <p className="text-[11px] font-medium text-slate-500">
                معاينة الشعار كما سيظهر في شريط المنصة وواجهة الدخول:
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {logoUrl.trim() ? (
                    <img
                      src={logoUrl}
                      alt={name || 'شعار المؤسسة'}
                      className="h-11 w-auto max-w-[170px] object-contain rounded border border-slate-100"
                    />
                  ) : (
                    <div className="h-11 w-24 rounded bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-500">
                      بدون صورة بعد
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {name.trim() || 'اسم المؤسسة التربوية'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      مدعوم من منصة مدارك التعليمية · شركة البرجوب للحلول الرقمية
                    </p>
                  </div>
                </div>
                <img
                  src="/assets/aistudio/logoADSnew_598ef142.png"
                  alt="مدارك التعليمية — البرجوب"
                  className="h-8 w-auto object-contain opacity-85"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-5 text-sm font-semibold text-white bg-sky-700 rounded-lg hover:bg-sky-800 transition-colors disabled:opacity-60"
          >
            {busy
              ? 'جاري الحفظ وتحديث الشعار...'
              : mode === 'create'
                ? 'حفظ المؤسسة المتعاقدة وتفعيل شعارها'
                : 'حفظ تعديلات الشعار والبيانات وتفعيلها'}
          </button>
        </form>
      </div>
    </div>
  );
}
