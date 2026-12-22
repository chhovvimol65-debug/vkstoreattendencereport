import React from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { CurrentUser } from '../types';
import {
  getAllowedNavItems,
  SIDEBAR_SECTIONS,
  type AppNavItem,
} from '../config/navigation';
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

  const { allAllowed } = getAllowedNavItems(actor);

  const groupedSections = SIDEBAR_SECTIONS.map((section) => ({
    ...section,
    items: allAllowed.filter((item) => item.section === section.id),
  })).filter((section) => section.items.length > 0);

  const renderNavButton = (item: AppNavItem) => {
    const Icon = item.icon;
    const isActive = currentView === item.id;
    const badgeCount =
      item.id === 'payslip'
        ? pendingPaySlipCount
        : item.id === 'dayoff'
          ? pendingDayOffCount
          : 0;

    return (
      <button
        key={item.id}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        onClick={() => onSelectView(item.id)}
        className={`group w-full min-h-[40px] flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-400 ${
          isActive
            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/50'
            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
        }`}
      >
        <span
          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors duration-150 ${
            isActive
              ? 'bg-white/15 text-white'
              : 'bg-slate-900/80 text-slate-400 group-hover:bg-slate-800 group-hover:text-slate-100'
          }`}
        >
          <Icon className="w-4 h-4" />
        </span>

        <span className="flex-1 min-w-0 font-muol text-[12.5px] leading-[1.75] truncate">
          {item.label}
        </span>

        {badgeCount > 0 && (
          <span
            className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
              isActive ? 'text-indigo-100' : 'text-amber-300'
            }`}
          >
            ({badgeCount})
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Sidebar Navigation"
      className="no-print hidden lg:flex fixed top-0 left-0 h-dvh w-[272px] bg-slate-950 text-slate-100 flex-col overflow-hidden z-50 border-r border-slate-800/75"
    >
      {/* Brand Header */}
      <div className="shrink-0 px-4 py-3.5 flex items-center gap-3 border-b border-slate-800/70">
        <div className="w-9 h-9 rounded-xl bg-indigo-600/90 flex items-center justify-center text-white shadow-sm shadow-indigo-950/60 shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[15px] tracking-tight text-white leading-snug">
            Smart Attend
          </div>
          <div className="font-muol text-[10.5px] leading-[1.65] text-slate-300 whitespace-nowrap truncate mt-0.5">
            ប្រព័ន្ធគ្រប់គ្រងវត្តមាន &amp; HR
          </div>
        </div>
      </div>

      {/* Scrollable Grouped Navigation */}
      <nav
        aria-label="Primary Navigation"
        className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3 [scrollbar-width:thin] [scrollbar-color:rgba(148,163,184,0.25)_transparent]"
      >
        {groupedSections.map((section, idx) => (
          <div
            key={section.id}
            className={idx > 0 ? 'pt-3 border-t border-slate-800/60' : undefined}
          >
            <div className="px-2.5 pb-1 font-muol text-[10.5px] leading-[1.7] text-slate-400 truncate">
              {section.label}
            </div>
            <div className="flex flex-col gap-0.5">
              {section.items.map((item) => renderNavButton(item))}
            </div>
          </div>
        ))}
      </nav>

      {/* Pinned User Footer Profile */}
      <div className="shrink-0 px-3 py-2.5 border-t border-slate-800/70 bg-slate-900/40">
        <div className="flex items-center justify-between gap-2.5 px-1.5 py-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-200 flex items-center justify-center font-bold text-xs shrink-0">
              {currentUser?.employee?.name ? currentUser.employee.name.charAt(0) : 'U'}
            </div>
            <div className="min-w-0">
              <div className="font-muol text-[12.5px] leading-[1.65] text-white truncate">
                {currentUser?.employee?.name || 'អ្នកប្រើប្រាស់'}
              </div>
              <div className="text-[11px] leading-[1.45] text-slate-300 truncate flex items-center gap-1.5">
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
            className="min-h-[40px] min-w-[40px] p-2 text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors duration-150 shrink-0 cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-indigo-400"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
