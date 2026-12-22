import React from 'react';
import {
  ArrowLeftRight,
  CalendarCheck2,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Printer,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import {
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  DayOffSwapRequest,
} from '../../../types';
import {
  getEarlyMonthSubmissionWindowState,
  getEmployeeMonthDayOffSummary,
  getKhmerWeekdayShort,
  getWeekdayOfIsoDate,
  resolveEmployeeDayOffStatus,
} from '../../../services/dayOff';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { DayOffTab, SwapErrors, formatDisplayDateDDMMYYYY, shiftMonth } from './dayoff.logic';

interface PersonalDayOffViewProps {
  myEmpId: string;
  myEmpName: string;
  departmentLabel: string;
  todayStr: string;
  selectedMonth: string;
  effectiveStoreName: string;
  monthStartDisplay: string;
  monthEndDisplay: string;
  dayOffConfig: DayOffScheduleConfig;
  windowState: ReturnType<typeof getEarlyMonthSubmissionWindowState>;
  mySubmission: DayOffPreferenceSubmission | null;
  mySummary: ReturnType<typeof getEmployeeMonthDayOffSummary>;
  activeTab: DayOffTab;
  pendingSwapsCount: number;
  visibleSwaps: DayOffSwapRequest[];
  personalCalendarCells: Array<{ dateStr: string | null }>;
  canEditPersonalPreferences: boolean;
  personalDraftDates: string[];
  personalNote: string;
  attendanceSet: Set<string>;
  approvedLeaveSet: Set<string>;
  isSwapModalOpen: boolean;
  swapDateA: string;
  swapDateB: string;
  swapReason: string;
  swapErrors: SwapErrors;
  swapFormRef: React.RefObject<HTMLFormElement | null>;
  onSetActiveTab: (tab: DayOffTab) => void;
  onChangeMonth: (updater: (prev: string) => string) => void;
  onSetSelectedMonth: (m: string) => void;
  onTogglePersonalDate: (dateStr: string) => void;
  onSetPersonalDraftDates: (dates: string[]) => void;
  onSetPersonalNote: (note: string) => void;
  onSubmitPersonalPreferences: () => void;
  onOpenSwapModal: (mode: 'direct' | 'request', presetEmpId?: string, presetDate?: string) => void;
  onAttemptCloseSwapModal: () => void;
  onConfirmSwap: (e: React.FormEvent) => void;
  onSetSwapDateA: (val: string) => void;
  onSetSwapDateB: (val: string) => void;
  onSetSwapReason: (val: string) => void;
  onClearSwapErrors: (fields: Array<'dateA' | 'dateB'>) => void;
}

export const PersonalDayOffView: React.FC<PersonalDayOffViewProps> = ({
  myEmpId,
  myEmpName,
  departmentLabel,
  todayStr,
  selectedMonth,
  effectiveStoreName,
  monthStartDisplay,
  monthEndDisplay,
  dayOffConfig,
  windowState,
  mySubmission,
  mySummary,
  activeTab,
  pendingSwapsCount,
  visibleSwaps,
  personalCalendarCells,
  canEditPersonalPreferences,
  personalDraftDates,
  personalNote,
  attendanceSet,
  approvedLeaveSet,
  isSwapModalOpen,
  swapDateA,
  swapDateB,
  swapReason,
  swapErrors,
  swapFormRef,
  onSetActiveTab,
  onChangeMonth,
  onSetSelectedMonth,
  onTogglePersonalDate,
  onSetPersonalDraftDates,
  onSetPersonalNote,
  onSubmitPersonalPreferences,
  onOpenSwapModal,
  onAttemptCloseSwapModal,
  onConfirmSwap,
  onSetSwapDateA,
  onSetSwapDateB,
  onSetSwapReason,
  onClearSwapErrors,
}) => {
  const myTodayOff = resolveEmployeeDayOffStatus(myEmpId, todayStr, dayOffConfig).isDayOff;
  const isFinalized = mySubmission?.status === 'Finalized';
  const isPending = mySubmission?.status === 'Pending';

  return (
    <>
      <div className="space-y-5 no-print">
        {/* Personal Header & Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <CalendarRange className="w-5 h-5 text-indigo-600 shrink-0" />
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  កាលវិភាគប្រចាំខែរបស់ខ្ញុំ
                </h2>
              </div>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-slate-700 whitespace-nowrap">
                  {myEmpName} ({myEmpId})
                </span>
                <span className="text-slate-300 select-none" aria-hidden="true">
                  |
                </span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  កូតា {dayOffConfig.monthlyQuotaDays} ថ្ងៃ/ខែ
                </span>
                <span className="text-slate-300 select-none" aria-hidden="true">
                  |
                </span>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    isFinalized
                      ? 'text-emerald-700'
                      : isPending
                        ? 'text-amber-700'
                        : windowState.isOpen
                          ? 'text-indigo-700'
                          : 'text-slate-600'
                  }`}
                >
                  {isFinalized
                    ? 'បាន Set ផ្លូវការ'
                    : isPending
                      ? 'បានផ្ញើសំណើ (រង់ចាំ Admin Set)'
                      : windowState.phase === 'admin_open'
                        ? 'Admin បើកឱ្យជ្រើសថ្ងៃឈប់'
                        : windowState.isOpen
                          ? 'បើកជ្រើសថ្ងៃទី ០១–០៥'
                          : windowState.phase === 'admin_closed'
                            ? 'Admin បានបិទការជ្រើសរើស'
                            : myTodayOff
                              ? 'ថ្ងៃនេះជា Day Off របស់អ្នក'
                              : 'កាលវិភាគផ្ទាល់ខ្លួន'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenSwapModal('request', myEmpId)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <span>ស្នើប្តូរថ្ងៃឈប់</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>ព្រីន</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80 self-start">
              <button
                type="button"
                onClick={() => onSetActiveTab('calendar')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'calendar'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ប្រតិទិនរបស់ខ្ញុំ
              </button>
              <button
                type="button"
                onClick={() => onSetActiveTab('swaps')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'swaps'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>ប្រវត្តិសំណើប្តូរថ្ងៃ</span>
                {pendingSwapsCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-bold text-amber-700">
                    ({pendingSwapsCount})
                  </span>
                )}
              </button>
            </div>

            <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl overflow-hidden self-start sm:self-auto">
              <button
                type="button"
                onClick={() => onChangeMonth((m) => shiftMonth(m, -1))}
                aria-label="ខែមុន"
                className="p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) onSetSelectedMonth(e.target.value);
                }}
                className="bg-transparent px-2 py-1.5 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onChangeMonth((m) => shiftMonth(m, 1))}
                aria-label="ខែបន្ទាប់"
                className="p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Early-Month Window Banner */}
          {isFinalized ? (
            <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Admin បានអនុម័ត និង Set ថ្ងៃ Day Off របស់អ្នកជាផ្លូវការសម្រាប់ខែ{' '}
                <span className="font-mono font-bold">{selectedMonth}</span> រួចរាល់ហើយ។
              </span>
            </div>
          ) : windowState.isOpen ? (
            <div className="px-4 py-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2.5">
                <CalendarCheck2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  {windowState.phase === 'admin_open' ? (
                    <>
                      Admin បានបើកឱ្យជ្រើសរើសថ្ងៃ Day Off បន្ថែម — សូមចុចលើថ្ងៃក្នុងប្រតិទិនខាងក្រោមរហូតដល់{' '}
                      <span className="font-mono font-bold">{dayOffConfig.monthlyQuotaDays}</span> ថ្ងៃ រួចចុចផ្ញើសំណើទៅ Admin។
                    </>
                  ) : (
                    <>
                      បើកឱ្យជ្រើសរើសថ្ងៃ Day Off ដើមខែ (ថ្ងៃទី ០១ ដល់ ០៥) — សូមចុចលើថ្ងៃក្នុងប្រតិទិនខាងក្រោមរហូតដល់{' '}
                      <span className="font-mono font-bold">{dayOffConfig.monthlyQuotaDays}</span> ថ្ងៃ រួចចុចផ្ញើសំណើទៅ Admin។
                    </>
                  )}
                </span>
              </div>
              <span className="font-mono tabular-nums text-xs font-bold text-indigo-700 shrink-0">
                {windowState.phase === 'admin_open'
                  ? 'បើកដោយ Admin'
                  : `នៅសល់ ${windowState.daysRemaining} ថ្ងៃទៀត`}
              </span>
            </div>
          ) : (
            <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                {windowState.phase === 'admin_closed'
                  ? 'Admin បានបិទការជ្រើសរើសថ្ងៃ Day Off បណ្តោះអាសន្ន — ខាងក្រោមជាកាលវិភាគ Day Off របស់អ្នក។ ប្រសិនបើត្រូវការប្តូរ សូមចុច "ស្នើប្តូរថ្ងៃឈប់"។'
                  : windowState.phase === 'future'
                    ? `ការជ្រើសរើសថ្ងៃ Day Off នឹងបើកនៅថ្ងៃទី ០១ ដល់ទី ០៥ នៃខែ ${selectedMonth}។`
                    : 'ផុតរយៈពេលជ្រើសរើសដើមខែ (ថ្ងៃទី ០១–០៥) — ខាងក្រោមជាកាលវិភាគ Day Off ផ្លូវការរបស់អ្នក។ ប្រសិនបើត្រូវការប្តូរ សូមចុច "ស្នើប្តូរថ្ងៃឈប់"។'}
              </span>
            </div>
          )}
        </div>

        {activeTab === 'calendar' ? (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            {/* Personal Legend & Quota Summary */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-4 text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-6 h-6 rounded-md bg-sky-100 border border-sky-300 text-sky-800 font-mono text-[11px] font-bold inline-flex items-center justify-center">
                    OFF
                  </span>
                  <span>Day Off ផ្លូវការ</span>
                </span>
                {canEditPersonalPreferences && (
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="w-6 h-6 rounded-md bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-bold inline-flex items-center justify-center">
                      ស្នើ
                    </span>
                    <span>ថ្ងៃដែលអ្នកបានជ្រើស</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-6 h-6 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center justify-center">
                    ច្បា
                  </span>
                  <span>ច្បាប់អនុញ្ញាត</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-700 text-[11px] font-bold inline-flex items-center justify-center">
                    ✓
                  </span>
                  <span>ស្កេនចូលធ្វើការ</span>
                </span>
              </div>

              <div className="font-mono tabular-nums font-bold text-slate-800">
                {canEditPersonalPreferences
                  ? `បានជ្រើស ${personalDraftDates.length} / ${dayOffConfig.monthlyQuotaDays} ថ្ងៃ`
                  : `Day Off ខែនេះ៖ ${mySummary.count} / ${mySummary.quota} ថ្ងៃ`}
              </div>
            </div>

            {/* 7-Column Personal Mon-Sun Calendar */}
            <div className="p-2.5 sm:p-5">
              <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center text-[11px] sm:text-xs font-bold text-slate-500">
                <div>ចន្ទ</div>
                <div>អង្គារ</div>
                <div>ពុធ</div>
                <div>ព្រហស្បតិ៍</div>
                <div>សុក្រ</div>
                <div>សៅរ៍</div>
                <div className="text-rose-600">អាទិត្យ</div>
              </div>

              <div className="grid grid-cols-7 gap-1 sm:gap-2">
                {personalCalendarCells.map((cell, idx) => {
                  if (!cell.dateStr) {
                    return (
                      <div
                        key={`blank-${idx}`}
                        className="min-h-[72px] sm:min-h-[76px] rounded-xl bg-slate-50/50 border border-transparent"
                      />
                    );
                  }

                  const dateStr = cell.dateStr;
                  const dayNum = dateStr.slice(8, 10);
                  const isToday = dateStr === todayStr;
                  const resolved = resolveEmployeeDayOffStatus(myEmpId, dateStr, dayOffConfig);
                  const hasScan = attendanceSet.has(`${myEmpId}_${dateStr}`);
                  const hasApprovedLeave = approvedLeaveSet.has(`${myEmpId}_${dateStr}`);
                  const isDraftPicked = personalDraftDates.includes(dateStr);

                  let surfaceClass = 'bg-white border-slate-200 text-slate-800';
                  let statusText = '';
                  let mobileStatusText = '';

                  if (canEditPersonalPreferences && isDraftPicked) {
                    surfaceClass =
                      'bg-amber-50 border-indigo-500 ring-2 ring-indigo-500/30 text-amber-950';
                    statusText = 'ស្នើឈប់';
                    mobileStatusText = 'ស្នើ';
                  } else if (resolved.isDayOff && hasScan) {
                    surfaceClass = 'bg-emerald-50 border-emerald-300 text-emerald-900';
                    statusText = 'ស្កេនធ្វើការ';
                    mobileStatusText = 'ស្កេន';
                  } else if (resolved.isDayOff) {
                    surfaceClass = 'bg-sky-50 border-sky-300 text-sky-900';
                    statusText = 'OFF';
                    mobileStatusText = 'OFF';
                  } else if (hasApprovedLeave) {
                    surfaceClass = 'bg-indigo-50 border-indigo-200 text-indigo-800';
                    statusText = 'ច្បា';
                    mobileStatusText = 'ច្បា';
                  } else if (hasScan) {
                    surfaceClass = 'bg-white border-emerald-200 text-emerald-700';
                    statusText = '✓';
                    mobileStatusText = '✓';
                  }

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      disabled={!canEditPersonalPreferences}
                      onClick={() => onTogglePersonalDate(dateStr)}
                      className={`min-h-[72px] sm:min-h-[76px] px-1 py-1.5 sm:p-2 rounded-xl border flex flex-col justify-between items-center sm:items-stretch text-center sm:text-left overflow-hidden transition-colors ${surfaceClass} ${
                        canEditPersonalPreferences
                          ? 'hover:border-indigo-400 cursor-pointer'
                          : 'cursor-default'
                      } ${isToday ? 'outline-2 outline-indigo-600/70 outline-offset-1' : ''}`}
                    >
                      <div className="flex flex-col items-center sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-1 w-full">
                        <span className="font-mono tabular-nums text-xs sm:text-sm font-bold leading-none">
                          {dayNum}
                        </span>
                        {isToday && (
                          <span className="text-[9.5px] sm:text-xs font-bold text-indigo-600 leading-tight whitespace-nowrap">
                            ថ្ងៃនេះ
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] sm:text-xs font-bold font-mono w-full text-center leading-tight">
                        {statusText ? (
                          <>
                            <span className="sm:hidden whitespace-nowrap">
                              {mobileStatusText || statusText}
                            </span>
                            <span className="hidden sm:block truncate">{statusText}</span>
                          </>
                        ) : canEditPersonalPreferences ? (
                          'ជ្រើស'
                        ) : (
                          ''
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Personal Action / Summary Bar */}
            {canEditPersonalPreferences ? (
              <div className="px-4 sm:px-5 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-700">ថ្ងៃដែលបានជ្រើស៖</span>
                    {personalDraftDates.length > 0 ? (
                      personalDraftDates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onTogglePersonalDate(d)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono tabular-nums text-xs font-bold text-slate-800 hover:border-rose-300 hover:text-rose-700 cursor-pointer"
                        >
                          <span>
                            {d.slice(8)}/{d.slice(5, 7)} ({getKhmerWeekdayShort(getWeekdayOfIsoDate(d))})
                          </span>
                          <X className="w-3 h-3" />
                        </button>
                      ))
                    ) : (
                      <span className="text-slate-400">មិនទាន់បានជ្រើសរើសថ្ងៃណាមួយទេ</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={personalNote}
                    onChange={(e) => onSetPersonalNote(e.target.value)}
                    placeholder="ចំណាំបន្ថែមជូន Admin (ជាជម្រើស)..."
                    className="w-full sm:max-w-md px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {mySubmission && (
                    <button
                      type="button"
                      onClick={() => onSetPersonalDraftDates(mySubmission.requested_dates)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[13.5px] font-semibold text-slate-800 cursor-pointer"
                    >
                      ត្រឡប់ដើម
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSubmitPersonalPreferences}
                    disabled={personalDraftDates.length === 0}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[14px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>
                      {mySubmission ? 'ធ្វើបច្ចុប្បន្នភាពសំណើ' : 'ផ្ញើសំណើ Day Off ទៅ Admin'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-700">ថ្ងៃ Day Off ក្នុងខែនេះ៖</span>
                  {mySummary.dates.length > 0 ? (
                    <span className="font-mono tabular-nums font-bold text-sky-800">
                      {mySummary.dates
                        .map((d) => `${d.slice(8)}/${d.slice(5, 7)}`)
                        .join(' · ')}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      {isPending
                        ? 'កំពុងរង់ចាំ Admin អនុម័ត និង Set ថ្ងៃឈប់'
                        : 'មិនទាន់មានកាលវិភាគ Day Off សម្រាប់ខែនេះទេ'}
                    </span>
                  )}
                </div>
                {mySubmission && mySubmission.status === 'Pending' && (
                  <span className="text-amber-700 font-semibold font-mono tabular-nums">
                    សំណើរង់ចាំ Admin Set ({mySubmission.requested_dates.map((d) => d.slice(8)).join(', ')})
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Personal Swap Requests Tab (Only Current Employee's Swaps) */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  ប្រវត្តិសំណើប្តូរថ្ងៃឈប់របស់ខ្ញុំ ({visibleSwaps.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  រាល់សំណើដែល Admin អនុម័តនឹងធ្វើបច្ចុប្បន្នភាពប្រតិទិន Day Off របស់អ្នកដោយស្វ័យប្រវត្តិ
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenSwapModal('request', myEmpId)}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>ស្នើប្តូរថ្ងៃឈប់ថ្មី</span>
              </button>
            </div>

            {visibleSwaps.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 text-xs font-semibold border-b border-slate-200">
                      <th className="py-3 px-4">កូដសំណើ</th>
                      <th className="py-3 px-4">ប្តូរពីថ្ងៃ → ទៅថ្ងៃ</th>
                      <th className="py-3 px-4">មូលហេតុ</th>
                      <th className="py-3 px-4">ស្ថានភាព</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleSwaps.map((swp) => (
                      <tr key={swp.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-indigo-600">
                          {swp.swap_id}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          <span className="text-slate-500">{swp.from_date}</span>
                          <span className="mx-1.5 text-indigo-600">→</span>
                          <span className="font-bold text-slate-900">{swp.to_date}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                          {swp.reason || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {swp.status === 'Approved' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>អនុម័ត</span>
                            </span>
                          ) : swp.status === 'Rejected' ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-semibold text-xs">
                              <XCircle className="w-3.5 h-3.5 text-rose-600" />
                              <span>បដិសេធ</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-xs">
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                              <span>រង់ចាំអនុម័ត</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-14 text-center px-4">
                <ArrowLeftRight className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-slate-600">
                  អ្នកមិនទាន់មានសំណើប្តូរថ្ងៃឈប់នៅឡើយទេ
                </p>
              </div>
            )}
          </div>
        )}

        {/* Personal Swap Modal (No Colleague Dropdown) */}
        {isSwapModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={onAttemptCloseSwapModal}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ArrowLeftRight className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-lg font-bold text-slate-900">ស្នើប្តូរថ្ងៃឈប់របស់ខ្ញុំ</h3>
                </div>
                <button
                  type="button"
                  aria-label="បិទទម្រង់"
                  onClick={onAttemptCloseSwapModal}
                  className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form ref={swapFormRef} noValidate onSubmit={onConfirmSwap} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="personal-swap-from"
                      className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
                    >
                      ថ្ងៃឈប់ដើម (From Date) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="personal-swap-from"
                      type="date"
                      value={swapDateA}
                      aria-invalid={Boolean(swapErrors.dateA)}
                      onChange={(e) => {
                        onSetSwapDateA(e.target.value);
                        onClearSwapErrors(['dateA', 'dateB']);
                      }}
                      className={getInputValidationClass(
                        Boolean(swapErrors.dateA),
                        'w-full min-h-[44px] px-3 py-2 rounded-xl border text-[14.5px] font-mono'
                      )}
                    />
                    <FormFieldError message={swapErrors.dateA} />
                  </div>
                  <div>
                    <label
                      htmlFor="personal-swap-to"
                      className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
                    >
                      ថ្ងៃឈប់ថ្មី (To Date) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="personal-swap-to"
                      type="date"
                      value={swapDateB}
                      aria-invalid={Boolean(swapErrors.dateB)}
                      onChange={(e) => {
                        onSetSwapDateB(e.target.value);
                        onClearSwapErrors(['dateB']);
                      }}
                      className={getInputValidationClass(
                        Boolean(swapErrors.dateB),
                        'w-full min-h-[44px] px-3 py-2 rounded-xl border text-[14.5px] font-mono'
                      )}
                    />
                    <FormFieldError message={swapErrors.dateB} />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="personal-swap-reason"
                    className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
                  >
                    មូលហេតុ / កំណត់ចំណាំ
                  </label>
                  <input
                    id="personal-swap-reason"
                    type="text"
                    value={swapReason}
                    onChange={(e) => onSetSwapReason(e.target.value)}
                    placeholder="ឧ. ជាប់រវល់គ្រួសារ ឬស្នើផ្លាស់ប្តូរថ្ងៃឈប់"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={onAttemptCloseSwapModal}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-[14.5px] font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[14.5px] font-bold cursor-pointer"
                  >
                    ផ្ញើសំណើទៅ Admin
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Print-Only Standard A4 Personal Monthly Schedule */}
      <div className="hidden print-only text-slate-900">
        <div className="border-b-2 border-slate-800 pb-2.5 mb-3 flex items-start justify-between gap-4">
          <div>
            <div className="font-muol text-xs text-slate-700">{effectiveStoreName}</div>
            <h1 className="font-muol text-base text-slate-900 mt-0.5">
              កាលវិភាគប្រចាំខែ (Day Off Roster)
            </h1>
            <div className="text-xs text-slate-700 mt-0.5">
              បុគ្គលិក៖ <strong className="text-slate-900">{myEmpName}</strong> ({myEmpId}) ·{' '}
              {departmentLabel || '—'}
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-700 space-y-0.5">
            <div>
              កាលបរិច្ឆេទ៖{' '}
              <span className="font-mono font-bold text-slate-900">
                {monthStartDisplay} ដល់ {monthEndDisplay}
              </span>
            </div>
            <div>
              កូតា Day Off៖{' '}
              <span className="font-mono font-bold">
                {mySummary.count} / {mySummary.quota} ថ្ងៃ
              </span>
            </div>
            <div>ថ្ងៃបោះពុម្ព៖ {new Date().toLocaleDateString('km-KH')}</div>
          </div>
        </div>

        <table className="w-full table-fixed border-collapse border border-slate-400 text-[10px]">
          <thead>
            <tr className="bg-slate-100 text-slate-800 font-bold">
              <th className="border border-slate-400 py-1.5 px-2 text-center">ចន្ទ</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center">អង្គារ</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center">ពុធ</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center">ព្រហស្បតិ៍</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center">សុក្រ</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center">សៅរ៍</th>
              <th className="border border-slate-400 py-1.5 px-2 text-center text-rose-700">
                អាទិត្យ
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.ceil(personalCalendarCells.length / 7) }, (_, weekIdx) => (
              <tr key={weekIdx} className="break-inside-avoid">
                {personalCalendarCells.slice(weekIdx * 7, weekIdx * 7 + 7).map((cell, dayIdx) => {
                  if (!cell.dateStr) {
                    return (
                      <td
                        key={`p-blank-${weekIdx}-${dayIdx}`}
                        className="border border-slate-300 bg-slate-50/50 h-14 p-1.5"
                      />
                    );
                  }
                  const dateStr = cell.dateStr;
                  const resolved = resolveEmployeeDayOffStatus(myEmpId, dateStr, dayOffConfig);
                  const hasScan = attendanceSet.has(`${myEmpId}_${dateStr}`);
                  const hasLeave = approvedLeaveSet.has(`${myEmpId}_${dateStr}`);
                  let cellTone = 'bg-white text-slate-700';
                  let label = 'ធ្វើការ';
                  if (resolved.isDayOff && hasScan) {
                    cellTone = 'bg-emerald-100 text-emerald-900 font-bold';
                    label = 'មកធ្វើការ (Day Off)';
                  } else if (resolved.isDayOff) {
                    cellTone = 'bg-sky-100 text-sky-900 font-bold';
                    label = 'Day Off';
                  } else if (hasLeave) {
                    cellTone = 'bg-indigo-100 text-indigo-900 font-semibold';
                    label = 'សុំច្បាប់';
                  } else if (hasScan) {
                    cellTone = 'bg-white text-emerald-800 font-semibold';
                    label = '✓ មកធ្វើការ';
                  }
                  return (
                    <td
                      key={dateStr}
                      className={`border border-slate-300 h-14 p-1.5 align-top ${cellTone}`}
                    >
                      <div className="font-mono font-bold text-[11px]">
                        {formatDisplayDateDDMMYYYY(dateStr)}
                      </div>
                      <div className="mt-1 text-[9.5px]">{label}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 pt-2 grid grid-cols-2 gap-10 text-center text-[10.5px] text-slate-800 break-inside-avoid">
          <div className="space-y-10">
            <div className="font-bold">ហត្ថលេខាបុគ្គលិក</div>
            <div className="border-t border-slate-400 pt-1 w-48 mx-auto">
              ឈ្មោះ៖ {myEmpName} · ថ្ងៃទី ....../....../......
            </div>
          </div>
          <div className="space-y-10">
            <div className="font-bold">ត្រួតពិនិត្យ និងអនុម័តដោយ</div>
            <div className="border-t border-slate-400 pt-1 w-48 mx-auto">
              ឈ្មោះ៖ ........................ · ថ្ងៃទី ....../....../......
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
