import React, { useState } from 'react';
import {
  User,
  Smartphone,
  LayoutGrid,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  QrCode,
  Type,
} from 'lucide-react';
import type { CurrentUser } from '../../types';
import { canUserView } from '../../utils/helpers';
import {
  getAppPreferences,
  saveAppPreferences,
  type AppTextScale,
  type AppUserPreferences,
  type MobileLandingPreference,
} from '../../services/preferences';
import { useFeedback } from '../ui/FeedbackSystem';

interface PersonalSettingsViewProps {
  currentUser: CurrentUser;
  currentDeviceInfo: { deviceId: string; deviceLabel: string };
  onRefreshLocalCache: () => Promise<void>;
  onPreferencesChange?: (prefs: AppUserPreferences) => void;
}

export const PersonalSettingsView: React.FC<PersonalSettingsViewProps> = ({
  currentUser,
  currentDeviceInfo,
  onRefreshLocalCache,
  onPreferencesChange,
}) => {
  const { toast, confirm } = useFeedback();
  const actor = currentUser.employee;

  // Preferences state (stored locally per device)
  const [prefs, setPrefs] = useState<AppUserPreferences>(() => getAppPreferences());
  const canUseScanner = canUserView(actor, 'scanner');

  // Cache refresh state
  const [isRefreshingCache, setIsRefreshingCache] = useState(false);

  const isDeviceMatched =
    Boolean(actor.bound_device_id) && actor.bound_device_id === currentDeviceInfo.deviceId;
  const isUnbound = !actor.bound_device_id;

  const handleMobileLandingChange = (nextLanding: MobileLandingPreference) => {
    const updated = saveAppPreferences({ mobileLanding: nextLanding });
    setPrefs(updated);
    onPreferencesChange?.(updated);
    toast({
      type: 'success',
      title: 'បានរក្សាទុកទំព័រចាប់ផ្តើមលើទូរស័ព្ទ',
      message:
        nextLanding === 'scanner'
          ? 'ពេលបើកកម្មវិធីលើទូរស័ព្ទលើកក្រោយ នឹងចូលទំព័រស្កេន QR ភ្លាមៗ។'
          : 'ពេលបើកកម្មវិធីលើទូរស័ព្ទលើកក្រោយ នឹងបើកទំព័រ Icon App មុនគេ។',
      durationMs: 2800,
    });
  };

  const handleTextScaleChange = (nextScale: AppTextScale) => {
    const updated = saveAppPreferences({ textScale: nextScale });
    setPrefs(updated);
    onPreferencesChange?.(updated);
    toast({
      type: 'success',
      title: 'បានប្តូរទំហំអក្សររួចរាល់',
      message:
        nextScale === 'large'
          ? 'ទំហំអក្សរត្រូវបានបង្កើនឱ្យធំងាយស្រួលអាន។'
          : 'ទំហំអក្សរត្រូវបានកំណត់ទៅទម្រង់ធម្មតា។',
      durationMs: 2500,
    });
  };

  const handleRefreshCache = async () => {
    if (isRefreshingCache) return;
    const decision = await confirm({
      title: 'សម្អាត Cache និងទាញទិន្នន័យថ្មី',
      message:
        'សកម្មភាពនេះនឹងលុបទិន្នន័យ Cache បណ្តោះអាសន្នលើឧបករណ៍នេះ រួចទាញទិន្នន័យថ្មីចុងក្រោយពី Supabase ដោយមិនចាកចេញពីគណនីទេ។ តើអ្នកយល់ព្រមទេ?',
      tone: 'info',
      confirmText: 'សម្អាត និងទាញថ្មី',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    setIsRefreshingCache(true);
    try {
      await onRefreshLocalCache();
      toast({
        type: 'success',
        title: 'សម្អាត Cache និងធ្វើបច្ចុប្បន្នភាពរួចរាល់',
        message: 'ទិន្នន័យថ្មីចុងក្រោយត្រូវបានផ្ទុកពី Supabase Database។',
        durationMs: 3000,
      });
    } catch (err) {
      toast({
        type: 'error',
        title: 'មិនអាចទាញទិន្នន័យថ្មីបានទេ',
        message:
          err instanceof Error
            ? err.message
            : 'សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត ហើយព្យាយាមម្តងទៀត។',
      });
    } finally {
      setIsRefreshingCache(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-4">
      {/* 1. Account Identity Card */}
      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/80 flex items-center justify-center shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-muol text-base text-slate-900">ព័ត៌មានគណនីផ្ទាល់ខ្លួន</h2>
            <p className="text-xs text-slate-500">
              ព័ត៌មានមូលដ្ឋានរបស់អ្នកដែលបានចុះបញ្ជីក្នុងប្រព័ន្ធ
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">ឈ្មោះបុគ្គលិក</div>
            <div className="font-muol text-sm text-slate-900 mt-1 truncate">
              {actor.name || '-'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">លេខកូដសម្គាល់ (ID)</div>
            <div className="font-mono tabular-nums font-bold text-sm text-indigo-700 mt-1">
              {actor.emp_id || '-'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">តួនាទី (Role)</div>
            <div className="font-semibold text-sm text-slate-900 mt-1">{actor.role || 'Staff'}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">នាយកដ្ឋាន / ផ្នែក</div>
            <div className="font-semibold text-sm text-slate-900 mt-1 truncate">
              {actor.department || '-'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">លេខទូរស័ព្ទចូលប្រើ</div>
            <div className="font-mono tabular-nums font-semibold text-sm text-slate-900 mt-1">
              {actor.phone || '-'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70">
            <div className="text-xs text-slate-500">ស្ថានភាពគណនី</div>
            <div className="font-semibold text-sm text-emerald-700 mt-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{actor.status === 'Active' ? 'កំពុងដំណើរការ (Active)' : actor.status}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Device Binding Security */}
      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-200/80 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-muol text-base text-slate-900">សុវត្ថិភាពឧបករណ៍ (Device Binding)</h2>
            <p className="text-xs text-slate-500">
              ឧបករណ៍ដែលត្រូវបានចងភ្ជាប់សម្រាប់ការពារការស្កេនវត្តមានជំនួសគ្នា
            </p>
          </div>
        </div>

        <div
          className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-sm ${
            isDeviceMatched
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
              : isUnbound
                ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                : 'bg-rose-50/80 border-rose-200 text-rose-900'
          }`}
        >
          {isDeviceMatched ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <div className="font-semibold">
              {isDeviceMatched
                ? 'ឧបករណ៍នេះត្រូវគ្នាជាមួយគណនីរបស់អ្នក'
                : isUnbound
                  ? 'គណនីនេះមិនទាន់បានចងភ្ជាប់ឧបករណ៍នៅឡើយទេ'
                  : 'ឧបករណ៍បច្ចុប្បន្នមិនត្រូវគ្នានឹងឧបករណ៍ដែលបានចងភ្ជាប់ទេ'}
            </div>
            <p className="text-xs opacity-90">
              {isDeviceMatched
                ? 'អ្នកអាចស្កេនវត្តមាន និងប្រើប្រាស់មុខងារទាំងអស់លើទូរស័ព្ទ/កម្មវិធីនេះបានធម្មតា។ ប្រសិនបើប្តូរទូរស័ព្ទថ្មី សូមទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។'
                : 'ប្រសិនបើអ្នកទើបប្តូរទូរស័ព្ទ ឬសម្អាតទិន្នន័យ Browser សូមទាក់ទង Admin ដើម្បី Reset ការចងឧបករណ៍។'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-1">
            <div className="text-xs text-slate-500">ឧបករណ៍ដែលបានចងភ្ជាប់ (Bound Device)</div>
            <div className="font-semibold text-slate-900">
              {actor.bound_device_label || 'មិនទាន់កំណត់'}
            </div>
            <div className="font-mono text-xs text-slate-500 break-all">
              ID: {actor.bound_device_id || '-'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-1">
            <div className="text-xs text-slate-500">ឧបករណ៍កំពុងប្រើបច្ចុប្បន្ន</div>
            <div className="font-semibold text-slate-900">{currentDeviceInfo.deviceLabel}</div>
            <div className="font-mono text-xs text-slate-500 break-all">
              ID: {currentDeviceInfo.deviceId}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Mobile App Layout & Display Preferences */}
      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
          <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 border border-violet-200/80 flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-muol text-base text-slate-900">ប្លង់ App លើទូរស័ព្ទ និងការបង្ហាញ</h2>
            <p className="text-xs text-slate-500">
              ការកំណត់ផ្ទាល់ខ្លួនសម្រាប់ឧបករណ៍នេះ (រក្សាទុកក្នុង Browser ផ្ទាល់)
            </p>
          </div>
        </div>

        {/* Mobile Landing Preference */}
        <div className="space-y-2.5">
          <div className="text-sm font-semibold text-slate-800">
            ទំព័រចាប់ផ្តើមពេលបើកកម្មវិធីលើទូរស័ព្ទ (&lt; 1024px)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleMobileLandingChange('home')}
              className={`min-h-[64px] p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                prefs.mobileLanding === 'home'
                  ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                <LayoutGrid className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900">
                  ទំព័រ Icon App (លំនាំដើម)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  បើកចូលម៉ឺនុយ Icon App ទាំងអស់មុនគេ
                </div>
              </div>
            </button>

            {canUseScanner && (
              <button
                type="button"
                onClick={() => handleMobileLandingChange('scanner')}
                className={`min-h-[64px] p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                  prefs.mobileLanding === 'scanner'
                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">ស្កេនវត្តមាន (QR) ភ្លាមៗ</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    ចូលកាមេរ៉ាស្កេនវត្តមានដោយផ្ទាល់ពេលបើក App
                  </div>
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Text Scale Preference */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
            <Type className="w-4 h-4 text-slate-600" />
            <span>ទំហំអក្សរក្នុងកម្មវិធី</span>
          </div>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <button
              type="button"
              onClick={() => handleTextScaleChange('normal')}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                prefs.textScale === 'normal'
                  ? 'border-indigo-500 bg-indigo-50/70 text-indigo-800 ring-2 ring-indigo-500/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              ធម្មតា (Standard)
            </button>
            <button
              type="button"
              onClick={() => handleTextScaleChange('large')}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                prefs.textScale === 'large'
                  ? 'border-indigo-500 bg-indigo-50/70 text-indigo-800 ring-2 ring-indigo-500/20'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              ធំស្រួលអាន (Large)
            </button>
          </div>
        </div>
      </section>

      {/* 5. Sync & Local Cache Maintenance */}
      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-muol text-base text-slate-900">ទិន្នន័យ និង Cache លើឧបករណ៍</h2>
          <p className="text-xs sm:text-sm text-slate-600">
            ប្រសិនបើទិន្នន័យក្នុងអេក្រង់យឺត ឬមិនទាន់បង្ហាញការកែប្រែថ្មី អ្នកអាចសម្អាត Cache
            បណ្តោះអាសន្នរួចទាញយកទិន្នន័យថ្មីពី Server ដោយមិនប៉ះពាល់ Session Login ទេ។
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshCache()}
          disabled={isRefreshingCache}
          className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 text-indigo-600 ${isRefreshingCache ? 'animate-spin' : ''}`} />
          <span>{isRefreshingCache ? 'កំពុងទាញទិន្នន័យ...' : 'សម្អាត Cache & ទាញថ្មី'}</span>
        </button>
      </section>
    </div>
  );
};
