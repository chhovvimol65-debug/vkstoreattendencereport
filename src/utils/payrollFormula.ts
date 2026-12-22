import {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  FlexibleShiftConfig,
  LeaveRequest,
  PayrollArchive,
  PayrollItem,
} from '../types';
import {
  computeFlexibleDailyCreditWeight,
  evaluateFlexibleAttendanceValidity,
  formatClockString12h,
  getShiftLabel,
  getShortShiftTag,
  resolveEmployeeScheduleForDate,
} from '../services/shifts';

/**
 * Returns the exact number of calendar days in a YYYY-MM month (28, 29, 30, or 31).
 */
export function getDaysInMonth(monthYear: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec((monthYear || '').trim());
  if (match) {
    const year = Number.parseInt(match[1], 10);
    const month = Number.parseInt(match[2], 10);
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      return new Date(Date.UTC(year, month, 0)).getUTCDate();
    }
  }
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0)).getUTCDate();
}

function enumerateDateRange(startIso: string, endIso: string): string[] {
  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((startIso || '').trim());
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((endIso || '').trim());
  if (!startMatch || !endMatch) return [];

  const start = new Date(
    Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3]))
  );
  const end = new Date(
    Date.UTC(Number(endMatch[1]), Number(endMatch[2]) - 1, Number(endMatch[3]))
  );

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor <= end && guard < 366) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

export interface WorkedDaysSummary {
  daysWorked: number;
  scanDays: number;
  paidLeaveDays: number;
  paidDayOffDays: number;
  unpaidDayOffDays: number;
}

function resolveExpectedShiftCountForDate(params: {
  empId: string;
  dateStr: string;
  shiftMode: EmployeeShiftMode;
  shiftConfig?: CompanyShiftConfig;
  weeklySchedule?: EmployeeWeeklySchedule | null;
  dayOffConfig?: DayOffScheduleConfig;
}): {
  expectedShiftsCount: number;
  isDayOff: boolean;
  dayOffSource: string;
  isFlexibleShift: boolean;
  flexibleConfig?: FlexibleShiftConfig;
  graceMinutes: number;
} {
  const sched = resolveEmployeeScheduleForDate({
    empId: params.empId,
    dateStr: params.dateStr,
    empMode: params.shiftMode,
    shiftConfig: params.shiftConfig,
    weeklySchedule: params.weeklySchedule,
    dayOffConfig: params.dayOffConfig,
  });
  const fallbackCount = params.shiftMode === 'both' ? 2 : 1;
  const expectedShiftsCount =
    sched.shifts.length > 0 ? sched.shifts.length : fallbackCount;
  return {
    expectedShiftsCount,
    isDayOff: sched.isDayOff,
    dayOffSource: sched.dayOffSource,
    isFlexibleShift: sched.isFlexibleShift,
    flexibleConfig: sched.flexibleConfig,
    graceMinutes: sched.graceMinutes,
  };
}

/**
 * Computes actual worked days for an employee within [fromDate, toDate]:
 * - Respects flexible per-employee weekly schedules (1..N shifts per day, variable working days)
 *   as well as legacy shiftMode ('shift1' | 'shift2' | 'both'). Missing 1 of 2 shifts credits 0.5 day.
 * - All approved leaves (Annual, Sick, Maternity, Other, Unpaid) credit 0.0 day (0 ៛ daily pay),
 *   matching absent/unscanned days.
 * - Scheduled weekly Day Off / non-working dates are never treated as absent; when dayOffConfig
 *   is provided, up to monthlyQuotaDays count as Paid Day Off when the employee has active scans (scanDays > 0).
 */
export function calculateEmployeeWorkedDays(
  empId: string,
  fromDate: string,
  toDate: string,
  attendance: AttendanceRecord[],
  leaves: LeaveRequest[],
  dayOffConfig?: DayOffScheduleConfig,
  shiftMode: EmployeeShiftMode = 'shift1',
  weeklySchedule?: EmployeeWeeklySchedule | null,
  shiftConfig?: CompanyShiftConfig
): WorkedDaysSummary {
  const recordsByDate = new Map<string, AttendanceRecord[]>();

  for (const att of attendance) {
    if (att.emp_id !== empId) continue;
    if (!att.date || att.date < fromDate || att.date > toDate) continue;
    const list = recordsByDate.get(att.date) || [];
    list.push(att);
    recordsByDate.set(att.date, list);
  }

  const scanByDate = new Map<string, number>();
  recordsByDate.forEach((recs, dateStr) => {
    const schedInfo = resolveExpectedShiftCountForDate({
      empId,
      dateStr,
      shiftMode,
      shiftConfig,
      weeklySchedule,
      dayOffConfig,
    });
    const { weight } = computeFlexibleDailyCreditWeight({
      records: recs,
      expectedShiftsCount: schedInfo.expectedShiftsCount,
      flexibleConfig: schedInfo.flexibleConfig,
      graceMinutes: schedInfo.graceMinutes,
    });
    if (weight > 0) {
      scanByDate.set(dateStr, weight);
    }
  });

  // Track approved leave dates (all leave types earn 0 daily pay and do not count as paid Day Off)
  const approvedLeaveDates = new Set<string>();
  for (const lv of leaves) {
    if (lv.emp_id !== empId || lv.status !== 'Approved') continue;
    const effectiveStart = lv.start_date > fromDate ? lv.start_date : fromDate;
    const effectiveEnd = lv.end_date < toDate ? lv.end_date : toDate;
    if (effectiveStart > effectiveEnd) continue;
    const leaveDates = enumerateDateRange(effectiveStart, effectiveEnd);
    for (const d of leaveDates) {
      approvedLeaveDates.add(d);
    }
  }

  let scanDays = 0;
  scanByDate.forEach((v) => {
    scanDays += v;
  });

  let paidDayOffDays = 0;
  let unpaidDayOffDays = 0;

  if (dayOffConfig || weeklySchedule?.enabled || weeklySchedule?.flexibleShift?.enabled) {
    const periodDates = enumerateDateRange(fromDate, toDate);
    const scheduledOffDates = periodDates.filter(
      (d) =>
        (scanByDate.get(d) ?? 0) === 0 &&
        !approvedLeaveDates.has(d) &&
        resolveExpectedShiftCountForDate({
          empId,
          dateStr: d,
          shiftMode,
          shiftConfig,
          weeklySchedule,
          dayOffConfig,
        }).isDayOff
    );

    if (scheduledOffDates.length > 0) {
      if (dayOffConfig && scanDays > 0) {
        const maxPaid = Math.max(0, dayOffConfig.monthlyQuotaDays);
        paidDayOffDays = Math.min(scheduledOffDates.length, maxPaid);
        unpaidDayOffDays = Math.max(0, scheduledOffDates.length - paidDayOffDays);
      } else {
        unpaidDayOffDays = scheduledOffDates.length;
      }
    }
  }

  const roundQuarter = (n: number) => Math.round(n * 4) / 4;
  const finalScan = roundQuarter(scanDays);
  const finalPaidDayOff = roundQuarter(paidDayOffDays);
  const finalWorked = roundQuarter(finalScan + finalPaidDayOff);

  return {
    daysWorked: finalWorked,
    scanDays: finalScan,
    paidLeaveDays: 0,
    paidDayOffDays: finalPaidDayOff,
    unpaidDayOffDays: roundQuarter(unpaidDayOffDays),
  };
}

export interface PayrollFormulaBreakdown {
  daysInMonth: number;
  dailyRate: number;
  calculatedSalary: number;
  allowances: number;
  nssfDeduction: number;
  netSalary: number;
}

/**
 * Rounds KHR salary amounts UP to the nearest 100 KHR (e.g. 66,667 -> 66,700),
 * with a tiny epsilon guard so exact multiples of 100 are preserved.
 */
export function roundUpSalaryKHR(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 1e-4) return 0;
  return Math.ceil((amount - 1e-4) / 100) * 100 || 0;
}

/**
 * Standard calendar-accurate payroll breakdown:
 * Daily Rate = RoundUp100(Base Salary / Actual Days in Month (28, 29, 30, or 31))
 * Calculated Salary = RoundUp100(Daily Rate Exact * Actual Worked Days)
 * Zero worked days => 0 Allowance and 0 NSSF (Net = 0)
 */
export function calculatePayrollBreakdown(
  baseSalary: number,
  daysWorked: number,
  monthYear: string
): PayrollFormulaBreakdown {
  const safeBase = Math.max(0, Number(baseSalary) || 0);
  const safeDaysWorked = Math.max(0, Number(daysWorked) || 0);
  const daysInMonth = getDaysInMonth(monthYear);
  const dailyRateExact = daysInMonth > 0 ? safeBase / daysInMonth : 0;
  const calculatedSalary = roundUpSalaryKHR(dailyRateExact * safeDaysWorked);
  const allowances = safeDaysWorked > 0 ? 50000 : 0;
  const nssfDeduction = safeDaysWorked > 0 ? Math.round((safeBase * 0.02) / 100) * 100 : 0;
  const netSalary = Math.max(0, calculatedSalary + allowances - nssfDeduction);

  return {
    daysInMonth,
    dailyRate: roundUpSalaryKHR(dailyRateExact),
    calculatedSalary,
    allowances,
    nssfDeduction,
    netSalary,
  };
}

export type DailySalaryCategory =
  | 'scanned_full'
  | 'scanned_half'
  | 'paid_day_off'
  | 'unpaid_day_off'
  | 'paid_leave'
  | 'unpaid_leave'
  | 'absent'
  | 'upcoming';

export interface DailySalaryEntry {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  weekday: number; // 0 (Sun) - 6 (Sat)
  category: DailySalaryCategory;
  weight: number; // 1, 0.5, or 0
  dailyAmount: number; // KHR earned for this day
  cumulativeAmount: number; // KHR running total from day 1 through this day
  checkIn?: string | null;
  checkOut?: string | null;
  workHours?: number | null;
  attendanceStatus?: string | null;
  leaveType?: string | null;
  shiftSummary?: string | null;
  detailLabel: string;
}

export interface EmployeeMonthlyDailySalarySummary {
  monthYear: string;
  daysInMonth: number;
  baseSalary: number;
  dailyRateExact: number;
  dailyRateRounded: number;
  cutoffDate: string;
  scanDays: number;
  paidDayOffDays: number;
  unpaidDayOffDays: number;
  paidLeaveDays: number;
  creditedDays: number;
  absentDays: number;
  earnedSalaryToDate: number;
  estimatedAllowance: number;
  estimatedNssf: number;
  estimatedNetToDate: number;
  entries: DailySalaryEntry[];
}

export function buildEmployeeDailySalaryLedger(params: {
  empId: string;
  baseSalary: number;
  monthYear: string; // YYYY-MM
  todayStr: string; // YYYY-MM-DD
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  dayOffConfig?: DayOffScheduleConfig;
  shiftMode?: EmployeeShiftMode;
  weeklySchedule?: EmployeeWeeklySchedule | null;
  shiftConfig?: CompanyShiftConfig;
}): EmployeeMonthlyDailySalarySummary {
  const {
    empId,
    monthYear,
    todayStr,
    attendance,
    leaves,
    dayOffConfig,
    weeklySchedule,
    shiftConfig,
  } = params;
  const shiftMode: EmployeeShiftMode = params.shiftMode || 'shift1';
  const safeBase = Math.max(0, Number(params.baseSalary) || 0);
  const daysInMonth = getDaysInMonth(monthYear);
  const dailyRateExact = daysInMonth > 0 ? safeBase / daysInMonth : 0;
  const dailyRateRounded = roundUpSalaryKHR(dailyRateExact);

  const monthStart = `${monthYear}-01`;
  const monthEnd = `${monthYear}-${String(daysInMonth).padStart(2, '0')}`;
  const currentMonth = todayStr.slice(0, 7);

  let cutoffDate = monthEnd;
  if (monthYear === currentMonth) {
    cutoffDate = todayStr < monthEnd ? todayStr : monthEnd;
  } else if (monthYear > currentMonth) {
    cutoffDate = ''; // Entire month is upcoming
  }

  // Group attendance records per date inside month (supporting 1..N shifts per day)
  const rawRecordsByDate = new Map<string, AttendanceRecord[]>();
  for (const att of attendance) {
    if (att.emp_id !== empId) continue;
    if (!att.date || att.date < monthStart || att.date > monthEnd) continue;
    const list = rawRecordsByDate.get(att.date) || [];
    list.push(att);
    rawRecordsByDate.set(att.date, list);
  }

  const scanByDate = new Map<
    string,
    {
      weight: number;
      record: AttendanceRecord;
      orderedRecords: AttendanceRecord[];
      expectedShiftsCount: number;
      isFlexibleShift: boolean;
      flexibleConfig?: FlexibleShiftConfig;
      graceMinutes: number;
    }
  >();
  rawRecordsByDate.forEach((recs, dateStr) => {
    const schedInfo = resolveExpectedShiftCountForDate({
      empId,
      dateStr,
      shiftMode,
      shiftConfig,
      weeklySchedule,
      dayOffConfig,
    });
    const resolved = computeFlexibleDailyCreditWeight({
      records: recs,
      expectedShiftsCount: schedInfo.expectedShiftsCount,
      flexibleConfig: schedInfo.flexibleConfig,
      graceMinutes: schedInfo.graceMinutes,
    });
    if (resolved.primaryRecord && resolved.weight > 0) {
      scanByDate.set(dateStr, {
        weight: resolved.weight,
        record: resolved.primaryRecord,
        orderedRecords: resolved.orderedRecords,
        expectedShiftsCount: schedInfo.expectedShiftsCount,
        isFlexibleShift: schedInfo.isFlexibleShift,
        flexibleConfig: schedInfo.flexibleConfig,
        graceMinutes: schedInfo.graceMinutes,
      });
    }
  });

  // Group all approved leaves per date inside month (all leave types earn 0 daily pay)
  const approvedLeaveByDate = new Map<string, LeaveRequest>();
  for (const lv of leaves) {
    if (lv.emp_id !== empId || lv.status !== 'Approved') continue;
    const effectiveStart = lv.start_date > monthStart ? lv.start_date : monthStart;
    const effectiveEnd = lv.end_date < monthEnd ? lv.end_date : monthEnd;
    if (effectiveStart > effectiveEnd) continue;
    const leaveDates = enumerateDateRange(effectiveStart, effectiveEnd);
    for (const d of leaveDates) {
      if (!approvedLeaveByDate.has(d)) {
        approvedLeaveByDate.set(d, lv);
      }
    }
  }

  // First pass up to cutoffDate to determine whether active scan work exists for paid Day Off quota
  const allMonthDates = enumerateDateRange(monthStart, monthEnd);
  let preDayOffWorked = 0;
  for (const d of allMonthDates) {
    if (!cutoffDate || d > cutoffDate) continue;
    const scanWeight = scanByDate.get(d)?.weight ?? 0;
    preDayOffWorked += scanWeight;
  }

  const maxPaidDayOff = Math.max(0, dayOffConfig?.monthlyQuotaDays ?? 4);
  let paidDayOffUsed = 0;
  let runningCreditedDays = 0;

  let scanDays = 0;
  let paidDayOffDays = 0;
  let unpaidDayOffDays = 0;
  let absentDays = 0;

  const entries: DailySalaryEntry[] = allMonthDates.map((dateStr, idx) => {
    const dayNumber = idx + 1;
    const dObj = new Date(`${dateStr}T00:00:00Z`);
    const weekday = dObj.getUTCDay();
    const isUpcoming = !cutoffDate || dateStr > cutoffDate;

    const scanInfo = scanByDate.get(dateStr);
    const approvedLeave = approvedLeaveByDate.get(dateStr);

    let category: DailySalaryCategory = 'absent';
    let weight = 0;
    let detailLabel = 'អវត្តមាន / មិនទាន់ Scan';

    const dateSched = resolveExpectedShiftCountForDate({
      empId,
      dateStr,
      shiftMode,
      shiftConfig,
      weeklySchedule,
      dayOffConfig,
    });

    if (isUpcoming) {
      category = 'upcoming';
      weight = 0;
      detailLabel = dateSched.isDayOff ? 'កាលវិភាគ Day Off (មិនទាន់ដល់ថ្ងៃ)' : 'មិនទាន់ដល់ថ្ងៃ';
    } else if (scanInfo) {
      weight = scanInfo.weight;
      scanDays += weight;
      const anyLate = scanInfo.orderedRecords.some((r) => r.status === 'Late');
      if (scanInfo.isFlexibleShift && scanInfo.flexibleConfig) {
        const flexEval = evaluateFlexibleAttendanceValidity({
          records: scanInfo.orderedRecords,
          flexibleConfig: scanInfo.flexibleConfig,
          graceMinutes: scanInfo.graceMinutes,
          includeOpenSession: false,
        });
        category = weight >= 1 ? 'scanned_full' : 'scanned_half';
        const hasOpenOnly = scanInfo.orderedRecords.every((r) => !r.check_out);
        if (hasOpenOnly) {
          detailLabel = 'ម៉ោងបត់បែន (មិនទាន់ Check-Out · 0.5 ថ្ងៃ)';
        } else if (flexEval.isValidAttendance) {
          detailLabel = `ម៉ោងបត់បែន ${flexEval.workedHours}h / ${flexEval.requiredHoursPerDay}h · 1.0 ថ្ងៃ`;
        } else if (weight >= 1) {
          detailLabel = `ម៉ោងបត់បែន ${flexEval.workedHours}h / ${flexEval.requiredHoursPerDay}h (${!flexEval.metCoreArrival ? 'យឺត Core' : 'ចេញមុន Core'} · 1.0 ថ្ងៃ)`;
        } else {
          detailLabel = `ម៉ោងបត់បែន ${flexEval.workedHours}h / ${flexEval.requiredHoursPerDay}h · ${weight} ថ្ងៃ`;
        }
      } else if (scanInfo.expectedShiftsCount > 1) {
        if (scanInfo.orderedRecords.length >= scanInfo.expectedShiftsCount && weight >= 1) {
          category = 'scanned_full';
          detailLabel = anyLate
            ? `ធ្វើការគ្រប់ ${scanInfo.expectedShiftsCount} វេន (មានវេនយឺត · 1.0 ថ្ងៃ)`
            : `ធ្វើការគ្រប់ ${scanInfo.expectedShiftsCount} វេនពេញ (1.0 ថ្ងៃ)`;
        } else {
          category = 'scanned_half';
          const onlyRec = scanInfo.orderedRecords[0];
          const shiftName =
            scanInfo.orderedRecords.length === 1
              ? onlyRec?.shift_label || getShiftLabel(onlyRec?.shift_id, shiftConfig)
              : `${scanInfo.orderedRecords.length}/${scanInfo.expectedShiftsCount} វេន`;
          detailLabel = `ធ្វើការ ${scanInfo.orderedRecords.length}/${scanInfo.expectedShiftsCount} វេន (${shiftName}${anyLate ? ' · យឺត' : ''} · ${weight} ថ្ងៃ)`;
        }
      } else if (weight === 0.5) {
        category = 'scanned_half';
        detailLabel = 'Scan ធ្វើការកន្លះថ្ងៃ (Half Day)';
      } else {
        category = 'scanned_full';
        detailLabel =
          scanInfo.record.status === 'Late' ? 'Scan ចូលធ្វើការ (យឺត)' : 'Scan ចូលធ្វើការពេញថ្ងៃ';
      }
    } else if (approvedLeave) {
      category = 'unpaid_leave';
      weight = 0;
      detailLabel = `ច្បាប់ (${approvedLeave.leave_type} · គ្មានប្រាក់ប្រចាំថ្ងៃ)`;
    } else if (dateSched.isDayOff) {
      if (dayOffConfig && preDayOffWorked > 0 && paidDayOffUsed < maxPaidDayOff) {
        category = 'paid_day_off';
        weight = 1;
        paidDayOffUsed += 1;
        paidDayOffDays += 1;
        detailLabel = 'ថ្ងៃឈប់សម្រាកមានប្រាក់ (Paid Day Off)';
      } else {
        category = 'unpaid_day_off';
        weight = 0;
        unpaidDayOffDays += 1;
        detailLabel =
          dateSched.dayOffSource === 'weekly_schedule'
            ? 'ថ្ងៃឈប់សម្រាកតាមកាលវិភាគ (Day Off)'
            : preDayOffWorked > 0
              ? 'Day Off លើសកូតាប្រចាំខែ (Unpaid)'
              : 'Day Off (រង់ចាំថ្ងៃ Scan សកម្ម)';
      }
    } else {
      category = 'absent';
      weight = 0;
      absentDays += 1;
      detailLabel = 'គ្មានកំណត់ត្រា Scan';
    }

    const prevCumulative = roundUpSalaryKHR(dailyRateExact * runningCreditedDays);
    runningCreditedDays += weight;
    const isCutoffBoundary = Boolean(cutoffDate && dateStr === cutoffDate);
    const effectiveCredited = isCutoffBoundary
      ? Math.round(runningCreditedDays * 4) / 4
      : runningCreditedDays;
    const nextCumulative = roundUpSalaryKHR(dailyRateExact * effectiveCredited);
    const dailyAmount = Math.max(0, nextCumulative - prevCumulative);

    const ordered = scanInfo?.orderedRecords || [];
    const combinedCheckIn =
      ordered.length > 1
        ? ordered
            .map((r) => `${getShortShiftTag(r.shift_id)} ${formatClockString12h(r.check_in)}`)
            .join(' · ')
        : scanInfo?.record.check_in
          ? formatClockString12h(scanInfo.record.check_in)
          : null;
    const combinedCheckOut =
      ordered.length > 1
        ? ordered
            .map((r) => `${getShortShiftTag(r.shift_id)} ${formatClockString12h(r.check_out)}`)
            .join(' · ')
        : scanInfo?.record.check_out
          ? formatClockString12h(scanInfo.record.check_out)
          : null;
    const combinedHours =
      ordered.length > 0
        ? ordered.some((r) => r.work_hours != null)
          ? Number(
              ordered.reduce((sum, r) => sum + (Number(r.work_hours) || 0), 0).toFixed(2)
            )
          : null
        : null;
    const anyLateStatus = ordered.some((r) => r.status === 'Late')
      ? 'Late'
      : (scanInfo?.record.status ?? null);

    return {
      date: dateStr,
      dayNumber,
      weekday,
      category,
      weight,
      dailyAmount,
      cumulativeAmount: nextCumulative,
      checkIn: combinedCheckIn,
      checkOut: combinedCheckOut,
      workHours: combinedHours,
      attendanceStatus: anyLateStatus,
      leaveType: approvedLeave?.leave_type || null,
      shiftSummary:
        scanInfo?.isFlexibleShift && scanInfo.flexibleConfig
          ? `Flex ${scanInfo.flexibleConfig.requiredHoursPerDay}h/ថ្ងៃ`
          : scanInfo && scanInfo.expectedShiftsCount > 1 && ordered.length > 0
            ? `${ordered.length}/${scanInfo.expectedShiftsCount} វេន`
            : scanInfo?.record.shift_label || null,
      detailLabel,
    };
  });

  const roundQuarter = (n: number) => Math.round(n * 4) / 4;
  const creditedDays = roundQuarter(runningCreditedDays);
  const earnedSalaryToDate = roundUpSalaryKHR(dailyRateExact * creditedDays);
  const estimatedAllowance = creditedDays > 0 ? 50000 : 0;
  const estimatedNssf = creditedDays > 0 ? Math.round((safeBase * 0.02) / 100) * 100 : 0;
  const estimatedNetToDate = Math.max(0, earnedSalaryToDate + estimatedAllowance - estimatedNssf);

  return {
    monthYear,
    daysInMonth,
    baseSalary: safeBase,
    dailyRateExact,
    dailyRateRounded,
    cutoffDate,
    scanDays: roundQuarter(scanDays),
    paidDayOffDays: roundQuarter(paidDayOffDays),
    unpaidDayOffDays: roundQuarter(unpaidDayOffDays),
    paidLeaveDays: 0,
    creditedDays,
    absentDays,
    earnedSalaryToDate,
    estimatedAllowance,
    estimatedNssf,
    estimatedNetToDate,
    entries,
  };
}

export interface UnifiedPaySlipRecord extends PayrollItem {
  source: 'payroll' | 'archive';
  finalized_date?: string;
}

export function buildUnifiedEmployeePaySlips(
  empId: string,
  employee: Employee | undefined | null,
  payroll: PayrollItem[],
  payrollHistory: PayrollArchive[]
): UnifiedPaySlipRecord[] {
  if (!empId) return [];

  const fromPayroll: UnifiedPaySlipRecord[] = payroll
    .filter((p) => p.emp_id === empId && (p.sent_to_employee || p.status === 'Finalized'))
    .map((p) => ({
      ...p,
      source: 'payroll' as const,
    }));

  const coveredMonths = new Set(fromPayroll.map((p) => p.month_year));

  const fromArchives: UnifiedPaySlipRecord[] = payrollHistory
    .filter((h) => h.emp_id === empId && !coveredMonths.has(h.month_year))
    .map((h) => {
      const calcSalary = Number(h.calculated_salary) || 0;
      const allowances = Number(h.allowances) || 0;
      const otPay = Number(h.ot_pay) || 0;
      const loanDed = Number(h.loan_deduction) || 0;
      const otherDed = Number(h.other_deductions) || 0;
      const netSalary = Number(h.net_salary) || 0;
      // Prefer persisted nssf_deduction / tax_deduction when available;
      // fall back to residual inference (with 100-KHR rounded NSSF) only for legacy archives.
      const hasStoredStatutory =
        h.nssf_deduction != null || h.tax_deduction != null;
      let nssfDeduction = 0;
      let taxDeduction = 0;
      if (hasStoredStatutory) {
        nssfDeduction = Math.max(0, Number(h.nssf_deduction) || 0);
        taxDeduction = Math.max(0, Number(h.tax_deduction) || 0);
      } else {
        const gross = calcSalary + allowances + otPay;
        const residualDeduction = Math.max(0, gross - loanDed - otherDed - netSalary);
        const expectedNssf =
          Number(h.days_worked) > 0
            ? Math.round(((Number(h.base_salary) || 0) * 0.02) / 100) * 100
            : 0;
        nssfDeduction = residualDeduction >= expectedNssf ? expectedNssf : residualDeduction;
        taxDeduction = Math.max(0, residualDeduction - nssfDeduction);
      }

      const normalizedReview =
        h.review_status === 'Approved' || h.review_status === 'Rejected'
          ? h.review_status
          : 'Approved';

      return {
        id: h.id,
        payroll_id: h.archive_id,
        emp_id: h.emp_id,
        emp_name: h.name || employee?.name || h.emp_id,
        department: h.department || employee?.department || '—',
        month_year: h.month_year,
        from_date: h.from_date,
        to_date: h.to_date,
        days_worked: Number(h.days_worked) || 0,
        total_hours: Number(h.total_hours) || 0,
        base_salary: Number(h.base_salary) || 0,
        calculated_salary: calcSalary,
        allowances,
        ot_pay: otPay,
        nssf_deduction: nssfDeduction,
        tax_deduction: taxDeduction,
        loan_deduction: loanDed,
        other_deductions: otherDed,
        net_salary: netSalary,
        status: 'Finalized',
        payment_status: 'Paid',
        review_status: normalizedReview,
        sent_to_employee: true,
        sent_at: h.finalized_date || null,
        reviewed_at: h.finalized_date || null,
        employee_comment: null,
        source: 'archive' as const,
        finalized_date: h.finalized_date,
      };
    });

  return [...fromPayroll, ...fromArchives].sort((a, b) =>
    b.month_year.localeCompare(a.month_year)
  );
}

