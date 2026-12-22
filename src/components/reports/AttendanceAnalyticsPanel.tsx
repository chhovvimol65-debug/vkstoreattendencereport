import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  CalendarRange,
  Clock,
  Loader2,
  Minus,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AttendanceRecord,
  DayOffScheduleConfig,
  Department,
  Employee,
  LeaveRequest,
  SystemSettings,
} from '../../types';
import { getTodayDateString } from '../../utils/helpers';
import {
  buildAttendanceAnalytics,
  resolveAnalyticsPeriod,
  type AnalyticsTimeframe,
} from '../../services/attendanceAnalytics';

interface AttendanceAnalyticsPanelProps {
  mode: 'team' | 'personal';
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  departments?: Department[];
  dayOffConfig?: DayOffScheduleConfig;
  settings?: SystemSettings;
  onlyEmpId?: string;
  onSyncDateRange?: (fromDate: string, toDate: string) => Promise<unknown>;
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
}

const KhmerChartTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  unitSuffix?: string;
}> = ({ active, payload, label, unitSuffix = '' }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3 py-2.5 shadow-md text-xs space-y-1">
      {label && <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={`${entry.name || 'item'}-${idx}`} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-700">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: entry.color || '#4f46e5' }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-mono tabular-nums font-bold text-slate-900">
            {entry.value ?? 0}
            {unitSuffix}
          </span>
        </div>
      ))}
    </div>
  );
};

const TrendDeltaLine: React.FC<{
  delta: number;
  unit?: string;
  compareLabel: string;
  invertGood?: boolean;
}> = ({ delta, unit = '%', compareLabel, invertGood = false }) => {
  const isZero = delta === 0;
  const isPositive = delta > 0;
  const isGood = invertGood ? !isPositive : isPositive;

  const colorClass = isZero
    ? 'text-slate-500'
    : isGood
      ? 'text-emerald-700'
      : 'text-rose-600';

  return (
    <div className="flex items-center gap-1.5 text-xs mt-1.5 flex-wrap">
      <span className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-bold ${colorClass}`}>
        {isZero ? (
          <Minus className="w-3.5 h-3.5 shrink-0" />
        ) : isPositive ? (
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>
          {isPositive ? `+${delta}` : delta}
          {unit}
        </span>
      </span>
      <span className="text-slate-500 truncate">ធៀប {compareLabel}</span>
    </div>
  );
};

export const AttendanceAnalyticsPanel: React.FC<AttendanceAnalyticsPanelProps> = ({
  mode,
  employees,
  attendance,
  leaves,
  departments = [],
  dayOffConfig,
  settings,
  onlyEmpId,
  onSyncDateRange,
}) => {
  const todayStr = getTodayDateString();
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>('30d');
  const [selectedMonth, setSelectedMonth] = useState<string>(todayStr.slice(0, 7));
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [comparisonMode, setComparisonMode] = useState<'department' | 'period'>(
    mode === 'team' ? 'department' : 'period'
  );
  const [isSyncingRange, setIsSyncingRange] = useState<boolean>(false);

  const resolvedPeriod = useMemo(
    () => resolveAnalyticsPeriod(timeframe, selectedMonth, todayStr),
    [timeframe, selectedMonth, todayStr]
  );

  // Sync both previous and current date ranges so trend comparisons are accurate
  useEffect(() => {
    if (!onSyncDateRange) return;
    let active = true;
    setIsSyncingRange(true);
    void Promise.resolve(
      onSyncDateRange(resolvedPeriod.prevFromDate, resolvedPeriod.toDate)
    ).finally(() => {
      if (active) setIsSyncingRange(false);
    });
    return () => {
      active = false;
    };
  }, [resolvedPeriod.prevFromDate, resolvedPeriod.toDate, onSyncDateRange]);

  const analytics = useMemo(
    () =>
      buildAttendanceAnalytics({
        timeframe,
        selectedMonth,
        todayStr,
        employees,
        attendance,
        leaves,
        settings,
        dayOffConfig,
        departmentFilter: mode === 'team' ? departmentFilter : 'ALL',
        onlyEmpId: mode === 'personal' ? onlyEmpId : undefined,
      }),
    [
      timeframe,
      selectedMonth,
      todayStr,
      employees,
      attendance,
      leaves,
      settings,
      dayOffConfig,
      mode,
      departmentFilter,
      onlyEmpId,
    ]
  );

  const departmentOptions = useMemo(() => {
    const names = new Set<string>();
    departments.forEach((d) => {
      if (d.dept_name) names.add(d.dept_name);
    });
    employees.forEach((e) => {
      if (e.status === 'Active' && e.department) names.add(e.department);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [departments, employees]);

  const { current, deltas, period, dailySeries, comparisonBars, departmentRows, leaveAndDayOffBreakdown } =
    analytics;
  const totalLeaveAndDayOffDays = current.leaveDays + current.dayOffDays;
  const hasAnyDailyActivity = dailySeries.some(
    (d) => d.onTime > 0 || d.late > 0 || d.absent > 0 || d.leaveDays > 0 || d.dayOffDays > 0
  );

  return (
    <div className="space-y-5">
      {/* Controls & Timeframe Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 no-print">
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Timeframe Control */}
          <div
            role="group"
            aria-label="ជ្រើសរើសចន្លោះពេលវិភាគ"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1"
          >
            {(
              [
                { id: '7d', label: '៧ ថ្ងៃ' },
                { id: '30d', label: '៣០ ថ្ងៃ' },
                { id: 'month', label: 'ប្រចាំខែ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeframe(opt.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  timeframe === opt.id
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {timeframe === 'month' && (
            <input
              type="month"
              value={selectedMonth}
              max={todayStr.slice(0, 7)}
              onChange={(e) => setSelectedMonth(e.target.value || todayStr.slice(0, 7))}
              aria-label="ជ្រើសរើសខែ"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          )}

          {mode === 'team' && (
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="ចម្រោះតាមនាយកដ្ឋាន"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            >
              <option value="ALL">គ្រប់នាយកដ្ឋានទាំងអស់</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          {isSyncingRange && <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />}
          <CalendarRange className="w-4 h-4 text-indigo-600 shrink-0" />
          <span className="font-mono tabular-nums font-medium text-slate-700">
            {period.fromDate} ដល់ {period.toDate}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">ធៀប {period.prevLabel}</span>
        </div>
      </div>

      {/* 4 KPI Summary Cards with Period Comparison Deltas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: On-Time Rate */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">អត្រាទាន់ពេល (On-Time)</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-700 mt-1.5 font-mono tabular-nums">
                {current.onTimeRatePct}%
              </div>
              <TrendDeltaLine
                delta={deltas.onTimeRatePp}
                unit=" pp"
                compareLabel={period.prevLabel}
              />
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
            <span>ទាន់ពេល {current.onTimeCount}</span>
            <span>យឺត {current.lateCount}</span>
          </div>
        </div>

        {/* KPI 2: Check-Ins & Attendance Rate */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">
                {mode === 'team' ? 'វត្តមានសរុបក្រុម' : 'វត្តមានរបស់ខ្ញុំ'}
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold text-indigo-700 mt-1.5 font-mono tabular-nums">
                {current.totalCheckIns}
              </div>
              <TrendDeltaLine
                delta={deltas.checkInsPct}
                unit="%"
                compareLabel={period.prevLabel}
              />
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/70 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
            <span>វត្តមាន {current.attendanceRatePct}%</span>
            <span>អវត្តមាន {current.absentDays} ថ្ងៃ</span>
          </div>
        </div>

        {/* KPI 3: Work Hours & Overtime */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">ម៉ោងការងារ និង OT</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1.5 font-mono tabular-nums">
                {current.totalWorkHours.toFixed(1)}
                <span className="text-base font-bold text-slate-500 ml-1">h</span>
              </div>
              <TrendDeltaLine
                delta={deltas.workHoursPct}
                unit="%"
                compareLabel={period.prevLabel}
              />
            </div>
            <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 border border-violet-200/70 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-violet-700 font-bold">
              OT សរុប {current.totalOtHours.toFixed(1)}h
            </span>
            <span className="text-slate-500">
              {deltas.otHoursPct >= 0 ? `+${deltas.otHoursPct}%` : `${deltas.otHoursPct}%`} OT
            </span>
          </div>
        </div>

        {/* KPI 4: Leaves & Day Off */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">ឈប់សម្រាក និង Day Off</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-sky-700 mt-1.5 font-mono tabular-nums">
                {totalLeaveAndDayOffDays}
                <span className="text-base font-bold text-slate-500 ml-1">ថ្ងៃ</span>
              </div>
              <TrendDeltaLine
                delta={deltas.leaveAndDayOffPct}
                unit="%"
                compareLabel={period.prevLabel}
              />
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 border border-sky-200/70 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
            <span>ច្បាប់ {current.leaveDays} ថ្ងៃ</span>
            <span>
              Day Off {current.dayOffDays}
              {current.workedOnDayOffDays > 0 ? ` (ធ្វើ ${current.workedOnDayOffDays})` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* 4 Charts Grid (2x2 on Desktop, 1-col on Mobile) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Chart 1: Daily Attendance (On-Time / Late / Absent Trend) */}
        <section className="min-w-0 bg-white p-5 rounded-2xl border border-slate-200/90 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-muol text-sm sm:text-base text-slate-900">
                និន្នាការមកធ្វើការ ទាន់ពេល និងយឺតប្រចាំថ្ងៃ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                បង្ហាញចំនួនវត្តមានទាន់ពេល យឺត និងអវត្តមានតាមថ្ងៃនីមួយៗ
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 shrink-0">
              {dailySeries.length} ថ្ងៃ
            </span>
          </div>

          {!hasAnyDailyActivity ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-slate-500">
              មិនទាន់មានទិន្នន័យវត្តមានសម្រាប់រយៈពេលនេះទេ។
            </div>
          ) : (
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<KhmerChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="onTime"
                    name="ទាន់ពេល"
                    stackId="att"
                    fill="#16a34a"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="late"
                    name="យឺត"
                    stackId="att"
                    fill="#d97706"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="absent"
                    name="អវត្តមាន"
                    stackId="att"
                    fill="#dc2626"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Chart 2: Total Work Hours & OT Hours Trend */}
        <section className="min-w-0 bg-white p-5 rounded-2xl border border-slate-200/90 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-muol text-sm sm:text-base text-slate-900">
                ម៉ោងធ្វើការសរុប និងម៉ោងបន្ថែម OT
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ប្រៀបធៀបម៉ោងការងារជាក់ស្តែង និងម៉ោងលើសវេនស្តង់ដារ (OT)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold text-violet-700 shrink-0">
              OT {current.totalOtHours.toFixed(1)}h
            </span>
          </div>

          {current.totalWorkHours <= 0 ? (
            <div className="h-[260px] flex items-center justify-center text-sm text-slate-500">
              មិនទាន់មានកំណត់ត្រាម៉ោងធ្វើការសម្រាប់រយៈពេលនេះទេ។
            </div>
          ) : (
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dailySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="workHoursFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<KhmerChartTooltip unitSuffix="h" />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="workHours"
                    name="ម៉ោងការងារ"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#workHoursFill)"
                  />
                  <Bar
                    dataKey="otHours"
                    name="ម៉ោង OT"
                    fill="#7c3aed"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                  <Line
                    type="monotone"
                    dataKey="otHours"
                    name="និន្នាការ OT"
                    stroke="#6d28d9"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Chart 3: Department Comparison (Team) / Period-vs-Period Comparison */}
        <section className="min-w-0 bg-white p-5 rounded-2xl border border-slate-200/90 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <h3 className="font-muol text-sm sm:text-base text-slate-900">
                {mode === 'team' && comparisonMode === 'department'
                  ? 'ប្រៀបធៀបវត្តមានតាមផ្នែក (Departments)'
                  : `ប្រៀបធៀប ${period.label} ទល់ ${period.prevLabel}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {mode === 'team' && comparisonMode === 'department'
                  ? 'ស្ថិតិទាន់ពេល យឺត និងម៉ោងការងារតាមនាយកដ្ឋាននីមួយៗ'
                  : 'ការប្រែប្រួលវត្តមាន ម៉ោងការងារ OT និងឈប់សម្រាកធៀបរយៈពេលមុន'}
              </p>
            </div>

            {mode === 'team' && (
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setComparisonMode('department')}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    comparisonMode === 'department'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>តាមផ្នែក</span>
                </button>
                <button
                  type="button"
                  onClick={() => setComparisonMode('period')}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                    comparisonMode === 'period'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>ធៀបរយៈពេល</span>
                </button>
              </div>
            )}
          </div>

          {mode === 'team' && comparisonMode === 'department' ? (
            departmentRows.length === 0 ? (
              <div className="h-[260px] flex items-center justify-center text-sm text-slate-500">
                មិនទាន់មានទិន្នន័យនាយកដ្ឋានទេ។
              </div>
            ) : (
              <div className="space-y-4">
                <div className="h-[210px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={departmentRows}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="department"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<KhmerChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="onTimeCount" name="ទាន់ពេល" fill="#16a34a" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="lateCount" name="យឺត" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Clean Tabular Summary per Department */}
                <div className="divide-y divide-slate-100 text-xs">
                  {departmentRows.slice(0, 5).map((dept) => (
                    <div
                      key={dept.department}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 font-semibold text-slate-800 truncate">
                        {dept.department}
                        <span className="text-slate-400 font-normal ml-1.5 font-mono tabular-nums">
                          ({dept.headcount} នាក់)
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                        <span className="text-emerald-700 font-bold">{dept.onTimeRatePct}%</span>
                        <span className="text-slate-600">{dept.workHours.toFixed(1)}h</span>
                        <span className="text-violet-700 font-semibold">
                          OT {dept.otHours.toFixed(1)}h
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : (
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparisonBars}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<KhmerChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="current"
                    name={period.label}
                    fill="#4f46e5"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="previous"
                    name={period.prevLabel}
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Chart 4: Leaves & Day Off Breakdown */}
        <section className="min-w-0 bg-white p-5 rounded-2xl border border-slate-200/90 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-muol text-sm sm:text-base text-slate-900">
                ស្ថិតិឈប់សម្រាក និង Day Off
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ការបែងចែកថ្ងៃច្បាប់ដែលបានអនុម័ត និងកាលវិភាគ Day Off ក្នុងរយៈពេលនេះ
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-sky-700 shrink-0">
              {totalLeaveAndDayOffDays} ថ្ងៃ
            </span>
          </div>

          {leaveAndDayOffBreakdown.length === 0 ? (
            <div className="h-[260px] flex flex-col items-center justify-center text-sm text-slate-500 text-center gap-1.5">
              <CalendarDays className="w-7 h-7 text-slate-300" />
              <span>គ្មានថ្ងៃឈប់សម្រាក ឬ Day Off ក្នុងរយៈពេលនេះទេ។</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-5 h-[210px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip content={<KhmerChartTooltip unitSuffix=" ថ្ងៃ" />} />
                    <Pie
                      data={leaveAndDayOffBreakdown}
                      dataKey="days"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={76}
                      paddingAngle={leaveAndDayOffBreakdown.length > 1 ? 3 : 0}
                      stroke="none"
                    >
                      {leaveAndDayOffBreakdown.map((item) => (
                        <Cell key={item.key} fill={item.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="sm:col-span-7 divide-y divide-slate-100 text-xs sm:text-sm">
                {leaveAndDayOffBreakdown.map((item) => (
                  <div
                    key={item.key}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 text-slate-700 min-w-0">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                      {item.days} ថ្ងៃ
                    </span>
                  </div>
                ))}

                <div className="pt-2.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>សំណើច្បាប់កំពុងរង់ចាំ</span>
                  <span className="font-mono tabular-nums font-bold text-amber-700">
                    {analytics.pendingLeavesCount} សំណើ
                  </span>
                </div>
                {current.workedOnDayOffDays > 0 && (
                  <div className="pt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>មកធ្វើការក្នុងថ្ងៃ Day Off</span>
                    <span className="font-mono tabular-nums font-bold text-indigo-700">
                      {current.workedOnDayOffDays} ថ្ងៃ
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
