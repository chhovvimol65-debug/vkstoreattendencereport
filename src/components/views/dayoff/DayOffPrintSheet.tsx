import React from 'react';
import { DayOffScheduleConfig, Employee } from '../../../types';
import {
  getEmployeeMonthDayOffSummary,
  getKhmerWeekdayShort,
  getWeekdayOfIsoDate,
  resolveEmployeeDayOffStatus,
} from '../../../services/dayOff';

interface DayOffPrintSheetProps {
  effectiveStoreName: string;
  monthStartDisplay: string;
  monthEndDisplay: string;
  selectedMonth: string;
  selectedDept: string;
  filteredEmployees: Employee[];
  monthDates: string[];
  dayOffConfig: DayOffScheduleConfig;
  attendanceSet: Set<string>;
  approvedLeaveSet: Set<string>;
  employeeSummaries: Map<string, ReturnType<typeof getEmployeeMonthDayOffSummary>>;
  preparedBy: string;
  preparedBySignature: string;
}

export const DayOffPrintSheet: React.FC<DayOffPrintSheetProps> = ({
  effectiveStoreName,
  monthStartDisplay,
  monthEndDisplay,
  selectedMonth,
  selectedDept,
  filteredEmployees,
  monthDates,
  dayOffConfig,
  attendanceSet,
  approvedLeaveSet,
  employeeSummaries,
  preparedBy,
  preparedBySignature,
}) => {
  return (
    <div className="hidden print-only text-slate-900">
      {/* Official Header */}
      <div className="border-b-2 border-slate-800 pb-2 mb-2.5 flex items-start justify-between gap-4">
        <div>
          <div className="font-muol text-xs text-slate-700">{effectiveStoreName}</div>
          <h1 className="font-muol text-base text-slate-900 mt-0.5">
            កាលវិភាគប្រចាំខែ (Day Off Roster)
          </h1>
          <div className="text-[10.5px] text-slate-700 mt-0.5">
            កាលបរិច្ឆេទ៖{' '}
            <strong className="font-mono text-slate-900">
              {monthStartDisplay} ដល់ {monthEndDisplay}
            </strong>
            <span className="mx-2 text-slate-400">|</span>
            <span>
              នាយកដ្ឋាន៖{' '}
              <strong className="text-slate-900">
                {selectedDept === 'all' ? 'ទាំងអស់' : selectedDept}
              </strong>
            </span>
          </div>
        </div>

        <div className="text-right text-[10px] text-slate-700 space-y-0.5">
          <div>
            បុគ្គលិកសរុប៖{' '}
            <strong className="font-mono text-slate-900">{filteredEmployees.length} នាក់</strong>
            <span className="mx-1.5 text-slate-400">·</span>
            កូតា៖{' '}
            <strong className="font-mono text-slate-900">
              {dayOffConfig.monthlyQuotaDays} ថ្ងៃ/ខែ
            </strong>
          </div>
          <div>
            រៀបចំដោយ៖{' '}
            <strong className="text-slate-900">{preparedBy}</strong>
          </div>
          <div>
            កាលបរិច្ឆេទបោះពុម្ព៖{' '}
            <span className="font-mono">
              {new Date().toLocaleDateString('km-KH')} {new Date().toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>
      </div>

      {/* Full-Month A4 Landscape Table */}
      <table className="w-full table-fixed border-collapse border border-slate-400 text-[8.5px]">
        <colgroup>
          <col className="w-[22px]" />
          <col className="w-[146px]" />
          {monthDates.map((dateStr) => (
            <col key={`pcol-${dateStr}`} />
          ))}
          <col className="w-[28px]" />
          <col className="w-[28px]" />
          <col className="w-[32px]" />
        </colgroup>

        <thead className="bg-slate-100 [display:table-header-group]">
          <tr className="text-slate-800 font-bold">
            <th className="border border-slate-400 py-1 px-0.5 text-center">ល.រ</th>
            <th className="border border-slate-400 py-1 px-1.5 text-left">ឈ្មោះបុគ្គលិក</th>
            {monthDates.map((dateStr) => {
              const dayNum = dateStr.slice(8, 10);
              const wd = getWeekdayOfIsoDate(dateStr);
              const wdShort = getKhmerWeekdayShort(wd);
              const isSunday = wd === 0;
              return (
                <th
                  key={`pth-${dateStr}`}
                  className={`border border-slate-400 py-1 px-0 text-center leading-tight ${
                    isSunday ? 'bg-rose-50 text-rose-800' : ''
                  }`}
                >
                  <div className="font-mono font-bold text-[8.5px]">{dayNum}</div>
                  <div className="text-[7.5px] font-medium opacity-85">{wdShort}</div>
                </th>
              );
            })}
            <th className="border border-slate-400 py-1 px-0.5 text-center bg-sky-50 text-sky-900">
              OFF
            </th>
            <th className="border border-slate-400 py-1 px-0.5 text-center bg-indigo-50 text-indigo-900">
              ច្បាប់
            </th>
            <th className="border border-slate-400 py-1 px-0.5 text-center bg-emerald-50 text-emerald-900">
              ធ្វើការ
            </th>
          </tr>
        </thead>

        <tbody>
          {filteredEmployees.length > 0 ? (
            filteredEmployees.map((emp, idx) => {
              let empOffCount = 0;
              let empLeaveCount = 0;
              let empWorkCount = 0;

              const dayCells = monthDates.map((dateStr) => {
                const resolved = resolveEmployeeDayOffStatus(emp.emp_id, dateStr, dayOffConfig);
                const hasScan = attendanceSet.has(`${emp.emp_id}_${dateStr}`);
                const hasLeave = approvedLeaveSet.has(`${emp.emp_id}_${dateStr}`);
                const isSunday = getWeekdayOfIsoDate(dateStr) === 0;

                let cellStyle = isSunday ? 'bg-rose-50/40 text-slate-400' : 'bg-white text-slate-400';
                let mark = '';

                if (resolved.isDayOff) {
                  empOffCount += 1;
                  if (hasScan) {
                    empWorkCount += 1;
                    cellStyle = 'bg-emerald-100 text-emerald-900 font-bold';
                    mark = 'O✓';
                  } else {
                    cellStyle = 'bg-sky-100 text-sky-900 font-bold';
                    mark = 'OFF';
                  }
                } else if (hasLeave) {
                  empLeaveCount += 1;
                  cellStyle = 'bg-indigo-100 text-indigo-900 font-semibold';
                  mark = 'ច្បា';
                } else if (hasScan) {
                  empWorkCount += 1;
                  cellStyle = 'text-emerald-700 font-bold';
                  mark = '✓';
                }

                return (
                  <td
                    key={`pcell-${emp.emp_id}-${dateStr}`}
                    className={`border border-slate-300 py-1 px-0 text-center font-mono tabular-nums text-[8px] leading-none ${cellStyle}`}
                  >
                    {mark}
                  </td>
                );
              });

              return (
                <tr key={`prow-${emp.emp_id}`} className="break-inside-avoid">
                  <td className="border border-slate-300 py-1 px-0.5 text-center font-mono tabular-nums text-slate-700">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 py-1 px-1.5 text-left">
                    <div className="font-bold text-[9.5px] text-slate-900 leading-tight truncate">
                      {emp.name}
                    </div>
                    <div className="text-[7.5px] text-slate-600 font-mono truncate">
                      {emp.emp_id} · {emp.department || '—'}
                    </div>
                  </td>
                  {dayCells}
                  <td className="border border-slate-300 py-1 px-0.5 text-center font-mono tabular-nums font-bold text-sky-900 bg-sky-50/60">
                    {empOffCount}
                  </td>
                  <td className="border border-slate-300 py-1 px-0.5 text-center font-mono tabular-nums font-bold text-indigo-900 bg-indigo-50/60">
                    {empLeaveCount}
                  </td>
                  <td className="border border-slate-300 py-1 px-0.5 text-center font-mono tabular-nums font-bold text-emerald-900 bg-emerald-50/60">
                    {empWorkCount}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td
                colSpan={monthDates.length + 5}
                className="border border-slate-300 py-6 text-center text-xs text-slate-500"
              >
                មិនមានបុគ្គលិកសម្រាប់ខែ {selectedMonth} ទេ
              </td>
            </tr>
          )}
        </tbody>

        <tfoot>
          <tr className="bg-slate-100 font-bold text-slate-800 break-inside-avoid">
            <td
              colSpan={2}
              className="border border-slate-400 py-1.5 px-1.5 text-left text-[9px]"
            >
              សរុបអ្នកឈប់ប្រចាំថ្ងៃ (OFF)
            </td>
            {monthDates.map((dateStr) => {
              const dayOffTotal = filteredEmployees.reduce((acc, emp) => {
                return (
                  acc +
                  (resolveEmployeeDayOffStatus(emp.emp_id, dateStr, dayOffConfig).isDayOff ? 1 : 0)
                );
              }, 0);
              return (
                <td
                  key={`pfoot-${dateStr}`}
                  className="border border-slate-400 py-1.5 px-0 text-center font-mono tabular-nums text-[8.5px]"
                >
                  {dayOffTotal}
                </td>
              );
            })}
            <td className="border border-slate-400 py-1.5 px-0.5 text-center font-mono tabular-nums text-sky-900">
              {filteredEmployees.reduce(
                (sum, emp) => sum + (employeeSummaries.get(emp.emp_id)?.count ?? 0),
                0
              )}
            </td>
            <td className="border border-slate-400 py-1.5 px-0.5 text-center font-mono tabular-nums text-indigo-900">
              {filteredEmployees.reduce((sum, emp) => {
                return (
                  sum +
                  monthDates.filter(
                    (d) =>
                      !resolveEmployeeDayOffStatus(emp.emp_id, d, dayOffConfig).isDayOff &&
                      approvedLeaveSet.has(`${emp.emp_id}_${d}`)
                  ).length
                );
              }, 0)}
            </td>
            <td className="border border-slate-400 py-1.5 px-0.5 text-center font-mono tabular-nums text-emerald-900">
              {filteredEmployees.reduce((sum, emp) => {
                return (
                  sum + monthDates.filter((d) => attendanceSet.has(`${emp.emp_id}_${d}`)).length
                );
              }, 0)}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Legend + Standard 3-Column Sign-Off Block */}
      <div className="mt-2.5 space-y-3 break-inside-avoid">
        <div className="flex flex-wrap items-center gap-4 text-[9px] text-slate-700 border border-slate-300 bg-slate-50 px-2.5 py-1.5 rounded">
          <span className="font-bold text-slate-900">កំណត់សម្គាល់៖</span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 font-mono font-bold text-sky-900">
              OFF
            </span>
            <span>ថ្ងៃឈប់ប្រចាំខែ (Day Off)</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-300 font-bold text-indigo-900">
              ច្បា
            </span>
            <span>សុំច្បាប់អនុញ្ញាត</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono font-bold text-emerald-700">
              ✓
            </span>
            <span>មកធ្វើការធម្មតា</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 font-mono font-bold text-emerald-900">
              O✓
            </span>
            <span>មកធ្វើការនៅថ្ងៃ Off</span>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-8 pt-1 text-center text-[10px] text-slate-800">
          <div className="space-y-9">
            <div className="font-bold">រៀបចំដោយ (Prepared By)</div>
            <div className="border-t border-slate-400 pt-1 w-44 mx-auto">
              ឈ្មោះ៖ {preparedBySignature}
              <div className="text-[9px] text-slate-600 mt-0.5">កាលបរិច្ឆេទ៖ ....../....../......</div>
            </div>
          </div>
          <div className="space-y-9">
            <div className="font-bold">ត្រួតពិនិត្យដោយ (Checked By)</div>
            <div className="border-t border-slate-400 pt-1 w-44 mx-auto">
              ឈ្មោះ៖ ..............................
              <div className="text-[9px] text-slate-600 mt-0.5">កាលបរិច្ឆេទ៖ ....../....../......</div>
            </div>
          </div>
          <div className="space-y-9">
            <div className="font-bold">អនុម័តដោយ (Approved By)</div>
            <div className="border-t border-slate-400 pt-1 w-44 mx-auto">
              ឈ្មោះ៖ ..............................
              <div className="text-[9px] text-slate-600 mt-0.5">កាលបរិច្ឆេទ៖ ....../....../......</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
