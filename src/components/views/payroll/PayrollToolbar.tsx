import React from 'react';
import { Archive, Banknote, History, Play } from 'lucide-react';

interface PayrollToolbarProps {
  monthVal: string;
  isMonthClosed: boolean;
  monthDraftsCount: number;
  historicalMonthCount: number;
  activeLoanCount: number;
  modificationsCount: number;
  canManageLoans: boolean;
  canViewModHistory: boolean;
  showPayrollHistory: boolean;
  showLoansPanel: boolean;
  showModHistory: boolean;
  onSelectGenerateTab: () => void;
  onSelectHistoryTab: () => void;
  onSelectLoansTab: () => void;
  onToggleModHistory: () => void;
  onMonthChange: (newMonth: string) => void;
}

export const PayrollToolbar: React.FC<PayrollToolbarProps> = ({
  monthVal,
  isMonthClosed,
  monthDraftsCount,
  historicalMonthCount,
  activeLoanCount,
  modificationsCount,
  canManageLoans,
  canViewModHistory,
  showPayrollHistory,
  showLoansPanel,
  showModHistory,
  onSelectGenerateTab,
  onSelectHistoryTab,
  onSelectLoansTab,
  onToggleModHistory,
  onMonthChange,
}) => {
  return (
    <div className="no-print bg-white border border-slate-200 rounded-2xl p-1.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
      {/* Left: Module Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl self-start xl:self-auto">
        <button
          type="button"
          onClick={onSelectGenerateTab}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
            !showLoansPanel && !showModHistory && !showPayrollHistory
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Play className="w-3.5 h-3.5 shrink-0" />
          <span>គណនាប្រាក់ខែ</span>
        </button>

        <button
          type="button"
          onClick={onSelectHistoryTab}
          className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
            showPayrollHistory
              ? 'bg-white text-indigo-700 shadow-xs'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Archive className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">ប្រវត្តិប្រាក់បៀវត្សរ៍ ({historicalMonthCount})</span>
        </button>

        {canManageLoans && (
          <button
            type="button"
            onClick={onSelectLoansTab}
            className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              showLoansPanel
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">គ្រប់គ្រងប្រាក់កម្ចី ({activeLoanCount})</span>
          </button>
        )}
      </div>

      {/* Right: Accounting Month Switcher & Adjustment History (Shifted Right) */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 ml-auto shrink-0">
        {!showPayrollHistory && (
          <div className="min-h-[40px] inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[12.5px] font-bold text-slate-600 whitespace-nowrap">
              ខែគណនេយ្យ
            </span>
            <input
              type="month"
              value={monthVal}
              onChange={(e) => onMonthChange(e.target.value)}
              className="text-[13px] font-mono font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
            />
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span
              className={`text-[12.5px] font-bold whitespace-nowrap tabular-nums ${
                isMonthClosed
                  ? 'text-emerald-700'
                  : monthDraftsCount > 0
                    ? 'text-amber-700'
                    : 'text-slate-500'
              }`}
            >
              {isMonthClosed
                ? 'បិទបញ្ជីរួច'
                : monthDraftsCount > 0
                  ? `Draft (${monthDraftsCount})`
                  : 'មិនទាន់គណនា'}
            </span>
          </div>
        )}

        {canViewModHistory && (
          <button
            type="button"
            onClick={onToggleModHistory}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 border focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              showModHistory
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              {showModHistory
                ? 'ត្រឡប់ទៅផ្ទាំងប្រាក់ខែ'
                : `ប្រវត្តិកែតម្រូវ (${modificationsCount})`}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
