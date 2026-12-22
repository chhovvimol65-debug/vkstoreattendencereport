import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import type {
  AttendanceRecord,
  CurrentUser,
  DayOffScheduleConfig,
  LeaveRequest,
  SystemSettings,
} from '../../types';
import {
  evaluateRecordInOutStatuses,
  formatClockString12h,
  getShiftLabel,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
} from '../../services/shifts';
import { computeRecordOtHours } from '../../services/attendanceAnalytics';
import { AttendanceAnalyticsPanel } from '../reports/AttendanceAnalyticsPanel';

interface MyReportsViewProps {
  currentUser: CurrentUser;
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  dayOffConfig?: DayOffScheduleConfig;
  settings?: SystemSettings;
  onSyncDateRange?: (fromDate: string, toDate: string) => Promise<unknown>;
}

export const MyReportsView: React.FC<MyReportsViewProps> = ({
  currentUser,
  attendance,
  leaves,
  dayOffConfig,
  settings,
  onSyncDateRange,
}) => {
  const actor = currentUser.employee;
  const [recentLimit, setRecentLimit] = useState<number>(15);

  const shiftConfig = useMemo(() => parseCompanyShiftConfig(settings), [settings]);
  const weeklySchedulesMap = useMemo(
    () => parseEmployeeWeeklySchedulesMap(settings),
    [settings]
  );

  const myAttendance = useMemo(
    () =>
      attendance
        .filter((r) => r.emp_id === actor.emp_id && r.log_id !== 'DAY-OFF')
        .sort((a, b) => b.date.localeCompare(a.date) || (b.check_in || '').localeCompare(a.check_in || '')),
    [attendance, actor.emp_id]
  );

  const myLeaves = useMemo(
    () => leaves.filter((l) => l.emp_id === actor.emp_id),
    [leaves, actor.emp_id]
  );

  const displayedHistory = myAttendance.slice(0, recentLimit);

  return (
    <div className="space-y-6 pb-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-muol text-lg sm:text-xl text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-600 shrink-0" />
            <span>របាយការណ៍វត្តមាន និងនិន្នាការផ្ទាល់ខ្លួន</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {actor.name} ·{' '}
            <span className="font-mono tabular-nums font-semibold text-indigo-700">
              {actor.emp_id}
            </span>{' '}
            · {actor.department || 'បុគ្គលិក'}
          </p>
        </div>
      </div>

      {/* Reusable Personal Analytics & Trend Charts */}
      <AttendanceAnalyticsPanel
        mode="personal"
        employees={[actor]}
        attendance={myAttendance}
        leaves={myLeaves}
        dayOffConfig={dayOffConfig}
        settings={settings}
        onlyEmpId={actor.emp_id}
        onSyncDateRange={onSyncDateRange}
      />

      {/* Compact Personal Attendance History Table */}
      <section className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-muol text-sm sm:text-base text-slate-900">
              ប្រវត្តិកំណត់ត្រាវត្តមានចុងក្រោយ
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              បង្ហាញម៉ោងចូល-ចេញ ម៉ោងការងារ និងម៉ោងបន្ថែម OT ផ្ទាល់ខ្លួន
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
            សរុប {myAttendance.length} ដង
          </span>
        </div>

        {displayedHistory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            មិនទាន់មានកំណត់ត្រាវត្តមានផ្ទាល់ខ្លួនទេ។
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">កាលបរិច្ឆេទ</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">វេន</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">ចូល - ចេញ</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">ម៉ោងធ្វើការ</th>
                  <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">OT</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">ស្ថានភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedHistory.map((rec) => {
                  const timing = evaluateRecordInOutStatuses({
                    record: rec,
                    employee: actor,
                    shiftConfig,
                    weeklySchedulesMap,
                    dayOffConfig,
                  });
                  const isLate =
                    timing.checkInStatus.kind === 'late' || rec.status === 'Late';
                  const otHours = computeRecordOtHours({
                    record: rec,
                    employee: actor,
                    shiftConfig,
                    weeklySchedulesMap,
                    dayOffConfig,
                  });
                  const workHours = Number(rec.work_hours) || 0;
                  return (
                    <tr key={rec.id || rec.log_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {rec.date}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {rec.shift_label ||
                          (rec.shift_id ? getShiftLabel(rec.shift_id, shiftConfig) : '—')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatClockString12h(rec.check_in)} -{' '}
                        {rec.check_out ? formatClockString12h(rec.check_out) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {workHours > 0 ? `${workHours.toFixed(1)}h` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-violet-700 whitespace-nowrap">
                        {otHours > 0 ? `+${otHours.toFixed(1)}h` : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isLate ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {isLate ? (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{isLate ? 'យឺត' : 'ទាន់ពេល'}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {myAttendance.length > recentLimit && (
          <div className="p-3.5 border-t border-slate-100 flex justify-center">
            <button
              type="button"
              onClick={() => setRecentLimit((n) => n + 20)}
              className="min-h-[42px] px-4 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Clock className="w-4 h-4" />
              <span>បង្ហាញបន្ថែម (២០ ជួរទៀត)</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
