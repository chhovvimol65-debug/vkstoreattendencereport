import React, { useEffect, useRef, useState } from 'react';
import {
  Fingerprint,
  Phone,
  ArrowRight,
  ShieldCheck,
  KeyRound,
  Smartphone,
  Eye,
  EyeOff,
  UserPlus,
  User,
  Copy,
  Check,
  Database,
  RefreshCw,
} from 'lucide-react';
import { store } from '../services/store';
import { readSupabaseEnv } from '../config/supabaseEnv';
import { CurrentUser } from '../types';
import {
  getDeviceLabel,
  normalizeCambodiaPhone,
  isValidPhoneE164,
} from '../utils/helpers';
import {
  FormFieldError,
  focusFirstInvalidField,
  getInputValidationClass,
  useFeedback,
} from './ui/FeedbackSystem';

interface LoginViewProps {
  onLoginSuccess: (user: CurrentUser) => void;
}

interface LoginFieldErrors {
  adminName?: string;
  phoneInput?: string;
  pinCode?: string;
}

const REQUIRED_MIGRATION_SQL = `-- Run /supabase/MASTER_MIGRATION.sql in Supabase SQL Editor.
ALTER TABLE IF EXISTS public.employees
  ADD COLUMN IF NOT EXISTS login_pin text,
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT 'Male',
  ADD COLUMN IF NOT EXISTS bound_device_id text,
  ADD COLUMN IF NOT EXISTS bound_device_label text,
  ADD COLUMN IF NOT EXISTS device_bound_at timestamptz,
  ADD COLUMN IF NOT EXISTS failed_pin_attempts integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;

ALTER TABLE IF EXISTS public.attendance
  ADD COLUMN IF NOT EXISTS emp_name text,
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS distance_meters double precision,
  ADD COLUMN IF NOT EXISTS is_within_perimeter boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS device_id text,
  ADD COLUMN IF NOT EXISTS device_label text,
  ADD COLUMN IF NOT EXISTS check_in_photo text,
  ADD COLUMN IF NOT EXISTS check_out_photo text,
  ADD COLUMN IF NOT EXISTS scheduled_start text,
  ADD COLUMN IF NOT EXISTS scheduled_end text,
  ADD COLUMN IF NOT EXISTS late_minutes integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_leave_minutes integer DEFAULT 0;

-- Note: Keep RLS strict; never add open USING (true) policies. Execute /supabase/MASTER_MIGRATION.sql for full RPCs, PIN lockout & app_sessions.`;

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const { confirm, toast } = useFeedback();
  const formRef = useRef<HTMLFormElement | null>(null);

  const [isDbEmpty, setIsDbEmpty] = useState(false);
  const [missingSchema, setMissingSchema] = useState(false);
  const [projectRef, setProjectRef] = useState(() => readSupabaseEnv().projectRef);
  const [copiedSql, setCopiedSql] = useState(false);
  const [checkingSchema, setCheckingSchema] = useState(false);

  const [setupMode, setSetupMode] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [phoneInput, setPhoneInput] = useState(() => store.getLastLoginPhone());
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(() => readSupabaseEnv().errorMessage || '');
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});

  const deviceLabel = getDeviceLabel();
  const livePreviewPhone = normalizeCambodiaPhone(phoneInput);

  const checkSetup = async (manual = false) => {
    setCheckingSchema(true);
    try {
      const status = await store.checkSupabaseSetupStatus();
      setIsDbEmpty(status.isDbEmpty);
      setMissingSchema(status.missingSchemaColumns);
      setProjectRef(status.projectRef);
      if (status.configError) {
        setErrorMsg(status.configError);
      }
      if (manual) {
        toast({
          type: status.missingSchemaColumns ? 'warning' : 'success',
          title: status.missingSchemaColumns
            ? 'Database នៅខ្វះ Column ថ្មីៗ'
            : 'ស្ថានភាព Database រួចរាល់',
          durationMs: 2800,
        });
      }
    } finally {
      setCheckingSchema(false);
    }
  };

  useEffect(() => {
    void checkSetup(false);
  }, []);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(REQUIRED_MIGRATION_SQL);
      setCopiedSql(true);
      toast({
        type: 'success',
        title: 'បានចម្លង SQL Migration រួចរាល់',
        durationMs: 2600,
      });
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      toast({
        type: 'error',
        title: 'មិនអាចចម្លង SQL ដោយស្វ័យប្រវត្តិបានទេ',
        message: 'សូមអនុញ្ញាត Clipboard នៅក្នុង Browser របស់អ្នក។',
      });
    }
  };

  const validateLoginForm = (isSetup: boolean): { valid: boolean; targetPhone: string; cleanPin: string } => {
    const targetPhone = normalizeCambodiaPhone(phoneInput);
    const cleanPin = pinCode.replace(/\D/g, '');
    const nextErrors: LoginFieldErrors = {};

    if (isSetup && !adminName.trim()) {
      nextErrors.adminName = 'សូមបញ្ចូលឈ្មោះ Admin ជាមុនសិន។';
    }
    if (!isValidPhoneE164(targetPhone)) {
      nextErrors.phoneInput =
        'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678 ឬ +85512345678)។';
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      nextErrors.pinCode = 'សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ឱ្យបានត្រឹមត្រូវ។';
    }

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(formRef.current);
      toast({
        type: 'error',
        title: 'ព័ត៌មានមិនទាន់ត្រឹមត្រូវ',
        message: `សូមពិនិត្យប្រអប់ដែលមានសញ្ញាពណ៌ក្រហម (${Object.keys(nextErrors).length} ចំណុច)។`,
      });
      return { valid: false, targetPhone, cleanPin };
    }

    return { valid: true, targetPhone, cleanPin };
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const { valid, targetPhone, cleanPin } = validateLoginForm(false);
    if (!valid) return;

    setLoading(true);
    setErrorMsg('');

    try {
      const user = await store.loginWithPhonePin(targetPhone, cleanPin);
      toast({
        type: 'success',
        title: 'ចូលប្រព័ន្ធដោយជោគជ័យ',
        message: `សូមស្វាគមន៍ ${user.employee.name}`,
        durationMs: 2800,
      });
      onLoginSuccess(user);
    } catch (err: unknown) {
      const raw = (err as Error)?.message || 'មានបញ្ហាក្នុងការផ្ទៀងផ្ទាត់គណនី';
      if (store.supabaseEmployeeCount === 0) {
        setIsDbEmpty(true);
      }
      const friendly = /network|fetch/i.test(raw)
        ? 'មានបញ្ហាបណ្តាញអ៊ីនធឺណិត ឬការតភ្ជាប់ទៅ Supabase — សូមពិនិត្យអ៊ីនធឺណិតរបស់អ្នក។'
        : raw;
      setErrorMsg(friendly);
      toast({
        type: 'error',
        title: 'ការចូលប្រព័ន្ធមិនជោគជ័យ',
        message: friendly,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const { valid, targetPhone, cleanPin } = validateLoginForm(true);
    if (!valid) return;

    const decision = await confirm({
      title: 'បញ្ជាក់ការបង្កើតគណនី Admin ដំបូង',
      message: 'គណនី Admin នេះនឹងត្រូវបង្កើត និងរក្សាទុកចូល Supabase Database ជាផ្លូវការ។',
      details: [
        `ឈ្មោះ Admin: ${adminName.trim()}`,
        `លេខទូរស័ព្ទ: ${targetPhone}`,
      ],
      tone: 'primary',
      confirmText: 'យល់ព្រម បង្កើតគណនី',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });
    if (decision !== 'confirm') return;

    setLoading(true);
    setErrorMsg('');

    try {
      const user = await store.bootstrapFirstAdmin({
        name: adminName.trim(),
        phone: phoneInput.trim(),
        pin: cleanPin,
      });
      toast({
        type: 'success',
        title: 'បង្កើតគណនី Admin និងចូលប្រព័ន្ធជោគជ័យ',
        message: `សូមស្វាគមន៍ ${user.employee.name}`,
      });
      onLoginSuccess(user);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'មានបញ្ហាក្នុងការបង្កើតគណនី Admin ដំបូង';
      setErrorMsg(msg);
      toast({
        type: 'error',
        title: 'បង្កើតគណនី Admin មិនជោគជ័យ',
        message: msg,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSetupMode = async () => {
    const hasTyped = adminName.trim() !== '' || phoneInput.trim() !== '' || pinCode.trim() !== '';
    if (hasTyped) {
      const decision = await confirm({
        title: 'បញ្ជាក់ការបោះបង់ការបង្កើត Admin',
        message: 'អ្នកមានទិន្នន័យកំពុងបញ្ចូល។ តើអ្នកចង់បោះបង់ និងត្រឡប់ទៅផ្ទាំង Log in វិញមែនទេ?',
        tone: 'warning',
        confirmText: 'បោះបង់ និងត្រឡប់ក្រោយ',
        cancelText: 'បន្តបំពេញ',
      });
      if (decision !== 'confirm') return;
      toast({
        type: 'info',
        title: 'បានត្រឡប់ទៅផ្ទាំង Log in វិញ',
        durationMs: 2400,
      });
    }
    setSetupMode(false);
    setErrorMsg('');
    setFieldErrors({});
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl p-6 sm:p-8 border border-slate-200 shadow-2xl space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto">
            {setupMode ? <UserPlus className="w-7 h-7" /> : <Fingerprint className="w-8 h-8" />}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {setupMode ? 'បង្កើតគណនី Admin ដំបូង' : 'ចូលប្រើប្រាស់ប្រព័ន្ធ'}
          </h1>
          <p className="text-sm text-slate-700">
            Smart Attendance &amp; HR Management System
          </p>
        </div>

        {/* Missing Schema Diagnostic Notice */}
        {missingSchema && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-[13.5px] space-y-3">
            <div className="flex items-start gap-2.5">
              <Database className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>
                  Supabase Project (<span className="font-mono">{projectRef || 'មិនទាន់កំណត់'}</span>) មិនទាន់មាន column ថ្មីៗទេ!
                </strong>
                <div className="text-rose-800 mt-1">
                  សូមប្រាកដថាអ្នកបានបើក Project <span className="font-mono font-bold">{projectRef || 'Supabase'}</span> ក្នុង Supabase Dashboard → SQL Editor រួចចម្លង SQL ខាងក្រោមទៅ Run។
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="flex-1 min-h-[40px] py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSql ? 'បានចម្លង SQL រួចរាល់!' : 'ចម្លង SQL Migration'}</span>
              </button>
              <button
                type="button"
                disabled={checkingSchema}
                onClick={() => void checkSetup(true)}
                className="min-h-[40px] py-2 px-3 rounded-lg border border-rose-300 bg-white hover:bg-rose-100 text-rose-900 font-semibold text-[13px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${checkingSchema ? 'animate-spin' : ''}`} />
                <span>ពិនិត្យម្តងទៀត</span>
              </button>
            </div>
          </div>
        )}

        {/* Empty Database Notice */}
        {!missingSchema && isDbEmpty && !setupMode && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[13.5px] space-y-2.5">
            <div className="font-semibold leading-relaxed">
              តារាង <span className="font-mono">employees</span> ក្នុង Supabase Database នៅទទេ (០ ជួរ)។
            </div>
            <button
              type="button"
              onClick={() => {
                setSetupMode(true);
                setErrorMsg('');
                setFieldErrors({});
              }}
              className="w-full min-h-[42px] py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>បង្កើតគណនី Admin ដំបូងចូល Supabase</span>
            </button>
          </div>
        )}

        {/* Phone Number + 6-Digit PIN Form */}
        <form
          ref={formRef}
          noValidate
          onSubmit={setupMode ? handleBootstrapAdmin : handleLogin}
          className="space-y-4"
        >
          {setupMode && (
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                ឈ្មោះ Admin (Full Name) <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={adminName}
                  onChange={(e) => {
                    setAdminName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                    if (fieldErrors.adminName) {
                      setFieldErrors((prev) => ({ ...prev, adminName: undefined }));
                    }
                  }}
                  placeholder="ឧ. ឈូវ វិបុល (Admin)"
                  aria-invalid={Boolean(fieldErrors.adminName)}
                  className={getInputValidationClass(
                    Boolean(fieldErrors.adminName),
                    'w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl border text-[15px] focus:outline-none'
                  )}
                  autoFocus
                />
              </div>
              <FormFieldError message={fieldErrors.adminName} />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-semibold text-slate-800">
                {setupMode
                  ? 'លេខទូរស័ព្ទ Admin (Phone Number)'
                  : 'លេខទូរស័ព្ទបុគ្គលិក (Phone Number)'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              {livePreviewPhone && (
                <span className="text-[13px] font-mono tabular-nums text-indigo-700 font-bold">
                  {livePreviewPhone}
                </span>
              )}
            </div>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="tel"
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (errorMsg) setErrorMsg('');
                  if (fieldErrors.phoneInput) {
                    setFieldErrors((prev) => ({ ...prev, phoneInput: undefined }));
                  }
                }}
                placeholder="012 345 678"
                aria-invalid={Boolean(fieldErrors.phoneInput)}
                className={getInputValidationClass(
                  Boolean(fieldErrors.phoneInput),
                  'w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl border text-[15px] font-mono tabular-nums focus:outline-none'
                )}
                autoFocus={!setupMode}
              />
            </div>
            <FormFieldError message={fieldErrors.phoneInput} />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              {setupMode
                ? 'កំណត់លេខកូដ PIN ៦ ខ្ទង់ (New 6-Digit PIN)'
                : 'លេខកូដ PIN ៦ ខ្ទង់ (6-Digit Security PIN)'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={6}
                value={pinCode}
                onChange={(e) => {
                  setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (errorMsg) setErrorMsg('');
                  if (fieldErrors.pinCode) {
                    setFieldErrors((prev) => ({ ...prev, pinCode: undefined }));
                  }
                }}
                placeholder="••••••"
                aria-invalid={Boolean(fieldErrors.pinCode)}
                className={getInputValidationClass(
                  Boolean(fieldErrors.pinCode),
                  'w-full min-h-[46px] pl-10 pr-12 py-2.5 rounded-xl border text-lg font-mono tabular-nums tracking-[0.35em] font-bold focus:outline-none'
                )}
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                className="min-h-[38px] min-w-[38px] absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label={showPin ? 'លាក់លេខកូដ PIN' : 'បង្ហាញលេខកូដ PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <FormFieldError message={fieldErrors.pinCode} />
            <p className="text-[13px] text-slate-700 mt-2 leading-relaxed">
              {setupMode
                ? 'គណនី Admin នេះនឹងត្រូវរក្សាទុកចូលតារាង employees ក្នុង Supabase ដោយផ្ទាល់។'
                : 'ផ្ទៀងផ្ទាត់ផ្ទាល់ជាមួយ Supabase Database។ បុគ្គលិកនីមួយៗប្រើបានតែ ១ ឧបករណ៍ប៉ុណ្ណោះ (លើកលែង Admin អាចចូលប្រើច្រើនឧបករណ៍)។'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-sm font-semibold leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[15px] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? (
              <span className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent" />
            ) : (
              <>
                <span>
                  {setupMode ? 'បង្កើតគណនី Admin និងចូលប្រព័ន្ធ' : 'ផ្ទៀងផ្ទាត់ និងចូលប្រព័ន្ធ'}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>

          {setupMode && (
            <button
              type="button"
              onClick={() => void handleCancelSetupMode()}
              className="w-full min-h-[42px] py-2 text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              ត្រឡប់ទៅផ្ទាំង Log in វិញ
            </button>
          )}
        </form>

        {/* Security & Device Binding Footer */}
        <div className="pt-3.5 border-t border-slate-200 space-y-2 text-center text-[13px] text-slate-700">
          <div className="flex items-center justify-center gap-1.5 text-slate-800 font-semibold">
            <Smartphone className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>ឧបករណ៍បច្ចុប្បន្ន</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{deviceLabel}</span>
          </div>
          <div className="flex items-center justify-center gap-1.5 text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>ការពារដោយ Phone + 6-Digit PIN · Device Binding · Real GPS &amp; Office QR</span>
          </div>
        </div>
      </div>
    </div>
  );
};
