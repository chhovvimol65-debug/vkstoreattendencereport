import React from 'react';
import type { CurrentUser } from '../types';
import { getAllowedNavItems, type AppNavItem } from '../config/navigation';

interface MobileAppHomeProps {
  currentUser: CurrentUser;
  currentView: string;
  pendingPaySlipCount?: number;
  pendingDayOffCount?: number;
  onSelectApp: (viewId: string) => void;
}

export const MobileAppHome: React.FC<MobileAppHomeProps> = ({
  currentUser,
  currentView,
  pendingPaySlipCount = 0,
  pendingDayOffCount = 0,
  onSelectApp,
}) => {
  const actor = currentUser.employee;
  const { mainItems, systemItems } = getAllowedNavItems(actor);

  const getItemBadgeCount = (id: string): number => {
    if (id === 'payslip') return pendingPaySlipCount;
    if (id === 'dayoff') return pendingDayOffCount;
    return 0;
  };

  const renderAppTile = (item: AppNavItem) => {
    const Icon = item.icon;
    const badgeCount = getItemBadgeCount(item.id);
    const isLastActive = currentView === item.id;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectApp(item.id)}
        className={`group relative min-h-[96px] p-2.5 rounded-2xl bg-white border transition-all duration-150 flex flex-col items-center justify-center gap-2 cursor-pointer active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
          isLastActive
            ? item.activeRingClass
            : 'border-slate-200/90 hover:border-slate-300 shadow-2xs'
        }`}
      >
        <div className="relative">
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${item.tileClass}`}
          >
            <Icon className="w-6 h-6" />
          </div>
          {badgeCount > 0 && (
            <span
              aria-label={`${badgeCount} កិច្ចការរង់ចាំ`}
              className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-mono tabular-nums font-bold flex items-center justify-center ring-2 ring-white"
            >
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </div>
        <span className="text-[12.5px] sm:text-[13px] font-semibold text-slate-800 leading-snug text-center line-clamp-2">
          {item.mobileLabel}
        </span>
      </button>
    );
  };

  return (
    <section
      aria-label="ម៉ឺនុយកម្មវិធីលើទូរស័ព្ទ"
      className="no-print lg:hidden space-y-5 pb-2"
    >
      {/* Primary Apps Icon Grid */}
      {mainItems.length > 0 && (
        <div className="space-y-2.5">
          <div className="px-1 flex items-center justify-between">
            <h2 className="font-muol text-sm text-slate-800">មុខងារប្រើប្រាស់</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {mainItems.length} កម្មវិធី
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-4">
            {mainItems.map((item) => renderAppTile(item))}
          </div>
        </div>
      )}

      {/* System Apps Icon Grid */}
      {systemItems.length > 0 && (
        <div className="space-y-2.5">
          <div className="px-1">
            <h2 className="font-muol text-sm text-slate-800">ការកំណត់ និងប្រព័ន្ធ</h2>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 sm:gap-4">
            {systemItems.map((item) => renderAppTile(item))}
          </div>
        </div>
      )}
    </section>
  );
};
