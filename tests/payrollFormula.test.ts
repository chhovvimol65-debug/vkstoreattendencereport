import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmployeeDailySalaryLedger,
  buildUnifiedEmployeePaySlips,
  calculateEmployeeLateDeductionSummary,
  calculateEmployeeWorkedDays,
  calculatePayrollBreakdown,
  getDaysInMonth,
  roundUpSalaryKHR,
} from '../src/utils/payrollFormula.ts';
import { updateStagedDraftField } from '../src/components/views/payroll/payroll.logic.ts';
import type {
  AttendanceRecord,
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
  LeaveRequest,
  PayrollArchive,
  PayrollItem,
} from '../src/types/index.ts';

function makeAttendance(
  overrides: Partial<AttendanceRecord> & { date: string; emp_id?: string }
): AttendanceRecord {
  return {
    id: `ATT_${overrides.date}_${overrides.shift_id || 'shift1'}`,
    log_id: `LOG_${overrides.date}_${overrides.shift_id || 'shift1'}`,
    emp_id: overrides.emp_id || 'EMP001',
    check_in: '08:00:00 AM',
    check_out: '12:00:00 PM',
    work_hours: 4,
    status: 'Present',
    ...overrides,
  };
}

function makeDayOffConfig(
  overrides?: Partial<DayOffScheduleConfig>
): DayOffScheduleConfig {
  return {
    monthlyQuotaDays: 4,
    maxConcurrentOff: 2,
    selectionMode: 'auto',
    weeklyDefaults: { EMP001: 0 }, // Sunday off
    overrides: [],
    ...overrides,
  };
}

function makeFlexibleSchedule(
  empId = 'EMP001',
  requiredHoursPerDay = 8,
  coreStartTime = '10:00',
  coreEndTime = '15:00'
): EmployeeWeeklySchedule {
  const workDay = { isWorkingDay: true, shifts: [] };
  const offDay = { isWorkingDay: false, shifts: [] };
  return {
    emp_id: empId,
    enabled: false,
    graceMinutes: 5,
    flexibleShift: {
      enabled: true,
      requiredHoursPerDay,
      coreStartTime,
      coreEndTime,
      allowSplitSessions: false,
    },
    days: {
      mon: workDay,
      tue: workDay,
      wed: workDay,
      thu: workDay,
      fri: workDay,
      sat: workDay,
      sun: offDay,
    },
  };
}

test('getDaysInMonth returns exact calendar days including leap years', () => {
  assert.equal(getDaysInMonth('2024-02'), 29);
  assert.equal(getDaysInMonth('2026-02'), 28);
  assert.equal(getDaysInMonth('2026-11'), 30);
  assert.equal(getDaysInMonth('2026-12'), 31);
});

test('roundUpSalaryKHR rounds fractional KHR up to 100 KHR and prevents -0', () => {
  assert.equal(roundUpSalaryKHR(0), 0);
  assert.equal(roundUpSalaryKHR(-500), 0);
  assert.ok(Object.is(roundUpSalaryKHR(1e-7), 0));
  assert.equal(roundUpSalaryKHR(10000), 10000);
  assert.equal(roundUpSalaryKHR(66666.6667), 66700);
  assert.equal(roundUpSalaryKHR(33333.3334), 33400);
});

test('calculatePayrollBreakdown handles full month, partial days, and zero worked days', () => {
  const fullMonth = calculatePayrollBreakdown(1_000_000, 30, '2026-11');
  assert.equal(fullMonth.daysInMonth, 30);
  assert.equal(fullMonth.dailyRate, 33400);
  assert.equal(fullMonth.calculatedSalary, 1_000_000);
  assert.equal(fullMonth.allowances, 50_000);
  assert.equal(fullMonth.nssfDeduction, 20_000);
  assert.equal(fullMonth.netSalary, 1_030_000);

  const partial = calculatePayrollBreakdown(824_000, 15, '2026-11');
  assert.equal(partial.calculatedSalary, 412_000);
  assert.equal(partial.allowances, 50_000);
  // 824,000 * 2% = 16,480 -> rounded to nearest 100 KHR = 16,500
  assert.equal(partial.nssfDeduction, 16_500);
  assert.equal(partial.netSalary, 445_500);

  const zeroWorked = calculatePayrollBreakdown(1_000_000, 0, '2026-11');
  assert.equal(zeroWorked.calculatedSalary, 0);
  assert.equal(zeroWorked.allowances, 0);
  assert.equal(zeroWorked.nssfDeduction, 0);
  assert.equal(zeroWorked.netSalary, 0);
});

test('calculateEmployeeWorkedDays handles 2-shift, half-day, approved leave, and paid day-off quota', () => {
  // November 2026 has 5 Sundays (Nov 1, 8, 15, 22, 29)
  const dayOffConfig = makeDayOffConfig({ monthlyQuotaDays: 4 });
  const attendance: AttendanceRecord[] = [
    // Nov 2: both shifts worked -> 1.0 day
    makeAttendance({ date: '2026-11-02', shift_id: 'shift1' }),
    makeAttendance({ date: '2026-11-02', shift_id: 'shift2', check_in: '01:00:00 PM', check_out: '05:00:00 PM' }),
    // Nov 3: only 1 of 2 shifts -> 0.5 day
    makeAttendance({ date: '2026-11-03', shift_id: 'shift1' }),
    // Nov 4: Half Day status on 1 shift -> 0.25 day
    makeAttendance({ date: '2026-11-04', shift_id: 'shift1', status: 'Half Day' }),
  ];

  const leaves: LeaveRequest[] = [
    {
      id: 'L1',
      leave_id: 'LV-01',
      emp_id: 'EMP001',
      emp_name: 'Test',
      leave_type: 'Annual',
      start_date: '2026-11-05',
      end_date: '2026-11-05',
      total_days: 1,
      reason: 'Personal',
      status: 'Approved',
      request_date: '2026-11-01',
    },
  ];

  const summary = calculateEmployeeWorkedDays(
    'EMP001',
    '2026-11-01',
    '2026-11-30',
    attendance,
    leaves,
    dayOffConfig,
    'both'
  );

  // scanDays = 1 + 0.5 + 0.25 = 1.75
  assert.equal(summary.scanDays, 1.75);
  assert.equal(summary.paidLeaveDays, 0);
  // 5 Sundays off, capped at monthlyQuotaDays = 4 paid + 1 unpaid
  assert.equal(summary.paidDayOffDays, 4);
  assert.equal(summary.unpaidDayOffDays, 1);
  assert.equal(summary.daysWorked, 5.75);

  // If employee has 0 scans in the month, Paid Day Off must be 0
  const noScanSummary = calculateEmployeeWorkedDays(
    'EMP001',
    '2026-11-01',
    '2026-11-30',
    [],
    leaves,
    dayOffConfig,
    'both'
  );
  assert.equal(noScanSummary.scanDays, 0);
  assert.equal(noScanSummary.paidDayOffDays, 0);
  assert.equal(noScanSummary.unpaidDayOffDays, 5);
  assert.equal(noScanSummary.daysWorked, 0);
});

test('calculateEmployeeWorkedDays supports Flexible Shift required hours and core range', () => {
  const flexSchedule = makeFlexibleSchedule('EMP001', 8, '10:00', '15:00');
  const dayOffConfig = makeDayOffConfig({ weeklyDefaults: {} });

  const attendance: AttendanceRecord[] = [
    // Mon Nov 2: 09:00 AM -> 05:00 PM (8h, covers 10:00-15:00) => 1.0 day
    makeAttendance({
      date: '2026-11-02',
      check_in: '09:00:00 AM',
      check_out: '05:00:00 PM',
      work_hours: 8,
    }),
    // Tue Nov 3: 09:00 AM -> 01:30 PM (4.5h >= 50% of 8h) => 0.5 day
    makeAttendance({
      date: '2026-11-03',
      check_in: '09:00:00 AM',
      check_out: '01:30:00 PM',
      work_hours: 4.5,
    }),
    // Wed Nov 4: open session (no check_out yet) => 0.5 day
    makeAttendance({
      date: '2026-11-04',
      check_in: '09:30:00 AM',
      check_out: null,
      work_hours: null,
    }),
    // Thu Nov 5: 2 hours (< 50% of 8h) => 0.0 day
    makeAttendance({
      date: '2026-11-05',
      check_in: '09:00:00 AM',
      check_out: '11:00:00 AM',
      work_hours: 2,
    }),
  ];

  const summary = calculateEmployeeWorkedDays(
    'EMP001',
    '2026-11-01',
    '2026-11-30',
    attendance,
    [],
    dayOffConfig,
    'shift1',
    flexSchedule
  );

  assert.equal(summary.scanDays, 2); // 1.0 + 0.5 + 0.5 + 0
  assert.equal(summary.paidDayOffDays, 4); // 4 of 5 Sundays paid
  assert.equal(summary.daysWorked, 6);
});

test('buildEmployeeDailySalaryLedger matches calculateEmployeeWorkedDays & calculatePayrollBreakdown on closed month', () => {
  const dayOffConfig = makeDayOffConfig({ monthlyQuotaDays: 4 });
  const attendance: AttendanceRecord[] = [
    makeAttendance({ date: '2026-11-02', shift_id: 'shift1' }),
    makeAttendance({ date: '2026-11-03', shift_id: 'shift1' }),
    makeAttendance({ date: '2026-11-04', shift_id: 'shift1', status: 'Half Day' }),
  ];

  const worked = calculateEmployeeWorkedDays(
    'EMP001',
    '2026-11-01',
    '2026-11-30',
    attendance,
    [],
    dayOffConfig,
    'shift1'
  );
  const breakdown = calculatePayrollBreakdown(1_000_000, worked.daysWorked, '2026-11');
  const ledger = buildEmployeeDailySalaryLedger({
    empId: 'EMP001',
    baseSalary: 1_000_000,
    monthYear: '2026-11',
    todayStr: '2026-12-01', // closed month
    attendance,
    leaves: [],
    dayOffConfig,
    shiftMode: 'shift1',
  });

  assert.equal(ledger.scanDays, worked.scanDays);
  assert.equal(ledger.paidDayOffDays, worked.paidDayOffDays);
  assert.equal(ledger.creditedDays, worked.daysWorked);
  assert.equal(ledger.earnedSalaryToDate, breakdown.calculatedSalary);
  assert.equal(ledger.estimatedNetToDate, breakdown.netSalary);
  assert.equal(ledger.entries.at(-1)?.cumulativeAmount, ledger.earnedSalaryToDate);
});

test('buildUnifiedEmployeePaySlips preserves stored archive nssf/tax and avoids duplicate months', () => {
  const emp: Employee = {
    id: 'E1',
    emp_id: 'EMP001',
    name: 'Sokha',
    gender: 'Female',
    department: 'Sales',
    position: 'Cashier',
    role: 'Staff',
    base_salary: 824_000,
    salary_type: 'KHR',
    status: 'Active',
    phone: '+85512345678',
    username: 'sokha',
  };

  const currentPayroll: PayrollItem[] = [
    {
      id: 'P1',
      payroll_id: 'PAY-202611-EMP001',
      emp_id: 'EMP001',
      emp_name: 'Sokha',
      department: 'Sales',
      month_year: '2026-11',
      from_date: '2026-11-01',
      to_date: '2026-11-30',
      days_worked: 30,
      total_hours: 240,
      base_salary: 824_000,
      calculated_salary: 824_000,
      allowances: 50_000,
      ot_pay: 0,
      nssf_deduction: 16_500,
      tax_deduction: 0,
      loan_deduction: 0,
      other_deductions: 0,
      net_salary: 857_500,
      status: 'Finalized',
      payment_status: 'Paid',
      review_status: 'Approved',
      sent_to_employee: true,
    },
  ];

  const archives: PayrollArchive[] = [
    // Duplicate month 2026-11 should be ignored because payroll already covers it
    {
      id: 'A_DUP',
      archive_id: 'ARCH-DUP',
      emp_id: 'EMP001',
      name: 'Sokha',
      department: 'Sales',
      month_year: '2026-11',
      from_date: '2026-11-01',
      to_date: '2026-11-30',
      days_worked: 30,
      total_hours: 240,
      base_salary: 824_000,
      calculated_salary: 824_000,
      allowances: 50_000,
      ot_pay: 0,
      nssf_deduction: 16_500,
      tax_deduction: 0,
      loan_deduction: 0,
      other_deductions: 0,
      net_salary: 857_500,
      review_status: 'Approved',
      finalized_date: '2026-11-30T10:00:00Z',
      status: 'Finalized & Locked',
    },
    // Archive with explicit custom NSSF & Tax stored
    {
      id: 'A_OCT',
      archive_id: 'ARCH-202610',
      emp_id: 'EMP001',
      name: 'Sokha',
      department: 'Sales',
      month_year: '2026-10',
      from_date: '2026-10-01',
      to_date: '2026-10-31',
      days_worked: 31,
      total_hours: 248,
      base_salary: 824_000,
      calculated_salary: 824_000,
      allowances: 50_000,
      ot_pay: 0,
      nssf_deduction: 10_000,
      tax_deduction: 25_000,
      loan_deduction: 0,
      other_deductions: 0,
      net_salary: 839_000,
      review_status: 'Approved',
      finalized_date: '2026-10-31T10:00:00Z',
      status: 'Finalized & Locked',
    },
    // Legacy archive without stored nssf_deduction / tax_deduction
    {
      id: 'A_SEP',
      archive_id: 'ARCH-202609',
      emp_id: 'EMP001',
      name: 'Sokha',
      department: 'Sales',
      month_year: '2026-09',
      from_date: '2026-09-01',
      to_date: '2026-09-30',
      days_worked: 30,
      total_hours: 240,
      base_salary: 824_000,
      calculated_salary: 824_000,
      allowances: 50_000,
      ot_pay: 0,
      loan_deduction: 0,
      other_deductions: 0,
      net_salary: 857_500,
      review_status: 'Approved',
      finalized_date: '2026-09-30T10:00:00Z',
      status: 'Finalized & Locked',
    },
  ];

  const slips = buildUnifiedEmployeePaySlips('EMP001', emp, currentPayroll, archives);
  assert.equal(slips.length, 3);
  assert.deepEqual(
    slips.map((s) => s.month_year),
    ['2026-11', '2026-10', '2026-09']
  );

  // Stored NSSF/Tax preserved accurately
  assert.equal(slips[1].nssf_deduction, 10_000);
  assert.equal(slips[1].tax_deduction, 25_000);

  // Legacy residual inference rounds expected NSSF to 100 KHR (16,500)
  assert.equal(slips[2].nssf_deduction, 16_500);
  assert.equal(slips[2].tax_deduction, 0);
});

test('calculateEmployeeLateDeductionSummary deducts per-minute past grace, caps daily, rounds 520->600, and excludes day-offs', () => {
  // 748,800 / 30 days / 480 mins = exactly 52 KHR/min
  const baseSalary = 748_800;
  const shiftConfig: CompanyShiftConfig = {
    graceMinutes: 5,
    checkInCutoffMinutes: 60,
    nextShiftOpenBeforeMinutes: 30,
    shift1: { id: 'shift1', name: 'Morning', startTime: '08:00', endTime: '16:00' },
    shift2: { id: 'shift2', name: 'Afternoon', startTime: '17:00', endTime: '21:00' },
  };
  const dayOffConfig = makeDayOffConfig({ monthlyQuotaDays: 4 });

  const attendance: AttendanceRecord[] = [
    // Mon Nov 2: 08:05 AM (inside 5m grace) & late checkout 06:30 PM -> 0 late deduction, no auto-OT
    makeAttendance({
      date: '2026-11-02',
      check_in: '08:05:00 AM',
      check_out: '06:30:00 PM',
      work_hours: 10.42,
      status: 'Present',
    }),
    // Tue Nov 3: 08:10 AM (10 mins late > 5m grace) -> 10 * 52 = 520 KHR raw -> rounds UP to 600 KHR
    makeAttendance({
      date: '2026-11-03',
      check_in: '08:10:00 AM',
      check_out: '04:00:00 PM',
      work_hours: 7.83,
      status: 'Late',
      late_minutes: 10,
    }),
    // Sun Nov 1: Scheduled Day Off -> must be ignored for late deductions
    makeAttendance({
      date: '2026-11-01',
      log_id: 'DAY-OFF',
      check_in: '09:00:00 AM',
      status: 'Present',
    }),
    // Wed Nov 4: On Leave -> must be ignored
    makeAttendance({
      date: '2026-11-04',
      check_in: '09:00:00 AM',
      status: 'On Leave',
    }),
  ];

  assert.equal(roundUpSalaryKHR(520), 600);

  const lateSummary = calculateEmployeeLateDeductionSummary({
    empId: 'EMP001',
    baseSalary,
    monthYear: '2026-11',
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    attendance,
    dayOffConfig,
    shiftMode: 'shift1',
    shiftConfig,
  });

  assert.equal(lateSummary.lateMinutesTotal, 10);
  assert.equal(Math.round(lateSummary.rawLateDeduction), 520);
  assert.equal(lateSummary.lateDeduction, 600);

  const breakdown = calculatePayrollBreakdown(baseSalary, 2, '2026-11', lateSummary.lateDeduction);
  assert.equal(breakdown.lateDeduction, 600);
  // calculatedSalary = roundUp(24,960 * 2 = 49,920) = 50,000; allowance = 50,000; nssf = roundNearest100(748,800*0.02=14,976) = 15,000
  // net = 50,000 + 50,000 - 15,000 - 600 = 84,400
  assert.equal(breakdown.netSalary, 84_400);

  const ledger = buildEmployeeDailySalaryLedger({
    empId: 'EMP001',
    baseSalary,
    monthYear: '2026-11',
    todayStr: '2026-12-01',
    attendance,
    leaves: [],
    dayOffConfig,
    shiftMode: 'shift1',
    shiftConfig,
  });
  assert.equal(ledger.totalLateMinutes, 10);
  assert.equal(ledger.estimatedLateDeduction, 600);
  const nov3Entry = ledger.entries.find((e) => e.date === '2026-11-03');
  assert.equal(nov3Entry?.lateMinutes, 10);
  assert.equal(nov3Entry?.estimatedLateDeduction, 520);

  // Per-day cap test: Half Day (weight=0.5 => max 12,480 KHR) with 300 mins late (15,600 raw) caps at 12,480 -> rounds to 12,500
  const capped = calculateEmployeeLateDeductionSummary({
    empId: 'EMP001',
    baseSalary,
    monthYear: '2026-11',
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    attendance: [
      makeAttendance({
        date: '2026-11-05',
        check_in: '01:00:00 PM',
        check_out: '04:00:00 PM',
        status: 'Half Day',
        late_minutes: 300,
      }),
    ],
    dayOffConfig,
    shiftMode: 'shift1',
    shiftConfig,
  });
  assert.equal(Math.round(capped.rawLateDeduction), 12_480);
  assert.equal(capped.lateDeduction, 12_500);
});

test('updateStagedDraftField updates inline payroll fields and recalculates net_salary with no auto OT', () => {
  const draft: PayrollItem = {
    id: 'PR-DRAFT',
    payroll_id: 'PAY-202611-EMP001',
    emp_id: 'EMP001',
    emp_name: 'Sokha',
    department: 'Sales',
    month_year: '2026-11',
    from_date: '2026-11-01',
    to_date: '2026-11-30',
    days_worked: 30,
    total_hours: 250,
    base_salary: 1_200_000,
    calculated_salary: 1_200_000,
    allowances: 50_000,
    ot_pay: 0,
    late_minutes_total: 10,
    late_deduction: 600,
    nssf_deduction: 24_000,
    tax_deduction: 0,
    loan_deduction: 0,
    other_deductions: 0,
    net_salary: 1_225_400,
    status: 'Draft',
    payment_status: 'Pending',
    review_status: 'Pending',
  };

  // Admin adjusts late_deduction to 1,000 KHR inline
  const editedLate = updateStagedDraftField(draft, 'late_deduction', 1_000);
  assert.equal(editedLate.late_deduction, 1_000);
  assert.equal(editedLate.net_salary, 1_225_000);

  // Admin changes base_salary to 900,000 KHR -> calculated_salary updates to 900,000 KHR for 30/30 days
  const editedBase = updateStagedDraftField(editedLate, 'base_salary', 900_000);
  assert.equal(editedBase.base_salary, 900_000);
  assert.equal(editedBase.calculated_salary, 900_000);
  assert.equal(editedBase.net_salary, 900_000 + 50_000 - 1_000 - 24_000);
});
