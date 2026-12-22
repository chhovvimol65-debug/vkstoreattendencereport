import React from 'react';
import { ArrowRight, CalendarDays, Clock } from 'lucide-react';
import type { DayOffScheduleConfig } from '../../../types';
import type {
  buildEmployeeDailySalaryLedger,
  DailySalaryEntry,
  UnifiedPaySlipRecord,
} from '../../../utils/payrollFormula';
import { formatMoney } from '../../../utils/helpers';
import {
  CALENDAR_WEEKDAY_HEADERS,
  DailyFilter,
  getCategoryCellStyle,
  getCategoryShortTag,
  getCategoryTextColor,
  getShortKhmerDayName,
} from './payslip.logic';

interface PaySlipDailyTabProps {
  pendingReviewSlips: UnifiedPaySlipRecord[];
  dailyLedger: ReturnType<typeof buildEmployeeDailySalaryLedger>;
  filteredLedgerEntries: DailySalaryEntry[];
  selectedDayEntry: DailySalaryEntry | null;
  leadingEmptyDays: number;
  baseSalary: number;
  exchangeRate: number;
  dayOffConfig: DayOffScheduleConfig;
  selectedDailyMonth: string;
  selectedDayDate: string;
  todayStr: string;
  dailyFilter: DailyFilter;
  onChangeDailyMonth: (month: string) => void;
  onSelectDayDate: (date: string) => void;
  onChangeDailyFilter: (filter: DailyFilter) => void;
  onReviewPendingSlip: (slipId: string) => void;
}

export const PaySlipDailyTab: React.FC<PaySlipDailyTabProps> = ({
  pendingReviewSlips,
  dailyLedger,
  filteredLedgerEntries,
  selectedDayEntry,
  leadingEmptyDays,
  baseSalary,
  exchangeRate,
  dayOffConfig,
  selectedDailyMonth,
  selectedDayDate,
  todayStr,
  dailyFilter,
  onChangeDailyMonth,
  onSelectDayDate,
  onChangeDailyFilter,
  onReviewPendingSlip,
}) => (
  <div className="space-y-6 no-print">
    {/* Pending Pay Slip Review Reminder (only shown when action needed) */}
    {pendingReviewSlips.length > 0 && (
      <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            អ្នកមានប័ណ្ណបើកប្រាក់ខែចំនួន{' '}
            <strong className="font-mono tabular-nums">{pendingReviewSlips.length}</strong>{' '}
            កំពុងរង់ចាំការផ្ទៀងផ្ទាត់ និងយល់ព្រមរបស់អ្នក។
          </span>
        </div>
        <button
          type="button"
          onClick={() => onReviewPendingSlip(pendingReviewSlips[0].id)}
          className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <span>ពិនិត្យ Pay Slip ឥឡូវនេះ</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    )}

    {/* 4-Metric KPI Strip (Single unified container with hairline dividers) */}
    <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-slate-100 overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">ប្រាក់រកបានត្រឹមថ្ងៃនេះ</div>
        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
          {formatMoney(dailyLedger.earnedSalaryToDate)}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
          ≈ {formatMoney(dailyLedger.earnedSalaryToDate, 'USD', exchangeRate)}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">អត្រាប្រាក់ខែប្រចាំថ្ងៃ</div>
        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
          {formatMoney(dailyLedger.dailyRateRounded)}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
          {formatMoney(baseSalary)} ÷ {dailyLedger.daysInMonth} ថ្ងៃ
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">ថ្ងៃមានប្រាក់សរុប</div>
        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
          {dailyLedger.creditedDays} / {dailyLedger.daysInMonth} ថ្ងៃ
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
          ស្កេន {dailyLedger.scanDays} · Off {dailyLedger.paidDayOffDays} · ច្បាប់ 0៛
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">ប៉ាន់ស្មានប្រាក់សុទ្ធ</div>
        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
          {formatMoney(dailyLedger.estimatedNetToDate)}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
          +{formatMoney(dailyLedger.estimatedAllowance)} · -
          {formatMoney(dailyLedger.estimatedNssf)} ប.ស.ស
          {dailyLedger.estimatedLateDeduction > 0 && (
            <span className="block text-amber-800">
              -{formatMoney(dailyLedger.estimatedLateDeduction)} មកយឺត ({dailyLedger.totalLateMinutes} នាទី)
            </span>
          )}
        </div>
      </div>
    </div>

    {/* Calendar + Selected Day Inspection Card */}
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Toolbar: Month Selector & Legend */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="font-sans text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>ប្រតិទិនប្រាក់ខែតាមថ្ងៃ Scan ({selectedDailyMonth})</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            រាប់បញ្ចូលថ្ងៃ Scan ធ្វើការ + Day Off មានប្រាក់ (អតិបរមា{' '}
            {dayOffConfig.monthlyQuotaDays} ថ្ងៃ/ខែ) · ច្បាប់ឈប់សម្រាកទាំងអស់ 0៛
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
            <span className="text-emerald-700 font-medium">បៃតង: Scan</span>
            <span aria-hidden="true">·</span>
            <span className="text-sky-700 font-medium">ខៀវ: Day Off</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium">លឿង: 0.5d</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-600 font-medium">ប្រផេះ: ច្បាប់ 0៛</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700 font-medium">ក្រហម: អវត្តមាន</span>
          </div>

          <input
            type="month"
            value={selectedDailyMonth}
            onChange={(e) => {
              if (e.target.value) onChangeDailyMonth(e.target.value);
            }}
            aria-label="ជ្រើសរើសខែប្រាក់ខែប្រចាំថ្ងៃ"
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* 7-Column Calendar Grid */}
      <div className="p-3 sm:p-5">
        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-1.5 text-center">
          {CALENDAR_WEEKDAY_HEADERS.map((h) => (
            <div key={h} className="text-xs sm:text-sm font-bold text-slate-500 py-1">
              {h}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {Array.from({ length: leadingEmptyDays }).map((_, i) => (
            <div
              key={`empty-${i}`}
              className="h-16 sm:h-20 rounded-lg sm:rounded-xl bg-slate-50/50 border border-transparent"
            />
          ))}

          {dailyLedger.entries.map((entry) => {
            const isSelected = entry.date === selectedDayDate;
            const isToday = entry.date === todayStr;
            return (
              <button
                key={entry.date}
                type="button"
                onClick={() => onSelectDayDate(entry.date)}
                className={`h-16 sm:h-20 rounded-lg sm:rounded-xl border p-1 sm:p-2 text-left flex flex-col justify-between transition-all cursor-pointer overflow-hidden ${getCategoryCellStyle(
                  entry.category,
                  isSelected
                )}`}
              >
                <div className="flex items-center justify-between gap-0.5 w-full">
                  <span
                    className={`text-xs sm:text-sm font-mono tabular-nums font-bold ${
                      isToday ? 'underline decoration-indigo-600 decoration-2 underline-offset-2' : ''
                    }`}
                  >
                    {entry.dayNumber}
                  </span>
                  <span className="hidden sm:inline text-xs font-medium truncate">
                    {getCategoryShortTag(entry)}
                  </span>
                </div>

                <div className="font-mono tabular-nums text-[10.5px] sm:text-xs font-bold truncate w-full">
                  {entry.category === 'upcoming' ? (
                    '—'
                  ) : entry.dailyAmount > 0 ? (
                    <>
                      +{Math.round(entry.dailyAmount).toLocaleString('en-US')}
                      <span className="hidden sm:inline"> ៛</span>
                    </>
                  ) : (
                    <>
                      0<span className="hidden sm:inline"> ៛</span>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Detail Bar (Single horizontal hairline footer) */}
      {selectedDayEntry && (
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-x-2">
              <span className="font-mono tabular-nums">{selectedDayEntry.date}</span>
              <span>(ថ្ងៃ{getShortKhmerDayName(selectedDayEntry.weekday)})</span>
              <span aria-hidden="true">·</span>
              <span className={getCategoryTextColor(selectedDayEntry.category)}>
                {selectedDayEntry.detailLabel}
              </span>
            </div>
            <div className="text-xs text-slate-600 font-mono tabular-nums flex flex-wrap items-center gap-x-3">
              <span>
                ចូល៖ {selectedDayEntry.checkIn || '—'} · ចេញ៖ {selectedDayEntry.checkOut || '—'}
              </span>
              {selectedDayEntry.workHours != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDayEntry.workHours} ម៉ោង</span>
                </>
              )}
              {selectedDayEntry.shiftSummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDayEntry.shiftSummary}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>មេគុណ {selectedDayEntry.weight} ថ្ងៃ</span>
            </div>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
              +{formatMoney(selectedDayEntry.dailyAmount)}
            </div>
            {(selectedDayEntry.lateMinutes ?? 0) > 0 && (
              <div className="text-xs text-amber-800 font-mono tabular-nums">
                យឺត {selectedDayEntry.lateMinutes ?? 0} នាទី · កាត់ប៉ាន់ស្មាន -
                {formatMoney(selectedDayEntry.estimatedLateDeduction ?? 0)}
              </div>
            )}
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              សន្សំយោងត្រឹមថ្ងៃនេះ៖ {formatMoney(selectedDayEntry.cumulativeAmount)}
            </div>
          </div>
        </div>
      )}
    </div>

    {/* Daily Scan-to-Pay Ledger Table */}
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            តារាងវត្តមាន និងប្រាក់កម្រៃតាមថ្ងៃ (Daily Scan-to-Pay Ledger)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            បង្ហាញប្រវត្តិ Scan ចូល–ចេញ និងការបូកយោងប្រាក់ខែសរុបពីដើមខែ
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'ទាំងអស់' },
              { id: 'scanned', label: 'ថ្ងៃ Scan' },
              { id: 'leave_off', label: 'Off / ច្បាប់' },
              { id: 'absent', label: 'អវត្តមាន' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onChangeDailyFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dailyFilter === f.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filteredLedgerEntries.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          មិនមានកំណត់ត្រាត្រូវនឹងតម្រងនេះនៅក្នុងខែ {selectedDailyMonth} ទេ។
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">កាលបរិច្ឆេទ</th>
                <th className="py-2.5 px-4 font-semibold">ម៉ោង Scan ចូល – ចេញ</th>
                <th className="py-2.5 px-4 font-semibold">ស្ថានភាព &amp; មូលហេតុ</th>
                <th className="py-2.5 px-4 font-semibold text-right">មេគុណ</th>
                <th className="py-2.5 px-4 font-semibold text-right text-amber-800">កាត់មកយឺត</th>
                <th className="py-2.5 px-4 font-semibold text-right">ប្រាក់ប្រចាំថ្ងៃ</th>
                <th className="py-2.5 px-4 font-semibold text-right">បូកយោងបន្ត</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLedgerEntries.map((entry) => {
                const isRowSelected = entry.date === selectedDayDate;
                return (
                  <tr
                    key={entry.date}
                    onClick={() => onSelectDayDate(entry.date)}
                    className={`cursor-pointer transition-colors ${
                      isRowSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {entry.date}{' '}
                      <span className="text-slate-500 font-sans">
                        ({getShortKhmerDayName(entry.weekday)})
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {entry.checkIn
                        ? `${entry.checkIn}${entry.checkOut ? ` – ${entry.checkOut}` : ' (មិនទាន់ចេញ)'}`
                        : '—'}
                    </td>
                    <td className={`py-2.5 px-4 font-medium ${getCategoryTextColor(entry.category)}`}>
                      <span>{entry.detailLabel}</span>
                      {entry.shiftSummary && (
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {' '}
                          · {entry.shiftSummary}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {entry.weight} ថ្ងៃ
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                      {(entry.estimatedLateDeduction ?? 0) > 0 ? (
                        <div>
                          -{formatMoney(entry.estimatedLateDeduction ?? 0)}
                          <span className="block text-[11px] text-slate-500">
                            {entry.lateMinutes ?? 0} នាទី
                          </span>
                        </div>
                      ) : (entry.lateMinutes ?? 0) > 0 ? (
                        <span className="text-xs text-slate-500">
                          {entry.lateMinutes ?? 0} នាទី (Grace)
                        </span>
                      ) : (
                        '0 ៛'
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {entry.dailyAmount > 0 ? `+${formatMoney(entry.dailyAmount)}` : '0 ៛'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatMoney(entry.cumulativeAmount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  </div>
);
