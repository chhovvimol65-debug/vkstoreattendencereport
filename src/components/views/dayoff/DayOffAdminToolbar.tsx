import React from 'react';
import {
  ArrowLeftRight,
  CalendarCheck2,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { DayOffScheduleConfig, DayOffSelectionMode } from '../../../types';
import { DayOffTab, shiftMonth } from './dayoff.logic';

interface DayOffAdminToolbarProps {
  todayOffCount: number;
  dayOffConfig: DayOffScheduleConfig;
  activeTab: DayOffTab;
  pendingMonthSubmissionsCount: number;
  pendingSwapsCount: number;
  selectedMonth: string;
  selectedDept: string;
  activeEmployeesCount: number;
  departmentOptions: string[];
  searchQuery: string;
  currentMonthWindowIsOpen: boolean;
  overQuotaCount: number;
  onlyOverQuota: boolean;
  onOpenDirectSwap: () => void;
  onExportRoster: () => void;
  onSetActiveTab: (tab: DayOffTab) => void;
  onChangeMonth: (updater: (prev: string) => string) => void;
  onSetSelectedMonth: (month: string) => void;
  onSetSelectedDept: (dept: string) => void;
  onSetSearchQuery: (q: string) => void;
  onUpdatePolicy: (policy: {
    monthlyQuotaDays?: number;
    maxConcurrentOff?: number;
    selectionMode?: DayOffSelectionMode;
  }) => void;
  onSelectSelectionMode: (mode: DayOffSelectionMode) => void;
  onToggleOnlyOverQuota: () => void;
  onClearMonthOverrides: () => void;
}

export const DayOffAdminToolbar: React.FC<DayOffAdminToolbarProps> = ({
  todayOffCount,
  dayOffConfig,
  activeTab,
  pendingMonthSubmissionsCount,
  pendingSwapsCount,
  selectedMonth,
  selectedDept,
  activeEmployeesCount,
  departmentOptions,
  searchQuery,
  currentMonthWindowIsOpen,
  overQuotaCount,
  onlyOverQuota,
  onOpenDirectSwap,
  onExportRoster,
  onSetActiveTab,
  onChangeMonth,
  onSetSelectedMonth,
  onSetSelectedDept,
  onSetSearchQuery,
  onUpdatePolicy,
  onSelectSelectionMode,
  onToggleOnlyOverQuota,
  onClearMonthOverrides,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5">
      {/* Row 1: Title + Utility Action Buttons */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <CalendarRange className="w-5 h-5 text-indigo-600 shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              កាលវិភាគប្រចាំខែ (Day Off Roster)
            </h2>
          </div>
          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>គ្រប់គ្រងថ្ងៃឈប់ថេរ ឬពិនិត្យសំណើដើមខែ (ថ្ងៃទី ០១–០៥)</span>
            <span className="text-slate-300 select-none" aria-hidden="true">
              |
            </span>
            <span className="font-mono tabular-nums text-sky-700 font-semibold whitespace-nowrap">
              ឈប់ថ្ងៃនេះ {todayOffCount} នាក់
            </span>
            <span className="text-slate-300 select-none" aria-hidden="true">
              |
            </span>
            <span className="font-mono tabular-nums font-medium text-slate-700 whitespace-nowrap">
              កូតា {dayOffConfig.monthlyQuotaDays} ថ្ងៃ/ខែ
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={onOpenDirectSwap}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span>ប្តូរថ្ងៃឈប់</span>
          </button>

          <button
            type="button"
            onClick={onExportRoster}
            className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>ព្រីន</span>
          </button>
        </div>
      </div>

      {/* Row 2: Segmented Navigation Tabs + Month & Search Filters */}
      <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80 self-start overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => onSetActiveTab('calendar')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'calendar'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ប្រតិទិនប្រចាំខែ
          </button>
          <button
            type="button"
            onClick={() => onSetActiveTab('submissions')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'submissions'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>សំណើដើមខែ (1–5)</span>
            {pendingMonthSubmissionsCount > 0 && (
              <span className="font-mono tabular-nums text-xs font-bold text-amber-700">
                ({pendingMonthSubmissionsCount})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSetActiveTab('swaps')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'swaps'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>សំណើប្តូរថ្ងៃឈប់</span>
            {pendingSwapsCount > 0 && (
              <span className="font-mono tabular-nums text-xs font-bold text-amber-700">
                ({pendingSwapsCount})
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Month Navigator */}
          <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl overflow-hidden h-9">
            <button
              type="button"
              onClick={() => onChangeMonth((m) => shiftMonth(m, -1))}
              aria-label="ខែមុន"
              className="px-2 h-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) onSetSelectedMonth(e.target.value);
              }}
              className="bg-transparent px-1.5 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-800 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onChangeMonth((m) => shiftMonth(m, 1))}
              aria-label="ខែបន្ទាប់"
              className="px-2 h-full text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Department Filter */}
          <select
            value={selectedDept}
            onChange={(e) => onSetSelectedDept(e.target.value)}
            className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">គ្រប់នាយកដ្ឋាន ({activeEmployeesCount})</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>

          {/* Employee Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSetSearchQuery(e.target.value)}
              placeholder="ស្វែងរកឈ្មោះ ឬកូដ..."
              className="h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 w-44 sm:w-48 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Row 3: Guardrail Policy Rules & Quick Reset */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 no-print">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <label htmlFor="dayoff-quota-input" className="whitespace-nowrap font-medium">
              កូតា/ខែ:
            </label>
            <input
              id="dayoff-quota-input"
              type="number"
              min={0}
              max={31}
              value={dayOffConfig.monthlyQuotaDays}
              onChange={(e) => onUpdatePolicy({ monthlyQuotaDays: Number(e.target.value) })}
              className="w-14 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-center font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <span>ថ្ងៃ</span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="dayoff-max-input" className="whitespace-nowrap font-medium">
              ព្រមានជាន់គ្នា ≥
            </label>
            <input
              id="dayoff-max-input"
              type="number"
              min={1}
              max={50}
              value={dayOffConfig.maxConcurrentOff}
              onChange={(e) => onUpdatePolicy({ maxConcurrentOff: Number(e.target.value) })}
              className="w-14 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-center font-mono tabular-nums font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <span>នាក់</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="whitespace-nowrap font-medium text-slate-600">
              បុគ្គលិកជ្រើសថ្ងៃ:
            </span>
            <div
              className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80"
              role="group"
              aria-label="បិទ ឬ បើកការជ្រើសរើសថ្ងៃ Day Off របស់បុគ្គលិក"
            >
              <button
                type="button"
                onClick={() => onSelectSelectionMode('auto')}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  dayOffConfig.selectionMode === 'auto'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                ស្វ័យប្រវត្តិ (1–5)
              </button>
              <button
                type="button"
                onClick={() => onSelectSelectionMode('open')}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  dayOffConfig.selectionMode === 'open'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                បើក
              </button>
              <button
                type="button"
                onClick={() => onSelectSelectionMode('closed')}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  dayOffConfig.selectionMode === 'closed'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                បិទ
              </button>
            </div>
            <span
              className={`inline-flex items-center gap-1 min-w-[116px] text-[13px] font-semibold whitespace-nowrap ${
                currentMonthWindowIsOpen ? 'text-emerald-700' : 'text-slate-600'
              }`}
            >
              {currentMonthWindowIsOpen ? (
                <>
                  <CalendarCheck2 className="w-4 h-4 shrink-0" />
                  <span>កំពុងបើកថ្ងៃនេះ</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>កំពុងបិទថ្ងៃនេះ</span>
                </>
              )}
            </span>
          </div>

          {overQuotaCount > 0 && (
            <button
              type="button"
              onClick={onToggleOnlyOverQuota}
              className={`px-3 py-1.5 rounded-lg border text-[13px] font-semibold cursor-pointer transition-colors ${
                onlyOverQuota
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
              }`}
            >
              លើសកូតា ({overQuotaCount})
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onClearMonthOverrides}
          className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 text-[13px] font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>កំណត់ខែនេះតាមលំនាំដើម</span>
        </button>
      </div>
    </div>
  );
};
