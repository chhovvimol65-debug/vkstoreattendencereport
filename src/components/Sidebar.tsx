import React from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { CurrentUser } from '../types';
import { getAllowedNavItems, type AppNavItem } from '../config/navigation';
import { useFeedback } from './ui/FeedbackSystem';

interface SidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
  currentUser: CurrentUser | null;
  onLogout: () => void;
  pendingPaySlipCount?: number;
  pendingDayOffCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onSelectView,
  currentUser,
  onLogout,
  pendingPaySlipCount = 0,
  pendingDayOffCount = 0,
}) => {
  const { confirm, toast } = useFeedback();
  const actor = currentUser?.employee || 'Staff';

  const handleLogoutClick = async () => {
    const decision = await confirm({
      title: 'បញ្ជាក់ការចាកចេញពីប្រព័ន្ធ',
      message: `តើអ្នកពិតជាចង់ចាកចេញពីគណនី "${currentUser?.employee?.name || 'អ្នកប្រើប្រាស់'}" មែនទេ?`,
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

  const { mainItems: allowedMainItems, systemItems: allowedSystemItems } =
    getAllowedNavItems(actor);

  const renderNavButton = (item: AppNavItem, variant: 'main' | 'system' = 'main') => {
    const Icon = item.icon;
    const isActive = currentView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => onSelectView(item.id)}
        className={`group relative overflow-hidden w-full flex items-center gap-2.5 px-3 rounded-xl text-[14.5px] [@media(max-height:600px)]:text-xs transition-colors duration-200 text-left whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-400 ${
          variant === 'main'
            ? 'flex-1 max-h-14 min-h-8 [@media(max-height:760px)]:max-h-11 [@media(max-height:600px)]:min-h-6.5 [@media(max-height:600px)]:max-h-8'
            : 'py-2 [@media(max-height:760px)]:py-1.5 [@media(max-height:600px)]:py-1'
        } ${
          isActive
            ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-md shadow-indigo-950/60 border border-indigo-400/30'
            : variant === 'system'
              ? 'bg-slate-900/70 text-slate-200 border border-slate-800/80 hover:border-indigo-500/40'
              : 'text-slate-200 border border-transparent hover:border-slate-700/70'
        }`}
      >
        {/* Full-height Slide-Down Drop Curtain (covers 100% height edge-to-edge with zero gap) */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 -translate-y-full group-hover:translate-y-0 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none motion-reduce:hidden ${
            isActive
              ? 'bg-gradient-to-b from-white/15 via-white/5 to-transparent'
              : 'bg-gradient-to-b from-indigo-500/20 via-indigo-500/10 to-slate-800/95'
          }`}
        />

        {/* Icon Container */}
        <span
          className={`relative z-10 w-7 h-7 [@media(max-height:600px)]:w-5 [@media(max-height:600px)]:h-5 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105 ${
            isActive
              ? 'bg-white/20 text-white'
              : variant === 'system'
                ? 'bg-slate-800 text-slate-300 border border-slate-700/70 group-hover:bg-indigo-500/25 group-hover:text-white group-hover:border-indigo-400/40'
                : 'bg-slate-800/60 text-slate-400 group-hover:bg-indigo-500/25 group-hover:text-white'
          }`}
        >
          <Icon className="w-4 h-4 [@media(max-height:600px)]:w-3.5 [@media(max-height:600px)]:h-3.5" />
        </span>

        {/* Slide-Down / Drop Khmer OS Muol Text Slot */}
        <span className="relative z-10 flex-1 min-w-0 overflow-hidden h-8 [@media(max-height:600px)]:h-6">
          <span className="block truncate font-muol leading-8 [@media(max-height:600px)]:leading-6 translate-y-0 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-full motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
            {item.label}
          </span>
          <span
            aria-hidden="true"
            className="block truncate font-muol leading-8 [@media(max-height:600px)]:leading-6 absolute inset-0 text-white -translate-y-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 motion-reduce:hidden"
          >
            {item.label}
          </span>
        </span>

        {item.id === 'payslip' && pendingPaySlipCount > 0 && (
          <span
            className={`relative z-10 text-xs font-mono tabular-nums font-bold shrink-0 ${
              isActive ? 'text-indigo-100' : 'text-amber-300'
            }`}
          >
            ({pendingPaySlipCount})
          </span>
        )}
        {item.id === 'dayoff' && pendingDayOffCount > 0 && (
          <span
            className={`relative z-10 text-xs font-mono tabular-nums font-bold shrink-0 ${
              isActive ? 'text-indigo-100' : 'text-amber-300'
            }`}
          >
            ({pendingDayOffCount})
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Sidebar Navigation"
      className="no-print hidden lg:flex fixed top-0 left-0 h-dvh w-64 bg-slate-950 text-slate-100 flex-col overflow-hidden z-50 border-r border-slate-800/90"
    >
      {/* Brand Header */}
      <div className="shrink-0 px-4 py-3.5 [@media(max-height:760px)]:py-2.5 [@media(max-height:600px)]:py-2 flex items-center justify-between border-b border-slate-800/80 bg-slate-900/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 [@media(max-height:600px)]:w-8 [@media(max-height:600px)]:h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-950/70 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[15px] tracking-tight text-white leading-tight truncate">
              Smart Attend
            </div>
            <div className="font-muol text-xs text-slate-300 truncate mt-0.5">
              ប្រព័ន្ធគ្រប់គ្រងវត្តមាន &amp; HR
            </div>
          </div>
        </div>
      </div>

        {/* Primary Navigation Zone (Fills vertical height cleanly with zero gap & zero scroll) */}
        <nav
          aria-label="Primary Navigation"
          className="flex-1 min-h-0 overflow-hidden px-3 py-3 [@media(max-height:760px)]:py-2 [@media(max-height:600px)]:py-1.5 flex flex-col"
        >
          <div className="flex-1 min-h-0 flex flex-col gap-1 [@media(max-height:600px)]:gap-0.5">
            {allowedMainItems.map((item) => renderNavButton(item, 'main'))}
          </div>
        </nav>

        {/* Pinned System Settings Zone (Anchored cleanly above User Profile) */}
        {allowedSystemItems.length > 0 && (
          <nav
            aria-label="ការកំណត់ និងប្រព័ន្ធ"
            className="shrink-0 px-3 py-2.5 [@media(max-height:760px)]:py-2 [@media(max-height:600px)]:py-1.5 border-t border-slate-800/80 bg-slate-900/50"
          >
            <div className="px-2.5 pb-1.5 [@media(max-height:600px)]:pb-1 font-muol text-xs text-slate-300">
              ការកំណត់ និងប្រព័ន្ធ
            </div>
            <div className="flex flex-col gap-1 [@media(max-height:600px)]:gap-0.5">
              {allowedSystemItems.map((item) => renderNavButton(item, 'system'))}
            </div>
          </nav>
        )}

        {/* User Footer Profile */}
        <div className="shrink-0 p-2.5 [@media(max-height:760px)]:p-2 [@media(max-height:600px)]:p-1.5 border-t border-slate-800/80 bg-slate-900/80">
          <div className="flex items-center justify-between gap-2 p-2 [@media(max-height:600px)]:p-1.5 rounded-xl bg-slate-950/80 border border-slate-800/90">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 flex items-center justify-center font-bold text-sm shrink-0">
                {currentUser?.employee?.name ? currentUser.employee.name.charAt(0) : 'U'}
              </div>
              <div className="min-w-0">
                <div className="font-muol text-sm text-white truncate">
                  {currentUser?.employee?.name || 'អ្នកប្រើប្រាស់'}
                </div>
                <div className="text-xs text-slate-300 truncate flex items-center gap-1.5">
                  <span className="font-mono tabular-nums text-indigo-300 font-semibold">
                    {currentUser?.employee?.emp_id || 'EMP'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300 font-semibold">
                    {currentUser?.employee?.role || 'Staff'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              title="ចាកចេញ (Logout)"
              aria-label="ចាកចេញ"
              className="min-h-[38px] min-w-[38px] p-1.5 text-slate-300 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors duration-150 shrink-0 cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-indigo-400"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
  );
};
