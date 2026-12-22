import React from 'react';
import { AlertCircle, Award, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RingDataItem, TopAttendanceEntry, WeeklyTrendEntry } from './dashboard.logic';

interface CustomBarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TopAttendanceEntry }>;
}

const TopAttendanceTooltip: React.FC<CustomBarTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-md px-3.5 py-2.5 text-xs text-slate-700 min-w-[190px]">
      <div className="font-bold text-slate-900">{entry.empName}</div>
      <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
        <span className="font-mono text-indigo-600 font-semibold">{entry.empId}</span>
        <span aria-hidden="true">·</span>
        <span className="truncate max-w-[140px]">{entry.department}</span>
      </div>
      <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">មកទាន់ពេល</span>
          <span className="font-bold text-emerald-600">{entry.onTimeDays} ថ្ងៃ</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">មកយឺត</span>
          <span className="font-bold text-amber-600">{entry.lateDays} ថ្ងៃ</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">អត្រាទាន់ពេល</span>
          <span className="font-bold text-slate-900">{entry.onTimeRate}%</span>
        </div>
      </div>
    </div>
  );
};

interface CustomWeeklyTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: WeeklyTrendEntry }>;
}

const WeeklyTrendTooltip: React.FC<CustomWeeklyTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0]?.payload;
  if (!entry) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-md px-3.5 py-2.5 text-xs text-slate-700 min-w-[190px]">
      <div className="font-bold text-slate-900 font-mono tabular-nums">{entry.dateStr}</div>
      <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">បាន Check-In</span>
          <span className="font-bold text-emerald-600">
            {entry.checkedIn} នាក់ ({entry.ratePct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 font-sans">បុគ្គលិកសរុប</span>
          <span className="font-bold text-slate-800">{entry.totalHeadcount} នាក់</span>
        </div>
        {entry.dayOffCount > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 font-sans">Day Off</span>
            <span className="font-bold text-sky-600">{entry.dayOffCount} នាក់</span>
          </div>
        )}
      </div>
    </div>
  );
};

interface CustomRingTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number }>;
}

const AttendanceRingTooltip: React.FC<CustomRingTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  if (!item) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-md px-3 py-2 text-xs">
      <span className="font-semibold text-slate-700">{item.name}: </span>
      <span className="font-mono tabular-nums font-bold text-slate-900">{item.value} នាក់</span>
    </div>
  );
};

interface DashboardChartsSectionProps {
  totalHeadcount: number;
  presentCount: number;
  dayOffNotScannedCount: number;
  activeLeaves: number;
  notYetCheckedIn: number;
  attendanceRate: number;
  ringData: RingDataItem[];
  timeframeLabel: string;
  topAttendance: TopAttendanceEntry[];
  weeklyTrendData: WeeklyTrendEntry[];
  weeklyAvgCheckedInRate: number;
}

export const DashboardChartsSection: React.FC<DashboardChartsSectionProps> = ({
  totalHeadcount,
  presentCount,
  dayOffNotScannedCount,
  activeLeaves,
  notYetCheckedIn,
  attendanceRate,
  ringData,
  timeframeLabel,
  topAttendance,
  weeklyTrendData,
  weeklyAvgCheckedInRate,
}) => {
  const topLeader = topAttendance[0];

  return (
    <>
      {/* Row 2: Visual Analytics Split — Attendance Ring & Top 5 Attendance Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 5-col: Today's Attendance Donut Ring */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                វឌ្ឍនភាពវត្តមានថ្ងៃនេះ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                សមាមាត្រអ្នក Check-In ធៀបនឹងបុគ្គលិកសកម្ម
              </p>
            </div>
            <span className="font-mono tabular-nums text-sm font-bold text-emerald-600 shrink-0">
              {attendanceRate}%
            </span>
          </div>

          <div className="relative py-5 flex items-center justify-center flex-1">
            <div className="w-52 h-52 relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip content={<AttendanceRingTooltip />} />
                  <Pie
                    data={ringData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={68}
                    outerRadius={88}
                    startAngle={90}
                    endAngle={-270}
                    stroke="none"
                    paddingAngle={totalHeadcount > 1 ? 3 : 0}
                  >
                    {ringData.map((entry, index) => (
                      <Cell key={`ring-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <div className="flex items-baseline gap-0.5 font-mono tabular-nums">
                  <span className="text-3xl font-extrabold text-slate-900">{presentCount}</span>
                  <span className="text-sm text-slate-400 font-medium">/{totalHeadcount}</span>
                </div>
                <span className="text-xs font-medium text-slate-500 mt-0.5">វត្តមានជាក់ស្តែង</span>
              </div>
            </div>
          </div>

          {/* Hairline-divided 4-column breakdown (no nested card boxes) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-100 pt-4 border-t border-slate-100 text-center">
            <div className="px-1.5 py-2 sm:py-0">
              <div className="flex items-center justify-center gap-1 text-xs text-slate-600 font-medium">
                <span className="w-2 h-2 rounded-xs bg-emerald-500 shrink-0" />
                <span>បានចូល</span>
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {presentCount}
              </div>
            </div>

            <div className="px-1.5 py-2 sm:py-0">
              <div className="flex items-center justify-center gap-1 text-xs text-slate-600 font-medium">
                <span className="w-2 h-2 rounded-xs bg-sky-600 shrink-0" />
                <span>Day Off</span>
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-sky-700 mt-1">
                {dayOffNotScannedCount}
              </div>
            </div>

            <div className="px-1.5 py-2 sm:py-0">
              <div className="flex items-center justify-center gap-1 text-xs text-slate-600 font-medium">
                <span className="w-2 h-2 rounded-xs bg-amber-500 shrink-0" />
                <span>សុំច្បាប់</span>
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {activeLeaves}
              </div>
            </div>

            <div className="px-1.5 py-2 sm:py-0">
              <div className="flex items-center justify-center gap-1 text-xs text-slate-600 font-medium">
                <span className="w-2 h-2 rounded-xs bg-slate-300 shrink-0" />
                <span>មិនទាន់ចុះ</span>
              </div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {notYetCheckedIn}
              </div>
            </div>
          </div>
        </div>

        {/* Right 7-col: Top 5 Attendance Leaderboard Chart */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>ចំណាត់ថ្នាក់ Top Attendance (Top 5)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                បុគ្គលិកមកទាន់ពេល និងមានវត្តមានច្រើនជាងគេ ({timeframeLabel})
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-500 shrink-0">
              {topAttendance.length} នាក់
            </span>
          </div>

          {/* Horizontal Bar Chart Area */}
          <div className="py-4 flex-1 flex flex-col justify-center">
            {topAttendance.length > 0 ? (
              <div className="w-full h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topAttendance}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 4, bottom: 6 }}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid horizontal={false} stroke="#f1f5f9" />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fill: '#64748b', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={122}
                      tick={{ fill: '#1e293b', fontSize: 12, fontWeight: 500 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#f8fafc' }}
                      content={<TopAttendanceTooltip />}
                    />
                    <Bar
                      dataKey="onTimeDays"
                      name="មកទាន់ពេល"
                      stackId="att"
                      fill="#10b981"
                      barSize={20}
                      radius={[0, 5, 5, 0]}
                    />
                    <Bar
                      dataKey="lateDays"
                      name="មកយឺត"
                      stackId="att"
                      fill="#f59e0b"
                      barSize={20}
                      radius={[0, 5, 5, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-60 flex flex-col items-center justify-center text-center px-4">
                <AlertCircle className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-600">
                  មិនទាន់មានទិន្នន័យវត្តមានសម្រាប់ {timeframeLabel} នៅឡើយទេ
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  ទិន្នន័យ Top 5 នឹងបង្ហាញដោយស្វ័យប្រវត្តិនៅពេលបុគ្គលិកស្កេនចុះវត្តមាន
                </p>
              </div>
            )}
          </div>

          {/* Hairline Footer: Series Legend + #1 Leader Summary */}
          <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4 text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 shrink-0" />
                <span>មកទាន់ពេល (ថ្ងៃ)</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 shrink-0" />
                <span>មកយឺត (ថ្ងៃ)</span>
              </span>
            </div>

            {topLeader && (
              <div className="text-slate-600 flex items-center gap-1.5">
                <span className="text-slate-400">នាំមុខគេ:</span>
                <span className="font-bold text-slate-900">{topLeader.empName}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-600">
                  {topLeader.onTimeDays} ថ្ងៃទាន់ពេល
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2.25: Weekly Trend Bar Chart — Checked-In Employees vs Total Headcount */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>និន្នាការវត្តមានប្រចាំសប្តាហ៍ (Check-In ធៀបនឹងបុគ្គលិកសរុប)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ប្រៀបធៀបចំនួនបុគ្គលិកបាន Check-In ប្រចាំថ្ងៃជាមួយចំនួនបុគ្គលិកសកម្មសរុបក្នុងរយៈពេល ៧ ថ្ងៃចុងក្រោយ
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
            <span>មធ្យម ៧ថ្ងៃ៖ </span>
            <span className="font-bold text-emerald-600">{weeklyAvgCheckedInRate}%</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              សរុប {totalHeadcount} នាក់
            </span>
          </div>
        </div>

        <div className="pt-5">
          {totalHeadcount > 0 ? (
            <div className="w-full h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={weeklyTrendData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  barGap={6}
                >
                  <CartesianGrid vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="dayLabel"
                    tick={{ fill: '#475569', fontSize: 11, fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    content={<WeeklyTrendTooltip />}
                  />
                  <Bar
                    dataKey="checkedIn"
                    name="បាន Check-In"
                    fill="#10b981"
                    maxBarSize={28}
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="totalHeadcount"
                    name="បុគ្គលិកសរុប"
                    fill="#cbd5e1"
                    maxBarSize={28}
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex flex-col items-center justify-center text-center px-4">
              <AlertCircle className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-sm font-medium text-slate-600">
                មិនទាន់មានបុគ្គលិកសកម្មសម្រាប់បង្ហាញនិន្នាការប្រចាំសប្តាហ៍ទេ
              </p>
            </div>
          )}
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-5 text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 shrink-0" />
              <span>បាន Check-In (នាក់)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 shrink-0" />
              <span>បុគ្គលិកសកម្មសរុប (នាក់)</span>
            </span>
          </div>
          <span className="text-slate-400 font-mono tabular-nums">
            {weeklyTrendData[0]?.dateStr} → {weeklyTrendData[weeklyTrendData.length - 1]?.dateStr}
          </span>
        </div>
      </div>
    </>
  );
};
