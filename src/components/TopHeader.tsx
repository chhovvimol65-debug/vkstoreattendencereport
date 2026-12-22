import React, { useState } from 'react';
import { ChevronLeft, ShieldCheck, Calendar, UserCheck, RefreshCw, LogOut } from 'lucide-react';
import { CurrentUser } from '../types';
import { formatKhmerDate } from '../utils/helpers';
import { VIEW_TITLES } from '../config/navigation';
import { useFeedback } from './ui/FeedbackSystem';

interface TopHeaderProps {
  currentView: string;
  currentUser: CurrentUser | null;
  mobileShowHome: boolean;
  onGoMobileHome: () => void;
  onLogout?: () => void;
  onRefresh?: () => Promise<void> | void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  currentView,
  currentUser,
  mobileShowHome,
  onGoMobileHome,
  onLogout,
  onRefresh,
}) => {
  const { confirm, toast } = useFeedback();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const titleEntry = VIEW_TITLES[currentView] || {
    full: 'ផ្ទាំងគ្រប់គ្រង',
    short: 'ផ្ទាំងគ្រប់គ្រង',
  };
  const todayKhmer = formatKhmerDate(new Date());
  const userName = currentUser?.employee?.name || 'អ្នកប្រើប្រាស់';
  const userRole = currentUser?.employee?.role || 'Staff';

  const handleManualRefresh = async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
      toast({
        type: 'success',
        title: 'ធ្វើបច្ចុប្បន្នភាពទិន្នន័យរួចរាល់',
        message: 'ទិន្នន័យចុងក្រោយត្រូវបានទាញយកពី Database។',
        durationMs: 2800,
      });
    } catch (err) {
      toast({
        type: 'error',
        title: 'មិនអាចធ្វើបច្ចុប្បន្នភាពទិន្នន័យបានទេ',
        message:
          err instanceof Error
            ? err.message
            : 'សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត ហើយព្យាយាមម្តងទៀត។',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleMobileLogoutClick = async () => {
    if (!onLogout) return;
    const decision = await confirm({
      title: 'បញ្ជាក់ការចាកចេញពីប្រព័ន្ធ',
      message: `តើអ្នកពិតជាចង់ចាកចេញពីគណនី "${userName}" មែនទេ?`,
      tone: 'warning',
      confirmText: 'យល់ព្រម ចាកចេញ',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;
    onLogout();
    toast({
      type: 'info',
      title: 'បានចាកចេញពីប្រព័ន្ធដោយជោគជ័យ',
      durationMs: 2800,
    });
  };

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-4 lg:px-8 py-2 sm:py-2.5 lg:py-3.5 flex items-center justify-between gap-2 sm:gap-4">
      {/* Left: Mobile App Bar (Home Brand or Back Button + Short Title) & Desktop Full Title */}
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
        {mobileShowHome ? (
          <div className="lg:hidden flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm text-slate-900 leading-tight truncate">
                Smart Attend
              </div>
              <div className="font-muol text-[11px] text-slate-500 leading-tight truncate">
                ប្រព័ន្ធវត្តមាន
              </div>
            </div>
          </div>
        ) : (
          <div className="lg:hidden flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={onGoMobileHome}
              className="min-h-[44px] px-1.5 sm:px-2 -ml-1 rounded-xl text-indigo-700 hover:bg-indigo-50 active:scale-[0.97] flex items-center gap-0.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer shrink-0 whitespace-nowrap"
              aria-label="ត្រឡប់ទៅទំព័រដើម App"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span>ទំព័រដើម</span>
            </button>
            <span className="text-slate-300 shrink-0" aria-hidden="true">
              /
            </span>
            <h1 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              {titleEntry.short}
            </h1>
          </div>
        )}

        {/* Desktop Title (100% Preserved) */}
        <h1 className="hidden lg:block text-xl font-bold text-slate-900 truncate">
          {titleEntry.full}
        </h1>
      </div>

      {/* Right: Khmer Date (md+), User + Role, Mobile-Only Log out next to User, Manual Refresh */}
      <div className="flex items-center gap-1.5 sm:gap-3 lg:gap-4 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-sm font-medium text-slate-700 whitespace-nowrap">
          <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{todayKhmer}</span>
        </div>

        <span className="hidden md:inline text-slate-400" aria-hidden="true">
          |
        </span>

        <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm whitespace-nowrap shrink-0">
          <UserCheck className="w-4 h-4 text-indigo-700 shrink-0 hidden min-[380px]:block" />
          <span className="font-bold text-slate-900 truncate max-w-[66px] sm:max-w-[140px] lg:max-w-none">
            {userName}
          </span>
          <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="font-bold text-indigo-700 hidden sm:inline">{userRole}</span>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={() => void handleMobileLogoutClick()}
            title="ចាកចេញ (Log out)"
            aria-label="ចាកចេញពីគណនី"
            className="lg:hidden min-h-[44px] px-2 sm:px-2.5 rounded-xl border border-rose-200 bg-rose-50/80 hover:bg-rose-100 active:scale-[0.97] text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Log out</span>
          </button>
        )}

        {onRefresh && (
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={isRefreshing}
            title="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ (Refresh)"
            aria-label="ធ្វើបច្ចុប្បន្នភាពទិន្នន័យ"
            className="min-h-[44px] min-w-[44px] p-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50/70 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
        )}
      </div>
    </header>
  );
};
