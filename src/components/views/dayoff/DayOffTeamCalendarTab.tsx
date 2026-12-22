import React from 'react';
import { AlertTriangle, Users } from 'lucide-react';
import {
  DayOffScheduleConfig,
  DayOffWeekday,
  Employee,
} from '../../../types';
import {
  KHMER_WEEKDAYS,
  getEmployeeMonthDayOffSummary,
  getKhmerWeekdayLabel,
  getKhmerWeekdayShort,
  getMonthDayOverlapSummary,
  getWeekdayOfIsoDate,
  resolveEmployeeDayOffStatus,
} from '../../../services/dayOff';

type OverlapInfo = ReturnType<typeof getMonthDayOverlapSummary>[number];

interface DayOffTeamCalendarTabProps {
  todayStr: string;
  myEmpId: string;
  monthDates: string[];
  dayOffConfig: DayOffScheduleConfig;
  overCapacityDays: OverlapInfo[];
  overlapByDateMap: Map<string, OverlapInfo>;
  filteredEmployees: Employee[];
  employeeSummaries: Map<string, ReturnType<typeof getEmployeeMonthDayOffSummary>>;
  attendanceSet: Set<string>;
  approvedLeaveSet: Set<string>;
  focusedDate: string | null;
  onToggleFocusedDate: (dateStr: string) => void;
  onSetWeeklyDayOff: (empId: string, weekday: DayOffWeekday | null) => void;
  onToggleDayOff: (empId: string, dateStr: string) => boolean;
  onResetFilters: () => void;
}

export const DayOffTeamCalendarTab: React.FC<DayOffTeamCalendarTabProps> = ({
  todayStr,
  myEmpId,
  monthDates,
  dayOffConfig,
  overCapacityDays,
  overlapByDateMap,
  filteredEmployees,
  employeeSummaries,
  attendanceSet,
  approvedLeaveSet,
  focusedDate,
  onToggleFocusedDate,
  onSetWeeklyDayOff,
  onToggleDayOff,
  onResetFilters,
}) => {
  return (
    <>
      {/* Overlap / Guardrail Alert Strip */}
      {overCapacityDays.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <span className="font-bold">
                ព្រមានថ្ងៃឈប់ជាន់គ្នា ({overCapacityDays.length} ថ្ងៃ):
              </span>{' '}
              <span className="text-amber-800">
                មានថ្ងៃដែលបុគ្គលិកឈប់ចាប់ពី {dayOffConfig.maxConcurrentOff} នាក់ឡើងទៅក្នុងថ្ងៃតែមួយ។
                សូមពិនិត្យមុនអនុម័តការដូរវេន។
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {overCapacityDays.slice(0, 5).map((d) => (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => onToggleFocusedDate(d.dateStr)}
                className={`px-2.5 py-1 rounded-lg font-mono tabular-nums text-xs font-bold border cursor-pointer transition-colors ${
                  focusedDate === d.dateStr
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-100'
                }`}
              >
                {d.dateStr.slice(5)} ({d.count} នាក់)
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 bg-slate-50/60">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-6 h-6 rounded-md bg-sky-100 border border-sky-300 text-sky-800 font-mono text-[11px] font-bold inline-flex items-center justify-center">
                OFF
              </span>
              <span>ថ្ងៃឈប់ប្រចាំសប្តាហ៍ (Day Off)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-6 h-6 rounded-md bg-amber-100 border border-amber-300 text-amber-800 font-mono text-[11px] font-bold inline-flex items-center justify-center">
                OFF
              </span>
              <span>ឈប់ជាន់គ្នា ≥ {dayOffConfig.maxConcurrentOff} នាក់</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-6 h-6 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center justify-center">
                ច្បា
              </span>
              <span>សុំច្បាប់អនុញ្ញាត</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-7 h-6 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-700 text-[11px] font-bold inline-flex items-center justify-center">
                ស្កេន
              </span>
              <span>មកធ្វើការនៅថ្ងៃឈប់</span>
            </span>
            {monthDates.includes(todayStr) && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                <span className="w-6 h-6 rounded-md bg-indigo-600 text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shadow-xs">
                  {todayStr.slice(8, 10)}
                </span>
                <span>ថ្ងៃនេះ</span>
              </span>
            )}
          </div>
          <div className="text-slate-500">ចុចលើក្រឡាថ្ងៃណាមួយដើម្បី កំណត់/ដក Day Off</div>
        </div>

        {filteredEmployees.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="sticky left-0 z-20 bg-slate-50 px-3 py-2.5 text-left font-bold min-w-[235px] border-r border-slate-200">
                    បុគ្គលិក · ថ្ងៃឈប់ថេរ · កូតា
                  </th>
                  {monthDates.map((dateStr) => {
                    const dayNum = dateStr.slice(8, 10);
                    const wd = getWeekdayOfIsoDate(dateStr);
                    const wdShort = getKhmerWeekdayShort(wd);
                    const isToday = dateStr === todayStr;
                    const overlapInfo = overlapByDateMap.get(dateStr);
                    const isOverCap = overlapInfo?.isOverCapacity ?? false;
                    const isFocused = focusedDate === dateStr;

                    return (
                      <th
                        key={dateStr}
                        aria-current={isToday ? 'date' : undefined}
                        onClick={() => onToggleFocusedDate(dateStr)}
                        title={`${isToday ? 'ថ្ងៃនេះ · ' : ''}${dateStr} (${getKhmerWeekdayLabel(wd)}) — ឈប់ ${overlapInfo?.count ?? 0} នាក់`}
                        className={`relative px-1 py-1.5 text-center border-r cursor-pointer select-none transition-colors ${
                          isToday
                            ? isFocused
                              ? 'min-w-[44px] bg-indigo-700 text-white border-x-2 border-indigo-700 ring-2 ring-inset ring-amber-300'
                              : 'min-w-[44px] bg-indigo-600 text-white border-x-2 border-indigo-600 shadow-xs'
                            : isFocused
                              ? 'min-w-[36px] bg-amber-100 text-amber-900 border-slate-100'
                              : isOverCap
                                ? 'min-w-[36px] bg-amber-50/70 text-amber-800 border-slate-100'
                                : wd === 0
                                  ? 'min-w-[36px] bg-slate-100/70 text-slate-700 border-slate-100'
                                  : 'min-w-[36px] border-slate-100 hover:bg-slate-100/70'
                        }`}
                      >
                        {isToday && (
                          <div className="flex items-center justify-center gap-1 text-[9px] font-bold tracking-tight text-amber-200 leading-none mb-0.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse shrink-0"
                              aria-hidden="true"
                            />
                            <span>ថ្ងៃនេះ</span>
                          </div>
                        )}
                        <div className="font-mono tabular-nums text-xs font-bold leading-tight">
                          {dayNum}
                        </div>
                        <div
                          className={`text-[11px] font-medium leading-tight mt-0.5 ${
                            isToday ? 'text-indigo-100' : 'opacity-80'
                          }`}
                        >
                          {wdShort}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp) => {
                  const summary = employeeSummaries.get(emp.emp_id);
                  const weeklyDefault =
                    dayOffConfig.weeklyDefaults[emp.emp_id] !== undefined
                      ? dayOffConfig.weeklyDefaults[emp.emp_id]
                      : null;
                  const isMe = emp.emp_id === myEmpId;

                  return (
                    <tr
                      key={emp.emp_id}
                      className={`transition-colors ${
                        isMe ? 'bg-indigo-50/30 hover:bg-indigo-50/50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 px-3 py-2 border-r border-slate-200 ${
                          isMe ? 'bg-indigo-50/90' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                              <span>{emp.name}</span>
                              {isMe && (
                                <span className="text-xs font-bold text-indigo-600">
                                  (ខ្ញុំ)
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              <span className="font-mono">{emp.emp_id}</span>
                              <span className="mx-1" aria-hidden="true">
                                ·
                              </span>
                              <span>{emp.department}</span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono tabular-nums text-xs font-bold ${
                                summary?.isOverQuota
                                  ? 'text-rose-600'
                                  : summary && summary.count === summary.quota
                                    ? 'text-emerald-600'
                                    : 'text-slate-700'
                              }`}
                            >
                              {summary?.count ?? 0}/{summary?.quota ?? dayOffConfig.monthlyQuotaDays}
                            </div>
                            <div className="text-xs text-slate-500">ថ្ងៃ/ខែ</div>
                          </div>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <select
                            aria-label={`ថ្ងៃឈប់ថេររបស់ ${emp.name}`}
                            value={weeklyDefault === null ? 'rotating' : String(weeklyDefault)}
                            onChange={(e) => {
                              const v = e.target.value;
                              onSetWeeklyDayOff(
                                emp.emp_id,
                                v === 'rotating' ? null : (Number(v) as DayOffWeekday)
                              );
                            }}
                            className="w-full px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                          >
                            <option value="rotating">ឆ្លាស់ថ្ងៃតាមខែ (Rotating)</option>
                            {KHMER_WEEKDAYS.map((wd) => (
                              <option key={wd.value} value={String(wd.value)}>
                                ឈប់ថេរ៖ {wd.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      {monthDates.map((dateStr) => {
                        const resolved = resolveEmployeeDayOffStatus(
                          emp.emp_id,
                          dateStr,
                          dayOffConfig
                        );
                        const hasScan = attendanceSet.has(`${emp.emp_id}_${dateStr}`);
                        const hasApprovedLeave = approvedLeaveSet.has(
                          `${emp.emp_id}_${dateStr}`
                        );
                        const overlapInfo = overlapByDateMap.get(dateStr);
                        const isOverCap = overlapInfo?.isOverCapacity ?? false;
                        const isToday = dateStr === todayStr;
                        const isFocused = focusedDate === dateStr;

                        let cellBg = 'bg-white';
                        let label = '';
                        let cellTitle = `${emp.name} · ${dateStr}`;

                        if (resolved.isDayOff && hasScan) {
                          cellBg = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          label = 'ស្កេន';
                          cellTitle += ' — Day Off តែបានស្កេនចូលធ្វើការ';
                        } else if (resolved.isDayOff) {
                          cellBg = isOverCap
                            ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
                            : 'bg-sky-100 text-sky-800 border-sky-200 font-bold';
                          label = 'OFF';
                          cellTitle +=
                            resolved.source === 'override'
                              ? ' — Day Off (កំណត់តាមថ្ងៃ)'
                              : ' — Day Off (ថេរប្រចាំសប្តាហ៍)';
                        } else if (hasApprovedLeave) {
                          cellBg = 'bg-indigo-50 text-indigo-700 border-indigo-200 font-medium';
                          label = 'ច្បា';
                          cellTitle += ' — សុំច្បាប់អនុញ្ញាត';
                        } else if (hasScan) {
                          cellBg = 'bg-white text-emerald-600';
                          label = '✓';
                          cellTitle += ' — មកធ្វើការ';
                        }

                        return (
                          <td
                            key={dateStr}
                            className={`p-0.5 text-center align-middle transition-colors ${
                              isToday
                                ? isFocused
                                  ? 'bg-indigo-100/90 border-x-2 border-indigo-500'
                                  : 'bg-indigo-50/85 border-x-2 border-indigo-400/80'
                                : isFocused
                                  ? 'bg-amber-50/70 border-r border-slate-100'
                                  : 'border-r border-slate-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onToggleDayOff(emp.emp_id, dateStr)}
                              title={cellTitle}
                              className={`w-full h-9 rounded-md border text-[11px] font-mono tabular-nums flex items-center justify-center transition-colors cursor-pointer ${
                                label
                                  ? cellBg
                                  : isToday
                                    ? 'border-indigo-200/80 bg-white/75 text-indigo-400 hover:border-indigo-400 hover:bg-white hover:text-indigo-700'
                                    : 'border-transparent text-slate-300 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-600'
                              } ${
                                resolved.source === 'override' && resolved.isDayOff
                                  ? 'ring-1 ring-sky-400/70'
                                  : ''
                              }`}
                            >
                              {label || '+'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-mono tabular-nums text-xs">
                  <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 border-r border-slate-200 font-sans font-bold text-slate-700">
                    សរុបអ្នកឈប់ប្រចាំថ្ងៃ (នាក់)
                  </td>
                  {monthDates.map((dateStr) => {
                    const info = overlapByDateMap.get(dateStr);
                    const count = info?.count ?? 0;
                    const overCap = info?.isOverCapacity ?? false;
                    const isToday = dateStr === todayStr;
                    const isFocused = focusedDate === dateStr;
                    return (
                      <td
                        key={dateStr}
                        className={`px-1 py-2 text-center font-bold transition-colors ${
                          isToday
                            ? 'bg-indigo-600 text-white border-x-2 border-indigo-600'
                            : isFocused
                              ? 'bg-amber-100 text-amber-900 border-r border-slate-100'
                              : overCap
                                ? 'bg-amber-100/80 text-amber-800 border-r border-slate-100'
                                : count > 0
                                  ? 'text-sky-700 border-r border-slate-100'
                                  : 'text-slate-300 border-r border-slate-100'
                        }`}
                      >
                        {count}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center px-4">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">
              មិនមានបុគ្គលិកត្រូវនឹងលក្ខខណ្ឌចម្រោះទេ
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-3 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              បង្ហាញបុគ្គលិកទាំងអស់វិញ
            </button>
          </div>
        )}
      </div>
    </>
  );
};
