import type {
  AttendanceRecord,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
  LeaveRequest,
  SystemSettings,
} from '../types';
import {
  computeShiftDurationMinutes,
  evaluateRecordInOutStatuses,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveEmployeeScheduleForDate,
} from './shifts';
import { getKhmerWeekdayShort, getWeekdayOfIsoDate } from './dayOff';

export type AnalyticsTimeframe = '7d' | '30d' | 'month';

export interface AnalyticsPeriodWindow {
  timeframe: AnalyticsTimeframe;
  fromDate: string;
  toDate: string;
  evalToDate: string;
  prevFromDate: string;
  prevToDate: string;
  prevEvalToDate: string;
  label: string;
  prevLabel: string;
}

export interface AnalyticsDailyPoint {
  date: string;
  shortLabel: string;
  onTime: number;
  late: number;
  absent: number;
  leaveDays: number;
  dayOffDays: number;
  workHours: number;
  otHours: number;
}

export interface AnalyticsPeriodMetrics {
  totalCheckIns: number;
  onTimeCount: number;
  lateCount: number;
  absentDays: number;
  onTimeRatePct: number;
  attendanceRatePct: number;
  totalWorkHours: number;
  totalOtHours: number;
  leaveDays: number;
  dayOffDays: number;
  workedOnDayOffDays: number;
}

export interface AnalyticsDepartmentRow {
  department: string;
  headcount: number;
  totalCheckIns: number;
  onTimeCount: number;
  lateCount: number;
  onTimeRatePct: number;
  workHours: number;
  otHours: number;
  leaveDays: number;
  dayOffDays: number;
}

export interface AnalyticsLeaveBreakdownItem {
  key: string;
  label: string;
  days: number;
  requests: number;
  color: string;
}

export interface AnalyticsComparisonBar {
  metric: string;
  current: number;
  previous: number;
  unit: string;
}

export interface AttendanceAnalyticsResult {
  period: AnalyticsPeriodWindow;
  current: AnalyticsPeriodMetrics;
  previous: AnalyticsPeriodMetrics;
  deltas: {
    onTimeRatePp: number;
    checkInsPct: number;
    latePct: number;
    workHoursPct: number;
    otHoursPct: number;
    leaveAndDayOffPct: number;
  };
  dailySeries: AnalyticsDailyPoint[];
  comparisonBars: AnalyticsComparisonBar[];
  departmentRows: AnalyticsDepartmentRow[];
  leaveAndDayOffBreakdown: AnalyticsLeaveBreakdownItem[];
  pendingLeavesCount: number;
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return d.toISOString().slice(0, 10);
}

export function getMonthLastDayIso(monthYear: string): string {
  const [yStr, mStr] = monthYear.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return `${monthYear}-28`;
  const last = new Date(Date.UTC(y, m, 0));
  return last.toISOString().slice(0, 10);
}

export function getPreviousMonthYear(monthYear: string): string {
  const [yStr, mStr] = monthYear.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthYear;
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

export function resolveAnalyticsPeriod(
  timeframe: AnalyticsTimeframe,
  selectedMonth: string,
  todayStr: string
): AnalyticsPeriodWindow {
  if (timeframe === '7d') {
    const fromDate = addDaysIso(todayStr, -6);
    const toDate = todayStr;
    const prevFromDate = addDaysIso(todayStr, -13);
    const prevToDate = addDaysIso(todayStr, -7);
    return {
      timeframe,
      fromDate,
      toDate,
      evalToDate: toDate,
      prevFromDate,
      prevToDate,
      prevEvalToDate: prevToDate,
      label: '៧ ថ្ងៃចុងក្រោយ',
      prevLabel: '៧ ថ្ងៃមុន',
    };
  }

  if (timeframe === '30d') {
    const fromDate = addDaysIso(todayStr, -29);
    const toDate = todayStr;
    const prevFromDate = addDaysIso(todayStr, -59);
    const prevToDate = addDaysIso(todayStr, -30);
    return {
      timeframe,
      fromDate,
      toDate,
      evalToDate: toDate,
      prevFromDate,
      prevToDate,
      prevEvalToDate: prevToDate,
      label: '៣០ ថ្ងៃចុងក្រោយ',
      prevLabel: '៣០ ថ្ងៃមុន',
    };
  }

  const safeMonth = /^\d{4}-\d{2}$/.test(selectedMonth)
    ? selectedMonth
    : todayStr.slice(0, 7);
  const prevMonth = getPreviousMonthYear(safeMonth);
  const fromDate = `${safeMonth}-01`;
  const toDate = getMonthLastDayIso(safeMonth);
  const prevFromDate = `${prevMonth}-01`;
  const prevToDate = getMonthLastDayIso(prevMonth);
  const evalToDate = toDate > todayStr ? todayStr : toDate;
  const prevEvalToDate = prevToDate > todayStr ? todayStr : prevToDate;

  return {
    timeframe: 'month',
    fromDate,
    toDate,
    evalToDate: evalToDate < fromDate ? fromDate : evalToDate,
    prevFromDate,
    prevToDate,
    prevEvalToDate: prevEvalToDate < prevFromDate ? prevFromDate : prevEvalToDate,
    label: `ខែ ${safeMonth}`,
    prevLabel: `ខែ ${prevMonth}`,
  };
}

export function enumerateDateRangeIso(
  fromDate: string,
  toDate: string,
  maxDays = 62
): string[] {
  if (!fromDate || !toDate || fromDate > toDate) return [];
  const out: string[] = [];
  let cursor = fromDate;
  let guard = 0;
  while (cursor <= toDate && guard < maxDays) {
    out.push(cursor);
    cursor = addDaysIso(cursor, 1);
    guard += 1;
  }
  return out;
}

export function computeRecordOtHours(params: {
  record: AttendanceRecord;
  employee?: Employee;
  shiftConfig: ReturnType<typeof parseCompanyShiftConfig>;
  weeklySchedulesMap: Record<string, EmployeeWeeklySchedule>;
  dayOffConfig?: DayOffScheduleConfig;
}): number {
  const { record, employee, shiftConfig, weeklySchedulesMap, dayOffConfig } = params;
  const workHours = Math.max(0, Number(record.work_hours) || 0);
  if (workHours <= 0) return 0;

  const sched = resolveEmployeeScheduleForDate({
    empId: record.emp_id,
    dateStr: record.date,
    empMode: employee?.shift_assignment || 'shift1',
    shiftConfig,
    weeklySchedulesMap,
    dayOffConfig,
  });

  if (sched.isDayOff) {
    return Number(workHours.toFixed(2));
  }

  let scheduledHours = 8;
  if (sched.isFlexibleShift && sched.flexibleConfig) {
    scheduledHours = Math.max(1, Number(sched.flexibleConfig.requiredHoursPerDay) || 8);
  } else if (sched.shifts.length > 0) {
    const slot =
      (record.shift_id ? sched.shifts.find((s) => s.id === record.shift_id) : undefined) ||
      sched.shifts[0];
    const mins = slot ? computeShiftDurationMinutes(slot.startTime, slot.endTime) : 480;
    scheduledHours = mins > 0 ? mins / 60 : 8;
  }

  return Number(Math.max(0, workHours - scheduledHours).toFixed(2));
}

function calcPctDelta(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

const LEAVE_TYPE_LABELS: Record<string, { label: string; color: string }> = {
  Annual: { label: 'ឈប់ប្រចាំឆ្នាំ', color: '#0284c7' },
  Sick: { label: 'ឈប់ឈឺ', color: '#f59e0b' },
  Unpaid: { label: 'អត់ប្រាក់ខែ', color: '#e11d48' },
  Maternity: { label: 'មាតុភាព', color: '#8b5cf6' },
  Other: { label: 'ផ្សេងៗ', color: '#64748b' },
};

function computeWindowSummary(params: {
  fromDate: string;
  toDate: string;
  evalToDate: string;
  todayStr: string;
  timeframe: AnalyticsTimeframe;
  scopedEmployees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  shiftConfig: ReturnType<typeof parseCompanyShiftConfig>;
  weeklySchedulesMap: Record<string, EmployeeWeeklySchedule>;
  dayOffConfig?: DayOffScheduleConfig;
}) {
  const {
    fromDate,
    toDate,
    evalToDate,
    todayStr,
    timeframe,
    scopedEmployees,
    attendance,
    leaves,
    shiftConfig,
    weeklySchedulesMap,
    dayOffConfig,
  } = params;

  const empMap = new Map(scopedEmployees.map((e) => [e.emp_id, e]));
  const scopedEmpIds = new Set(scopedEmployees.map((e) => e.emp_id));

  const windowRecords = attendance.filter(
    (r) =>
      r.log_id !== 'DAY-OFF' &&
      scopedEmpIds.has(r.emp_id) &&
      r.date >= fromDate &&
      r.date <= toDate
  );

  // Build quick lookup of attendance by date -> emp_id -> records[]
  const recordsByDate = new Map<string, AttendanceRecord[]>();
  const checkedInByDateEmp = new Set<string>();
  for (const rec of windowRecords) {
    checkedInByDateEmp.add(`${rec.date}_${rec.emp_id}`);
    const arr = recordsByDate.get(rec.date);
    if (arr) arr.push(rec);
    else recordsByDate.set(rec.date, [rec]);
  }

  // Approved leaves overlapping window
  const approvedLeaves = leaves.filter(
    (l) =>
      l.status === 'Approved' &&
      scopedEmpIds.has(l.emp_id) &&
      l.end_date >= fromDate &&
      l.start_date <= toDate
  );

  const leaveByTypeMap = new Map<string, { days: number; requests: Set<string> }>();
  for (const key of Object.keys(LEAVE_TYPE_LABELS)) {
    leaveByTypeMap.set(key, { days: 0, requests: new Set() });
  }

  const dates = enumerateDateRangeIso(fromDate, toDate);
  const dailySeries: AnalyticsDailyPoint[] = [];

  let totalCheckIns = 0;
  let totalOnTime = 0;
  let totalLate = 0;
  let totalAbsent = 0;
  let totalWorkHours = 0;
  let totalOtHours = 0;
  let totalLeaveDays = 0;
  let totalDayOffDays = 0;
  let workedOnDayOffDays = 0;
  let scheduledWorkDaysOpportunity = 0;

  const deptAcc = new Map<
    string,
    {
      headcount: number;
      totalCheckIns: number;
      onTimeCount: number;
      lateCount: number;
      workHours: number;
      otHours: number;
      leaveDays: number;
      dayOffDays: number;
    }
  >();

  for (const emp of scopedEmployees) {
    const dept = emp.department || 'មិនកំណត់ផ្នែក';
    const existing = deptAcc.get(dept);
    if (existing) existing.headcount += 1;
    else {
      deptAcc.set(dept, {
        headcount: 1,
        totalCheckIns: 0,
        onTimeCount: 0,
        lateCount: 0,
        workHours: 0,
        otHours: 0,
        leaveDays: 0,
        dayOffDays: 0,
      });
    }
  }

  for (const dateStr of dates) {
    const dayRecords = recordsByDate.get(dateStr) || [];
    let dayOnTime = 0;
    let dayLate = 0;
    let dayWorkHours = 0;
    let dayOtHours = 0;

    for (const rec of dayRecords) {
      const emp = empMap.get(rec.emp_id);
      const dept = emp?.department || 'មិនកំណត់ផ្នែក';
      const timing = evaluateRecordInOutStatuses({
        record: rec,
        employee: emp,
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });
      const isLate = timing.checkInStatus.kind === 'late' || rec.status === 'Late';
      const isOnTime = !isLate;
      const wh = Math.max(0, Number(rec.work_hours) || 0);
      const ot = computeRecordOtHours({
        record: rec,
        employee: emp,
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });

      totalCheckIns += 1;
      if (isOnTime) {
        dayOnTime += 1;
        totalOnTime += 1;
      } else {
        dayLate += 1;
        totalLate += 1;
      }
      dayWorkHours += wh;
      dayOtHours += ot;
      totalWorkHours += wh;
      totalOtHours += ot;

      const dRow = deptAcc.get(dept);
      if (dRow) {
        dRow.totalCheckIns += 1;
        if (isOnTime) dRow.onTimeCount += 1;
        else dRow.lateCount += 1;
        dRow.workHours += wh;
        dRow.otHours += ot;
      }
    }

    let dayAbsent = 0;
    let dayLeave = 0;
    let dayOff = 0;
    const isEvaluatedDate = dateStr <= evalToDate && dateStr <= todayStr;

    for (const emp of scopedEmployees) {
      const dept = emp.department || 'មិនកំណត់ផ្នែក';
      const dRow = deptAcc.get(dept);
      const matchedLeave = approvedLeaves.find(
        (l) => l.emp_id === emp.emp_id && l.start_date <= dateStr && l.end_date >= dateStr
      );
      const hasCheckIn = checkedInByDateEmp.has(`${dateStr}_${emp.emp_id}`);
      const sched = resolveEmployeeScheduleForDate({
        empId: emp.emp_id,
        dateStr,
        empMode: emp.shift_assignment || 'shift1',
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      });

      if (matchedLeave) {
        dayLeave += 1;
        totalLeaveDays += 1;
        if (dRow) dRow.leaveDays += 1;
        const typeKey = LEAVE_TYPE_LABELS[matchedLeave.leave_type]
          ? matchedLeave.leave_type
          : 'Other';
        const typeBucket = leaveByTypeMap.get(typeKey);
        if (typeBucket) {
          typeBucket.days += 1;
          typeBucket.requests.add(matchedLeave.id);
        }
      } else if (sched.isDayOff) {
        dayOff += 1;
        totalDayOffDays += 1;
        if (dRow) dRow.dayOffDays += 1;
        if (hasCheckIn) {
          workedOnDayOffDays += 1;
        }
      } else if (isEvaluatedDate) {
        scheduledWorkDaysOpportunity += 1;
        if (!hasCheckIn) {
          dayAbsent += 1;
          totalAbsent += 1;
        }
      }
    }

    const mmdd = `${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
    const shortLabel =
      timeframe === '7d'
        ? `${getKhmerWeekdayShort(getWeekdayOfIsoDate(dateStr))} ${dateStr.slice(8, 10)}`
        : mmdd;

    dailySeries.push({
      date: dateStr,
      shortLabel,
      onTime: dayOnTime,
      late: dayLate,
      absent: dayAbsent,
      leaveDays: dayLeave,
      dayOffDays: dayOff,
      workHours: Number(dayWorkHours.toFixed(1)),
      otHours: Number(dayOtHours.toFixed(1)),
    });
  }

  const uniquePresentDaysCount = Math.max(0, scheduledWorkDaysOpportunity - totalAbsent);
  const onTimeRatePct =
    totalCheckIns > 0 ? Math.round((totalOnTime / totalCheckIns) * 100) : 0;
  const attendanceRatePct =
    scheduledWorkDaysOpportunity > 0
      ? Math.round((uniquePresentDaysCount / scheduledWorkDaysOpportunity) * 100)
      : totalCheckIns > 0
        ? 100
        : 0;

  const metrics: AnalyticsPeriodMetrics = {
    totalCheckIns,
    onTimeCount: totalOnTime,
    lateCount: totalLate,
    absentDays: totalAbsent,
    onTimeRatePct,
    attendanceRatePct,
    totalWorkHours: Number(totalWorkHours.toFixed(1)),
    totalOtHours: Number(totalOtHours.toFixed(1)),
    leaveDays: totalLeaveDays,
    dayOffDays: totalDayOffDays,
    workedOnDayOffDays,
  };

  const departmentRows: AnalyticsDepartmentRow[] = Array.from(deptAcc.entries())
    .map(([department, d]) => ({
      department,
      headcount: d.headcount,
      totalCheckIns: d.totalCheckIns,
      onTimeCount: d.onTimeCount,
      lateCount: d.lateCount,
      onTimeRatePct:
        d.totalCheckIns > 0 ? Math.round((d.onTimeCount / d.totalCheckIns) * 100) : 0,
      workHours: Number(d.workHours.toFixed(1)),
      otHours: Number(d.otHours.toFixed(1)),
      leaveDays: d.leaveDays,
      dayOffDays: d.dayOffDays,
    }))
    .sort((a, b) => b.totalCheckIns - a.totalCheckIns || b.onTimeRatePct - a.onTimeRatePct);

  const leaveAndDayOffBreakdown: AnalyticsLeaveBreakdownItem[] = [];
  for (const [key, meta] of Object.entries(LEAVE_TYPE_LABELS)) {
    const bucket = leaveByTypeMap.get(key);
    if (bucket && bucket.days > 0) {
      leaveAndDayOffBreakdown.push({
        key,
        label: meta.label,
        days: bucket.days,
        requests: bucket.requests.size,
        color: meta.color,
      });
    }
  }
  if (totalDayOffDays > 0) {
    leaveAndDayOffBreakdown.push({
      key: 'DayOff',
      label: 'ថ្ងៃឈប់ Day Off',
      days: totalDayOffDays,
      requests: 0,
      color: '#0d9488',
    });
  }

  return {
    metrics,
    dailySeries,
    departmentRows,
    leaveAndDayOffBreakdown,
  };
}

export function buildAttendanceAnalytics(params: {
  timeframe: AnalyticsTimeframe;
  selectedMonth: string;
  todayStr: string;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  settings?: SystemSettings;
  dayOffConfig?: DayOffScheduleConfig;
  departmentFilter?: string;
  onlyEmpId?: string;
}): AttendanceAnalyticsResult {
  const {
    timeframe,
    selectedMonth,
    todayStr,
    employees,
    attendance,
    leaves,
    settings,
    dayOffConfig,
    departmentFilter = 'ALL',
    onlyEmpId,
  } = params;

  const shiftConfig = parseCompanyShiftConfig(settings);
  const weeklySchedulesMap = parseEmployeeWeeklySchedulesMap(settings);
  const period = resolveAnalyticsPeriod(timeframe, selectedMonth, todayStr);

  const scopedEmployees = employees.filter((e) => {
    if (onlyEmpId) return e.emp_id === onlyEmpId;
    if (e.status !== 'Active') return false;
    if (departmentFilter && departmentFilter !== 'ALL') {
      return (e.department || 'មិនកំណត់ផ្នែក') === departmentFilter;
    }
    return true;
  });

  const scopedEmpIds = new Set(scopedEmployees.map((e) => e.emp_id));
  const pendingLeavesCount = leaves.filter(
    (l) => l.status === 'Pending' && scopedEmpIds.has(l.emp_id)
  ).length;

  const curr = computeWindowSummary({
    fromDate: period.fromDate,
    toDate: period.toDate,
    evalToDate: period.evalToDate,
    todayStr,
    timeframe,
    scopedEmployees,
    attendance,
    leaves,
    shiftConfig,
    weeklySchedulesMap,
    dayOffConfig,
  });

  const prev = computeWindowSummary({
    fromDate: period.prevFromDate,
    toDate: period.prevToDate,
    evalToDate: period.prevEvalToDate,
    todayStr,
    timeframe,
    scopedEmployees,
    attendance,
    leaves,
    shiftConfig,
    weeklySchedulesMap,
    dayOffConfig,
  });

  const currLeaveAndOff = curr.metrics.leaveDays + curr.metrics.dayOffDays;
  const prevLeaveAndOff = prev.metrics.leaveDays + prev.metrics.dayOffDays;

  const comparisonBars: AnalyticsComparisonBar[] = [
    {
      metric: 'ទាន់ពេល',
      current: curr.metrics.onTimeCount,
      previous: prev.metrics.onTimeCount,
      unit: 'ដង',
    },
    {
      metric: 'យឺត',
      current: curr.metrics.lateCount,
      previous: prev.metrics.lateCount,
      unit: 'ដង',
    },
    {
      metric: 'ម៉ោងការងារ',
      current: Math.round(curr.metrics.totalWorkHours),
      previous: Math.round(prev.metrics.totalWorkHours),
      unit: 'h',
    },
    {
      metric: 'ម៉ោង OT',
      current: Number(curr.metrics.totalOtHours.toFixed(1)),
      previous: Number(prev.metrics.totalOtHours.toFixed(1)),
      unit: 'h',
    },
    {
      metric: 'ច្បាប់ & Off',
      current: currLeaveAndOff,
      previous: prevLeaveAndOff,
      unit: 'ថ្ងៃ',
    },
  ];

  return {
    period,
    current: curr.metrics,
    previous: prev.metrics,
    deltas: {
      onTimeRatePp: curr.metrics.onTimeRatePct - prev.metrics.onTimeRatePct,
      checkInsPct: calcPctDelta(curr.metrics.totalCheckIns, prev.metrics.totalCheckIns),
      latePct: calcPctDelta(curr.metrics.lateCount, prev.metrics.lateCount),
      workHoursPct: calcPctDelta(curr.metrics.totalWorkHours, prev.metrics.totalWorkHours),
      otHoursPct: calcPctDelta(curr.metrics.totalOtHours, prev.metrics.totalOtHours),
      leaveAndDayOffPct: calcPctDelta(currLeaveAndOff, prevLeaveAndOff),
    },
    dailySeries: curr.dailySeries,
    comparisonBars,
    departmentRows: curr.departmentRows,
    leaveAndDayOffBreakdown: curr.leaveAndDayOffBreakdown,
    pendingLeavesCount,
  };
}
