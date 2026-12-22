import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  Smartphone,
  Monitor,
  MonitorSmartphone,
  LayoutGrid,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  QrCode,
  Type,
  LogOut,
} from 'lucide-react';
import type { ActiveSessionInfo, CurrentUser } from '../../types';
import { canUserView } from '../../utils/helpers';
import { formatDateTime12h } from '../../services/shifts';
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
  onListActiveSessions?: () => Promise<ActiveSessionInfo[]>;
  onRevokeSessionById?: (sessionId: string) => Promise<void>;
  onRevokeOtherSessions?: () => Promise<number>;
}

export const PersonalSettingsView: React.FC<PersonalSettingsViewProps> = ({
  currentUser,
  currentDeviceInfo,
  onRefreshLocalCache,
  onPreferencesChange,
  onListActiveSessions,
  onRevokeSessionById,
  onRevokeOtherSessions,
}) => {
  const { toast, confirm } = useFeedback();
  const actor = currentUser.employee;
  const isAdmin = (actor.role || '').toLowerCase() === 'admin';

  // Preferences state (stored locally per device)
  const [prefs, setPrefs] = useState<AppUserPreferences>(() => getAppPreferences());
  const canUseScanner = canUserView(actor, 'scanner');

  // Cache refresh state
  const [isRefreshingCache, setIsRefreshingCache] = useState(false);

  // Admin multi-device active sessions state
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isRevokingAllOthers, setIsRevokingAllOthers] = useState(false);

  const loadActiveSessions = useCallback(async () => {
    if (!isAdmin || !onListActiveSessions) return;
    setIsLoadingSessions(true);
    setSessionsError(null);
    try {
      const list = await onListActiveSessions();
      setSessions(list);
    } catch (err) {
      setSessionsError(
        err instanceof Error
          ? err.message
          : 'មិនអាចទាញបញ្ជីឧបករណ៍ដែលកំពុងចូលប្រើបានទេ។'
      );
    } finally {
      setIsLoadingSessions(false);
    }
  }, [isAdmin, onListActiveSessions]);

  useEffect(() => {
    if (isAdmin && onListActiveSessions) {
      void loadActiveSessions();
    }
  }, [isAdmin, onListActiveSessions, loadActiveSessions]);

  const otherSessionCount = sessions.filter((s) => !s.is_current).length;

  const isDesktopLabel = (label: string) =>
    /windows|macintosh|macos|linux|desktop|chrome os/i.test(label) &&
    !/android|iphone|ipad|ipod|mobile/i.test(label);

  const handleRevokeSession = async (session: ActiveSessionInfo) => {
    if (!onRevokeSessionById || revokingId) return;
    const decision = await confirm({
      title: 'បិទសម័យប្រើប្រាស់លើឧបករណ៍នេះ',
      message: `តើអ្នកប្រាកដថាចង់បិទសម័យប្រើប្រាស់ (Log Out) លើ "${session.device_label}" មែនទេ? ឧបករណ៍នោះនឹងត្រូវចូលប្រើប្រាស់ដោយ PIN ឡើងវិញ។`,
      tone: 'danger',
      confirmText: 'បិទសម័យប្រើប្រាស់',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    setRevokingId(session.id);
    try {
      await onRevokeSessionById(session.id);
      setSessions((prev) => prev.filter((item) => item.id !== session.id));
      toast({
        type: 'success',
        title: 'បានបិទសម័យប្រើប្រាស់រួចរាល់',
        message: `ឧបករណ៍ "${session.device_label}" ត្រូវបានផ្តាច់ចេញពីគណនី។`,
        durationMs: 3000,
      });
    } catch (err) {
      toast({
        type: 'error',
        title: 'មិនអាចបិទសម័យប្រើប្រាស់បានទេ',
        message:
          err instanceof Error
            ? err.message
            : 'សូមព្យាយាមម្តងទៀតនៅពេលក្រោយ។',
      });
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeAllOthers = async () => {
    if (!onRevokeOtherSessions || isRevokingAllOthers || otherSessionCount === 0) return;
    const decision = await confirm({
      title: 'បិទឧបករណ៍ផ្សេងៗទាំងអស់',
      message: `តើអ្នកប្រាកដថាចង់បិទសម័យប្រើប្រាស់លើឧបករណ៍ផ្សេងៗទាំង ${otherSessionCount} មែនទេ? ឧបករណ៍បច្ចុប្បន្ននេះនឹងនៅតែបន្តប្រើប្រាស់បានធម្មតា។`,
      tone: 'danger',
      confirmText: 'បិទទាំងអស់',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    setIsRevokingAllOthers(true);
    try {
      const revokedCount = await onRevokeOtherSessions();
      setSessions((prev) => prev.filter((item) => item.is_current));
      toast({
        type: 'success',
        title: 'បានបិទឧបករណ៍ផ្សេងៗទាំងអស់រួចរាល់',
        message: `បានផ្តាច់សម័យប្រើប្រាស់ចំនួន ${revokedCount} ឧបករណ៍។`,
        durationMs: 3200,
      });
    } catch (err) {
      toast({
        type: 'error',
        title: 'មិនអាចបិទឧបករណ៍ផ្សេងៗបានទេ',
        message:
          err instanceof Error
            ? err.message
            : 'សូមព្យាយាមម្តងទៀតនៅពេលក្រោយ។',
      });
    } finally {
      setIsRevokingAllOthers(false);
    }
  };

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

      {/* 2. Device Security: Multi-Device Active Sessions (Admin) vs Single-Device Binding */}
      {isAdmin ? (
        <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/80 flex items-center justify-center shrink-0">
                <MonitorSmartphone className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-muol text-base text-slate-900">
                    ឧបករណ៍ដែលកំពុងចូលប្រើ (Active Devices)
                  </h2>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 border border-indigo-200 text-indigo-700">
                    Admin · ច្រើនឧបករណ៍
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  គណនី Admin អាចចូលប្រើលើច្រើនឧបករណ៍ក្នុងពេលតែមួយ និងបិទសម័យប្រើប្រាស់ម្តងមួយបាន
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadActiveSessions()}
                disabled={isLoadingSessions}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-indigo-600 ${isLoadingSessions ? 'animate-spin' : ''}`}
                />
                <span>ធ្វើបច្ចុប្បន្នភាព</span>
              </button>

              {otherSessionCount > 0 && onRevokeOtherSessions && (
                <button
                  type="button"
                  onClick={() => void handleRevokeAllOthers()}
                  disabled={isRevokingAllOthers}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>
                    {isRevokingAllOthers
                      ? 'កំពុងបិទ...'
                      : `បិទឧបករណ៍ផ្សេងៗទាំងអស់ (${otherSessionCount})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-slate-700 min-w-0">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="truncate">
                ឧបករណ៍បច្ចុប្បន្ន៖{' '}
                <strong className="text-slate-900">{currentDeviceInfo.deviceLabel}</strong>
              </span>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-600">
              សកម្មសរុប៖ {sessions.length} ឧបករណ៍
            </span>
          </div>

          {sessionsError && (
            <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{sessionsError}</span>
            </div>
          )}

          {isLoadingSessions && sessions.length === 0 ? (
            <div className="space-y-2.5">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-16 rounded-xl bg-slate-100 animate-pulse border border-slate-200/60"
                />
              ))}
            </div>
          ) : !sessionsError && sessions.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
              មិនមានទិន្នន័យសម័យប្រើប្រាស់សកម្មទេ។
            </div>
          ) : (
            <div className="space-y-2.5">
              {sessions.map((session) => {
                const desktop = isDesktopLabel(session.device_label);
                const isBusy = revokingId === session.id;
                return (
                  <div
                    key={session.id}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      session.is_current
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          session.is_current
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {desktop ? (
                          <Monitor className="w-5 h-5" />
                        ) : (
                          <Smartphone className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900 break-words">
                            {session.device_label}
                          </span>
                          {session.is_current && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                              ឧបករណ៍នេះ
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                          <span>
                            ចូលប្រើ៖{' '}
                            {session.created_at ? formatDateTime12h(session.created_at) : '-'}
                          </span>
                          <span>
                            ប្រើចុងក្រោយ៖{' '}
                            {session.last_used_at
                              ? formatDateTime12h(session.last_used_at)
                              : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!session.is_current && onRevokeSessionById && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(session)}
                        disabled={isBusy}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{isBusy ? 'កំពុងបិទ...' : 'បិទសម័យប្រើប្រាស់'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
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
      )}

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
