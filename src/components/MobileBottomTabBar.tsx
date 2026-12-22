import React from 'react';
import { LayoutGrid } from 'lucide-react';
import type { CurrentUser } from '../types';
import { getMobileQuickTabs } from '../config/navigation';

interface MobileBottomTabBarProps {
  currentUser: CurrentUser;
  currentView: string;
  mobileShowHome: boolean;
  pendingPaySlipCount?: number;
  pendingDayOffCount?: number;
  onGoHome: () => void;
  onSelectView: (viewId: string) => void;
}

export const MobileBottomTabBar: React.FC<MobileBottomTabBarProps> = ({
  currentUser,
  currentView,
  mobileShowHome,
  pendingPaySlipCount = 0,
  pendingDayOffCount = 0,
  onGoHome,
  onSelectView,
}) => {
  const actor = currentUser.employee;
  const quickTabs = getMobileQuickTabs(actor, 3);
  const totalCols = 1 + quickTabs.length;
  const gridColsClass =
    totalCols === 4
      ? 'grid-cols-4'
      : totalCols === 3
        ? 'grid-cols-3'
        : totalCols === 2
          ? 'grid-cols-2'
          : 'grid-cols-1';

  const getBadgeCount = (id: string): number => {
    if (id === 'payslip') return pendingPaySlipCount;
    if (id === 'dayoff') return pendingDayOffCount;
    return 0;
  };

  return (
    <nav
      aria-label="ម៉ឺនុយរហ័សខាងក្រោម"
      className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 pb-[env(safe-area-inset-bottom)]"
    >
      <div className={`grid ${gridColsClass} items-center h-[60px] max-w-2xl mx-auto px-1`}>
        {/* Home / App Launcher Tab */}
        <button
          type="button"
          onClick={onGoHome}
          aria-current={mobileShowHome ? 'page' : undefined}
          className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 px-1 cursor-pointer active:scale-[0.95] transition-transform focus-visible:outline-2 focus-visible:outline-indigo-500 ${
            mobileShowHome ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {mobileShowHome && (
            <span
              aria-hidden="true"
              className="absolute top-0 w-7 h-0.5 rounded-full bg-indigo-600"
            />
          )}
          <LayoutGrid className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
            ទំព័រដើម
          </span>
        </button>

        {/* Role-Filtered Quick Tabs */}
        {quickTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = !mobileShowHome && currentView === tab.id;
          const badgeCount = getBadgeCount(tab.id);

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectView(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 px-1 cursor-pointer active:scale-[0.95] transition-transform focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                isActive ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-7 h-0.5 rounded-full bg-indigo-600"
                />
              )}
              <div className="relative">
                <Icon className="w-5 h-5 shrink-0" />
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} កិច្ចការរង់ចាំ`}
                    className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono tabular-nums font-bold flex items-center justify-center ring-1 ring-white"
                  >
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
                {tab.tabLabel}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
