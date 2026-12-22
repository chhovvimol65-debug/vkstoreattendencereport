import {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  DayOffSwapRequest,
  DayOffPreferenceSubmission,
  Employee,
  EmployeeWeeklySchedule,
  LeaveRequest,
} from '../../../types';
import { getEmployeeMonthDayOffSummary, getKhmerWeekdayShort, getWeekdayOfIsoDate } from '../../../services/dayOff';
import {
  resolveEmployeeScheduleForDate,
} from '../../../services/shifts';

export type TimeframeOption = 'month' | '7d' | 'all';

export interface TopAttendanceEntry {
  empId: string;
  empName: string;
  shortName: string;
  department: string;
  onTimeDays: number;
  lateDays: number;
  totalDays: number;
  onTimeRate: number;
}

export interface WeeklyTrendEntry {
  dateStr: string;
  dayLabel: string;
  checkedIn: number;
  totalHeadcount: number;
  dayOffCount: number;
  ratePct: number;
}

export interface RingDataItem {
  name: string;
  value: number;
  color: string;
}

export function getOffsetDateString(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calcPercentChange(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export function computeDashboardMetrics(params: {
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  dayOffConfig?: DayOffScheduleConfig;
  dayOffSwaps: DayOffSwapRequest[];
  dayOffSubmissions: DayOffPreferenceSubmission[];
  shiftConfig: CompanyShiftConfig;
  weeklySchedulesMap: Record<string, EmployeeWeeklySchedule>;
  todayStr: string;
  myEmpId: string;
  myShiftAssignment?: Employee['shift_assignment'];
}) {
  const {
    employees,
    attendance,
    leaves,
    dayOffConfig,
    dayOffSwaps,
    dayOffSubmissions,
    shiftConfig,
    weeklySchedulesMap,
    todayStr,
    myEmpId,
    myShiftAssignment,
  } = params;

  const yesterdayStr = getOffsetDateString(-1);
  const last7Start = getOffsetDateString(-6);
  const prev7Start = getOffsetDateString(-13);
  const prev7End = getOffsetDateString(-7);

  const activeEmployees = employees.filter((e) => e.status === 'Active');
  const totalHeadcount = activeEmployees.length;
  const todayRecords = attendance.filter((a) => a.date === todayStr);
  const yesterdayRecords = attendance.filter((a) => a.date === yesterdayStr);
  const todayScannedEmpIds = new Set(todayRecords.map((a) => a.emp_id));
  const yesterdayScannedEmpIds = new Set(yesterdayRecords.map((a) => a.emp_id));
  const presentCount = todayScannedEmpIds.size;
  const yesterdayPresentCount = yesterdayScannedEmpIds.size;

  const activeLeaves = leaves.filter(
    (l) => l.status === 'Approved' && l.start_date <= todayStr && l.end_date >= todayStr
  ).length;
  const yesterdayLeaves = leaves.filter(
    (l) => l.status === 'Approved' && l.start_date <= yesterdayStr && l.end_date >= yesterdayStr
  ).length;
  const pendingLeavesCount = leaves.filter((l) => l.status === 'Pending').length;

  const last7Records = attendance.filter((a) => a.date >= last7Start && a.date <= todayStr);
  const prev7Records = attendance.filter((a) => a.date >= prev7Start && a.date <= prev7End);

  const last7OnTimeCount = last7Records.filter((a) => a.status !== 'Late').length;
  const prev7OnTimeCount = prev7Records.filter((a) => a.status !== 'Late').length;
  const last7OnTimeRate =
    last7Records.length > 0 ? Math.round((last7OnTimeCount / last7Records.length) * 100) : 0;
  const prev7OnTimeRate =
    prev7Records.length > 0 ? Math.round((prev7OnTimeCount / prev7Records.length) * 100) : 0;

  const todayLeaveEmpIds = new Set(
    leaves
      .filter((l) => l.status === 'Approved' && l.start_date <= todayStr && l.end_date >= todayStr)
      .map((l) => l.emp_id)
  );

  const todayDayOffEmployees = activeEmployees.filter(
    (emp) =>
      resolveEmployeeScheduleForDate({
        empId: emp.emp_id,
        dateStr: todayStr,
        empMode: emp.shift_assignment || 'shift1',
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      }).isDayOff
  );
  const dayOffNotScannedCount = todayDayOffEmployees.filter(
    (emp) => !todayScannedEmpIds.has(emp.emp_id) && !todayLeaveEmpIds.has(emp.emp_id)
  ).length;
  const workedOnDayOffTodayCount = todayDayOffEmployees.filter((emp) =>
    todayScannedEmpIds.has(emp.emp_id)
  ).length;
  const yesterdayDayOffCount = activeEmployees.filter(
    (emp) =>
      resolveEmployeeScheduleForDate({
        empId: emp.emp_id,
        dateStr: yesterdayStr,
        empMode: emp.shift_assignment || 'shift1',
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      }).isDayOff
  ).length;
  const pendingSwapRequestsCount = dayOffSwaps.filter((s) => s.status === 'Pending').length;
  const currentMonthPrefix = todayStr.slice(0, 7);
  const pendingEarlySubmissionsCount = dayOffSubmissions.filter(
    (s) => s.month_year === currentMonthPrefix && s.status === 'Pending'
  ).length;
  const myTodayDayOff = myEmpId
    ? resolveEmployeeScheduleForDate({
        empId: myEmpId,
        dateStr: todayStr,
        empMode: myShiftAssignment || 'shift1',
        shiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      }).isDayOff
    : false;
  const myMonthDayOffSummary =
    myEmpId && dayOffConfig
      ? getEmployeeMonthDayOffSummary(myEmpId, currentMonthPrefix, dayOffConfig)
      : null;

  const attendanceDayTrend = calcPercentChange(presentCount, yesterdayPresentCount);
  const attendanceWeekTrend = calcPercentChange(last7Records.length, prev7Records.length);
  const leaveDayTrend = calcPercentChange(activeLeaves, yesterdayLeaves);
  const dayOffDayTrend = calcPercentChange(todayDayOffEmployees.length, yesterdayDayOffCount);
  const punctualityWeekTrend = calcPercentChange(last7OnTimeRate, prev7OnTimeRate);

  const notYetCheckedIn = Math.max(
    0,
    totalHeadcount - presentCount - activeLeaves - dayOffNotScannedCount
  );
  const expectedTodayCount = Math.max(0, totalHeadcount - dayOffNotScannedCount);
  const attendanceDenominator = expectedTodayCount > 0 ? expectedTodayCount : totalHeadcount;
  const attendanceRate =
    attendanceDenominator > 0
      ? Math.min(100, Math.round((presentCount / attendanceDenominator) * 100))
      : 0;

  const ringData: RingDataItem[] =
    totalHeadcount > 0
      ? [
          { name: 'បាន Check-In', value: presentCount, color: '#10b981' },
          { name: 'Day Off', value: dayOffNotScannedCount, color: '#0284c7' },
          { name: 'សុំច្បាប់', value: activeLeaves, color: '#f59e0b' },
          { name: 'មិនទាន់ចុះ', value: notYetCheckedIn, color: '#e2e8f0' },
        ].filter((item) => item.value > 0)
      : [{ name: 'គ្មានបុគ្គលិក', value: 1, color: '#e2e8f0' }];

  return {
    activeEmployees,
    totalHeadcount,
    todayScannedEmpIds,
    presentCount,
    activeLeaves,
    pendingLeavesCount,
    todayDayOffEmployees,
    dayOffNotScannedCount,
    workedOnDayOffTodayCount,
    pendingSwapRequestsCount,
    pendingEarlySubmissionsCount,
    myTodayDayOff,
    myMonthDayOffSummary,
    attendanceDayTrend,
    attendanceWeekTrend,
    leaveDayTrend,
    dayOffDayTrend,
    punctualityWeekTrend,
    notYetCheckedIn,
    attendanceRate,
    ringData,
  };
}

export function computeTopAttendance(
  scopedAttendance: AttendanceRecord[],
  employees: Employee[]
): TopAttendanceEntry[] {
  const empById = new Map(employees.map((e) => [e.emp_id, e]));
  const statsMap = new Map<
    string,
    {
      empId: string;
      empName: string;
      department: string;
      onTimeDays: number;
      lateDays: number;
    }
  >();

  for (const rec of scopedAttendance) {
    const empInfo = empById.get(rec.emp_id);
    const existing = statsMap.get(rec.emp_id) || {
      empId: rec.emp_id,
      empName: empInfo?.name || rec.emp_name || rec.emp_id,
      department: empInfo?.department || '—',
      onTimeDays: 0,
      lateDays: 0,
    };

    if (rec.status === 'Late') {
      existing.lateDays += 1;
    } else {
      existing.onTimeDays += 1;
    }
    statsMap.set(rec.emp_id, existing);
  }

  return Array.from(statsMap.values())
    .map((item) => {
      const totalDays = item.onTimeDays + item.lateDays;
      const onTimeRate = totalDays > 0 ? Math.round((item.onTimeDays / totalDays) * 100) : 0;
      const shortName =
        item.empName.length > 15 ? `${item.empName.slice(0, 14)}…` : item.empName;
      return {
        ...item,
        shortName,
        totalDays,
        onTimeRate,
      };
    })
    .sort((a, b) => {
      if (b.onTimeDays !== a.onTimeDays) return b.onTimeDays - a.onTimeDays;
      if (b.totalDays !== a.totalDays) return b.totalDays - a.totalDays;
      return a.empId.localeCompare(b.empId);
    })
    .slice(0, 5);
}

export function computeWeeklyTrendData(params: {
  attendance: AttendanceRecord[];
  activeEmployees: Employee[];
  totalHeadcount: number;
  dayOffConfig?: DayOffScheduleConfig;
  shiftConfig: CompanyShiftConfig;
  weeklySchedulesMap: Record<string, EmployeeWeeklySchedule>;
}): WeeklyTrendEntry[] {
  const {
    attendance,
    activeEmployees,
    totalHeadcount,
    dayOffConfig,
    shiftConfig,
    weeklySchedulesMap,
  } = params;

  const byDateEmps = new Map<string, Set<string>>();
  for (const rec of attendance) {
    if (!rec.date) continue;
    let set = byDateEmps.get(rec.date);
    if (!set) {
      set = new Set<string>();
      byDateEmps.set(rec.date, set);
    }
    set.add(rec.emp_id);
  }

  const days: WeeklyTrendEntry[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const dateStr = getOffsetDateString(offset);
    const wdShort = getKhmerWeekdayShort(getWeekdayOfIsoDate(dateStr));
    const shortDate = `${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
    const dayLabel = offset === 0 ? `${wdShort} ${shortDate} (ថ្ងៃនេះ)` : `${wdShort} ${shortDate}`;
    const checkedIn = byDateEmps.get(dateStr)?.size ?? 0;
    const dayOffCount = activeEmployees.filter(
      (emp) =>
        resolveEmployeeScheduleForDate({
          empId: emp.emp_id,
          dateStr,
          empMode: emp.shift_assignment || 'shift1',
          shiftConfig,
          weeklySchedulesMap,
          dayOffConfig,
        }).isDayOff
    ).length;
    const ratePct =
      totalHeadcount > 0 ? Math.min(100, Math.round((checkedIn / totalHeadcount) * 100)) : 0;

    days.push({
      dateStr,
      dayLabel,
      checkedIn,
      totalHeadcount,
      dayOffCount,
      ratePct,
    });
  }
  return days;
}
