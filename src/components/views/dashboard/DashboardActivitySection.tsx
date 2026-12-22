import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
} from '../../../types';
import {
  AttendanceTimingStatus,
  evaluateRecordInOutStatuses,
  formatClockString12h,
  formatTimeHHMM12h,
} from '../../../services/shifts';

interface DashboardActivitySectionProps {
  canManageDayOff: boolean;
  todayStr: string;
  todayDayOffEmployees: Employee[];
  todayScannedEmpIds: Set<string>;
  pendingEarlySubmissionsCount: number;
  pendingSwapRequestsCount: number;
  myMonthDayOffDates: string[];
  recentAttendance: AttendanceRecord[];
  empMap: Map<string, Employee>;
  shiftConfig: CompanyShiftConfig;
  weeklySchedulesMap: Record<string, EmployeeWeeklySchedule>;
  dayOffConfig?: DayOffScheduleConfig;
  onNavigate: (view: string) => void;
}

export const DashboardActivitySection: React.FC<DashboardActivitySectionProps> = ({
  canManageDayOff,
  todayStr,
  todayDayOffEmployees,
  todayScannedEmpIds,
  pendingEarlySubmissionsCount,
  pendingSwapRequestsCount,
  myMonthDayOffDates,
  recentAttendance,
  empMap,
  shiftConfig,
  weeklySchedulesMap,
  dayOffConfig,
  onNavigate,
}) => {
  return (
    <>
      {/* Row 2.5: Today's Scheduled Day Off Strip (Team Roster for Admin, Personal-Only for Staff) */}
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        {canManageDayOff ? (
          <>
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <CalendarRange className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-slate-900 text-sm">
                    បុគ្គលិកឈប់ប្រចាំសប្តាហ៍ថ្ងៃនេះ (Day Off)
                  </h3>
                  <span className="font-mono tabular-nums text-xs font-bold text-sky-700">
                    {todayDayOffEmployees.length} នាក់
                  </span>
                  {pendingEarlySubmissionsCount > 0 && (
                    <span className="text-xs font-semibold text-indigo-700">
                      · សំណើដើមខែរង់ចាំ Set {pendingEarlySubmissionsCount}
                    </span>
                  )}
                  {pendingSwapRequestsCount > 0 && (
                    <span className="text-xs font-semibold text-amber-700">
                      · សំណើប្តូរវេនរង់ចាំ {pendingSwapRequestsCount}
                    </span>
                  )}
                </div>

                {todayDayOffEmployees.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    {todayDayOffEmployees.map((emp) => {
                      const workedAnyway = todayScannedEmpIds.has(emp.emp_id);
                      return (
                        <span key={emp.emp_id} className="inline-flex items-center gap-1">
                          <span className="font-semibold text-slate-800">{emp.name}</span>
                          <span className="text-slate-400">({emp.department})</span>
                          {workedAnyway && (
                            <span className="text-emerald-600 font-semibold">· មកធ្វើការ</span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 mt-1">
                    គ្មានបុគ្គលិកជាប់កាលវិភាគ Day Off សម្រាប់ថ្ងៃនេះ ({todayStr}) ទេ
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('dayoff')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors self-start md:self-center"
            >
              <span>គ្រប់គ្រងកាលវិភាគ Day Off</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <CalendarRange className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm">
                  កាលវិភាគ Day Off របស់ខ្ញុំក្នុងខែនេះ
                </h3>
                <p className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                  {myMonthDayOffDates.length > 0
                    ? `ថ្ងៃឈប់ផ្លូវការ៖ ${myMonthDayOffDates
                        .map((d) => `${d.slice(8)}/${d.slice(5, 7)}`)
                        .join(' · ')}`
                    : 'មិនទាន់មានថ្ងៃ Day Off ផ្លូវការសម្រាប់ខែនេះទេ'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('dayoff')}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors self-start md:self-center"
            >
              <span>មើលប្រតិទិន Day Off របស់ខ្ញុំ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Row 3: Full-Width Recent Attendance Logs Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
            <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
              កំណត់ត្រាវត្តមានថ្មីៗ
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>មើលទាំងអស់</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200">
                <th className="py-3 px-4 whitespace-nowrap">កូដ</th>
                <th className="py-3 px-4 whitespace-nowrap">ឈ្មោះបុគ្គលិក</th>
                <th className="py-3 px-4 whitespace-nowrap">កាលបរិច្ឆេទ</th>
                <th className="py-3 px-4 whitespace-nowrap">ម៉ោងចូល</th>
                <th className="py-3 px-4 whitespace-nowrap">ម៉ោងចេញ</th>
                <th className="py-3 px-4 whitespace-nowrap">ស្ថានភាពចូល</th>
                <th className="py-3 px-4 whitespace-nowrap">ស្ថានភាពចេញ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentAttendance.length > 0 ? (
                recentAttendance.map((row) => {
                  const timing = evaluateRecordInOutStatuses({
                    record: row,
                    employee: empMap.get(row.emp_id),
                    shiftConfig,
                    weeklySchedulesMap,
                    dayOffConfig,
                  });

                  const renderCheckInBadge = (st: AttendanceTimingStatus) => {
                    if (st.kind === 'late') {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-700">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>{st.label}</span>
                        </span>
                      );
                    }
                    if (st.kind === 'early' || st.kind === 'on_time') {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{st.label}</span>
                        </span>
                      );
                    }
                    return <span className="text-[13px] font-semibold text-slate-600">{st.label}</span>;
                  };

                  const renderCheckOutBadge = (st: AttendanceTimingStatus) => {
                    if (st.kind === 'early') {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-700">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>{st.label}</span>
                        </span>
                      );
                    }
                    if (st.kind === 'on_time') {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>{st.label}</span>
                        </span>
                      );
                    }
                    if (st.kind === 'overtime') {
                      return (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-indigo-700">
                          <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>{st.label}</span>
                        </span>
                      );
                    }
                    return (
                      <span className="text-[13px] font-medium text-slate-500">{st.label}</span>
                    );
                  };

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-indigo-700 whitespace-nowrap">
                        {row.emp_id}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        <span>{row.emp_name || row.emp_id}</span>
                        {row.shift_label && (
                          <span className="text-[12.5px] font-normal text-slate-600">
                            {' '}
                            · {row.shift_label}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-mono tabular-nums text-[13px] whitespace-nowrap">
                        {row.date}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        <div>{formatClockString12h(row.check_in)}</div>
                        {timing.scheduledStart && (
                          <div className="text-[12px] font-normal text-slate-500">
                            កំណត់ {formatTimeHHMM12h(timing.scheduledStart)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        <div>{formatClockString12h(row.check_out)}</div>
                        {timing.scheduledEnd && (
                          <div className="text-[12px] font-normal text-slate-500">
                            កំណត់ {formatTimeHHMM12h(timing.scheduledEnd)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {renderCheckInBadge(timing.checkInStatus)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {renderCheckOutBadge(timing.checkOutStatus)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-sm">
                    មិនទាន់មានទិន្នន័យវត្តមាននៅឡើយទេ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};
