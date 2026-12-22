import React from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CalendarRange,
  Minus,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';

interface TrendIndicatorProps {
  delta: number;
  label: string;
}

const TrendIndicator: React.FC<TrendIndicatorProps> = ({ delta, label }) => {
  const isUp = delta > 0;
  const isDown = delta < 0;

  return (
    <div className="mt-2 flex items-center gap-1.5 text-xs">
      <span
        className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold ${
          isUp ? 'text-emerald-600' : isDown ? 'text-rose-600' : 'text-slate-500'
        }`}
      >
        {isUp ? (
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        ) : isDown ? (
          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Minus className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isUp ? `+${delta}%` : `${delta}%`}</span>
      </span>
      <span className="text-slate-400 truncate">{label}</span>
    </div>
  );
};

interface DashboardKpiStripProps {
  totalEmployeesCount: number;
  totalHeadcount: number;
  attendanceWeekTrend: number;
  presentCount: number;
  attendanceDayTrend: number;
  attendanceRate: number;
  activeLeaves: number;
  leaveDayTrend: number;
  pendingLeavesCount: number;
  departmentsCount: number;
  punctualityWeekTrend: number;
  canManageDayOff: boolean;
  todayDayOffCount: number;
  dayOffDayTrend: number;
  pendingEarlySubmissionsCount: number;
  pendingSwapRequestsCount: number;
  workedOnDayOffTodayCount: number;
  myTodayDayOff: boolean;
  myMonthDayOffCount: number;
  myMonthDayOffQuota: number;
  onNavigate: (view: string) => void;
}

export const DashboardKpiStrip: React.FC<DashboardKpiStripProps> = ({
  totalEmployeesCount,
  totalHeadcount,
  attendanceWeekTrend,
  presentCount,
  attendanceDayTrend,
  attendanceRate,
  activeLeaves,
  leaveDayTrend,
  pendingLeavesCount,
  departmentsCount,
  punctualityWeekTrend,
  canManageDayOff,
  todayDayOffCount,
  dayOffDayTrend,
  pendingEarlySubmissionsCount,
  pendingSwapRequestsCount,
  workedOnDayOffTodayCount,
  myTodayDayOff,
  myMonthDayOffCount,
  myMonthDayOffQuota,
  onNavigate,
}) => {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
      {/* KPI 1: Active Staff + 7-Day Attendance Volume Trend */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">បុគ្គលិកសកម្ម</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5 font-mono tabular-nums">
              {totalHeadcount}
            </div>
            <TrendIndicator delta={attendanceWeekTrend} label="វត្តមាន ៧ថ្ងៃ" />
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums">សរុបក្នុងបញ្ជី {totalEmployeesCount} នាក់</span>
          <button
            type="button"
            onClick={() => onNavigate('employees')}
            className="text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            មើលបញ្ជី
          </button>
        </div>
      </div>

      {/* KPI 2: Present Today + Day-over-Day Attendance Trend */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">វត្តមានថ្ងៃនេះ</div>
            <div className="text-3xl font-extrabold text-emerald-600 mt-1.5 font-mono tabular-nums">
              {presentCount}
            </div>
            <TrendIndicator delta={attendanceDayTrend} label="ធៀបម្សិលមិញ" />
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-emerald-700 font-semibold font-mono tabular-nums flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            <span>អត្រាមកធ្វើការ {attendanceRate}%</span>
          </span>
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            ស្កេនវត្តមាន
          </button>
        </div>
      </div>

      {/* KPI 3: On Leave Today + Day-over-Day Leave Trend */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">សុំច្បាប់ថ្ងៃនេះ</div>
            <div className="text-3xl font-extrabold text-amber-600 mt-1.5 font-mono tabular-nums">
              {activeLeaves}
            </div>
            <TrendIndicator delta={leaveDayTrend} label="ធៀបម្សិលមិញ" />
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums">រង់ចាំអនុម័ត {pendingLeavesCount}</span>
          <button
            type="button"
            onClick={() => onNavigate('leaves')}
            className="text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            សុំច្បាប់
          </button>
        </div>
      </div>

      {/* KPI 4: Departments + Weekly On-Time Punctuality Trend */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">នាយកដ្ឋាន</div>
            <div className="text-3xl font-extrabold text-indigo-600 mt-1.5 font-mono tabular-nums">
              {departmentsCount}
            </div>
            <TrendIndicator delta={punctualityWeekTrend} label="ទាន់ពេល ៧ថ្ងៃ" />
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>ផ្នែកទាំងអស់សកម្ម</span>
          <button
            type="button"
            onClick={() => onNavigate('departments')}
            className="text-indigo-600 hover:text-indigo-800 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            គ្រប់គ្រង
          </button>
        </div>
      </div>

      {/* KPI 5: Scheduled Day Off Today — Role-Scoped Link to Day Off View */}
      <button
        type="button"
        onClick={() => onNavigate('dayoff')}
        className="group bg-white p-5 rounded-2xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50/20 flex flex-col justify-between text-left transition-colors cursor-pointer sm:col-span-2 lg:col-span-1"
      >
        {canManageDayOff ? (
          <>
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">Day Off ថ្ងៃនេះ</div>
                <div className="text-3xl font-extrabold text-sky-600 mt-1.5 font-mono tabular-nums">
                  {todayDayOffCount}
                </div>
                <TrendIndicator delta={dayOffDayTrend} label="ធៀបម្សិលមិញ" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 group-hover:bg-sky-100 flex items-center justify-center shrink-0 transition-colors">
                <CalendarRange className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500 w-full">
              <span className="font-mono tabular-nums truncate">
                {pendingEarlySubmissionsCount > 0
                  ? `សំណើដើមខែ ${pendingEarlySubmissionsCount}`
                  : pendingSwapRequestsCount > 0
                    ? `សំណើប្តូរ ${pendingSwapRequestsCount}`
                    : workedOnDayOffTodayCount > 0
                      ? `មកធ្វើការ ${workedOnDayOffTodayCount} នាក់`
                      : 'ឈប់ប្រចាំសប្តាហ៍'}
              </span>
              <span className="text-sky-700 group-hover:text-sky-900 font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <span>កាលវិភាគ</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3 w-full">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">Day Off របស់ខ្ញុំ</div>
                <div className="text-2xl font-extrabold text-sky-600 mt-2 font-mono tabular-nums">
                  {myTodayDayOff ? 'OFF ថ្ងៃនេះ' : `${myMonthDayOffCount}/${myMonthDayOffQuota}`}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {myTodayDayOff ? 'ថ្ងៃនេះជាថ្ងៃឈប់របស់អ្នក' : 'ថ្ងៃឈប់ក្នុងខែនេះ'}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 group-hover:bg-sky-100 flex items-center justify-center shrink-0 transition-colors">
                <CalendarRange className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500 w-full">
              <span className="truncate">កាលវិភាគផ្ទាល់ខ្លួន</span>
              <span className="text-sky-700 group-hover:text-sky-900 font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                <span>បើកមើល</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </>
        )}
      </button>
    </div>
  );
};
