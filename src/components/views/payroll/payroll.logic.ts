import {
  AttendanceRecord,
  Employee,
  PayrollItem,
  SystemSettings,
} from '../../../types';
import { getDaysInMonth } from '../../../utils/payrollFormula';
import {
  computeFlexibleDailyCreditWeight,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveEmployeeScheduleForDate,
  resolveEmployeeShiftMode,
} from '../../../services/shifts';
import { parseDayOffConfigFromSettings } from '../../../services/dayOff';

export interface PayrollAdjustPayload {
  days_worked: number;
  calculated_salary: number;
  allowances: number;
  ot_pay: number;
  nssf_deduction: number;
  tax_deduction: number;
  loan_deduction: number;
  other_deductions: number;
}

export type PayrollStep = 'step1' | 'step2' | 'step3' | 'step4';
export type ReviewFilter = 'ALL' | 'UNSENT' | 'PENDING' | 'REJECTED' | 'APPROVED';

export interface PeriodTotals {
  base: number;
  gross: number;
  deductions: number;
  net: number;
}

export interface MissedShiftDate {
  date: string;
  scanned: number;
  expected: number;
}

export interface PeriodErrors {
  monthVal?: string;
  fromDate?: string;
  toDate?: string;
}

export type AdjustErrors = Partial<Record<keyof PayrollAdjustPayload | 'reason', string>>;

export interface StepDefinition {
  id: PayrollStep;
  num: string;
  label: string;
  sub: string;
  visible: boolean;
  done: boolean;
}

export function computeMonthDateRange(newMonth: string): { fromDate: string; toDate: string } | null {
  const parts = newMonth.split('-');
  if (parts.length !== 2) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const fromDate = `${newMonth}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const toDate = `${newMonth}-${String(lastDay).padStart(2, '0')}`;
  return { fromDate, toDate };
}

export function computeQuickMonthStr(which: 'this' | 'last'): string {
  const d = new Date();
  if (which === 'last') {
    d.setMonth(d.getMonth() - 1);
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function computePeriodTotals(monthPayroll: PayrollItem[]): PeriodTotals {
  return monthPayroll.reduce(
    (acc, p) => {
      const calc = Number(p.calculated_salary) || 0;
      const extra = (Number(p.allowances) || 0) + (Number(p.ot_pay) || 0);
      const deduct =
        (Number(p.nssf_deduction) || 0) +
        (Number(p.tax_deduction) || 0) +
        (Number(p.loan_deduction) || 0) +
        (Number(p.other_deductions) || 0);
      acc.base += Number(p.base_salary) || 0;
      acc.gross += calc + extra;
      acc.deductions += deduct;
      acc.net += Number(p.net_salary) || 0;
      return acc;
    },
    { base: 0, gross: 0, deductions: 0, net: 0 }
  );
}

export function filterStep2Rows(
  monthPayroll: PayrollItem[],
  reviewFilter: ReviewFilter,
  searchQuery: string
): PayrollItem[] {
  const q = searchQuery.trim().toLowerCase();
  return monthPayroll.filter((p) => {
    if (reviewFilter === 'UNSENT' && (p.sent_to_employee || p.status === 'Finalized')) {
      return false;
    }
    if (
      reviewFilter === 'PENDING' &&
      (!p.sent_to_employee || p.status === 'Finalized' || p.review_status !== 'Pending')
    ) {
      return false;
    }
    if (reviewFilter === 'REJECTED' && p.review_status !== 'Rejected') {
      return false;
    }
    if (
      reviewFilter === 'APPROVED' &&
      p.status !== 'Finalized' &&
      p.review_status !== 'Approved'
    ) {
      return false;
    }
    if (q) {
      const hay = `${p.payroll_id} ${p.emp_id} ${p.emp_name} ${p.department}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function validatePeriodInputs(
  monthVal: string,
  fromDate: string,
  toDate: string
): PeriodErrors {
  const errs: PeriodErrors = {};
  if (!monthVal) errs.monthVal = 'សូមជ្រើសរើសខែគណនាប្រាក់ខែ';
  if (!fromDate) errs.fromDate = 'សូមជ្រើសរើសថ្ងៃចាប់ផ្តើម';
  if (!toDate) errs.toDate = 'សូមជ្រើសរើសថ្ងៃបញ្ចប់';
  if (fromDate && toDate && fromDate > toDate) {
    errs.toDate = 'ថ្ងៃបញ្ចប់មិនអាចតូចជាងថ្ងៃចាប់ផ្តើមបានទេ';
  }
  return errs;
}

export function computeMissedShiftDates(
  adjustingItem: PayrollItem | null,
  attendance: AttendanceRecord[],
  employees: Employee[],
  settings?: SystemSettings
): MissedShiftDate[] {
  if (!adjustingItem || attendance.length === 0) {
    return [];
  }
  const emp = employees.find((e) => e.emp_id === adjustingItem.emp_id);
  const shiftConfig = parseCompanyShiftConfig(settings);
  const dayOffConfig = parseDayOffConfigFromSettings(settings);
  const weeklyMap = parseEmployeeWeeklySchedulesMap(settings);
  const empMode = resolveEmployeeShiftMode(emp || adjustingItem.emp_id, settings);
  const weekly = weeklyMap[adjustingItem.emp_id] || null;
  const byDate = new Map<string, AttendanceRecord[]>();
  for (const att of attendance) {
    if (att.emp_id !== adjustingItem.emp_id) continue;
    if (!att.date || att.date < adjustingItem.from_date || att.date > adjustingItem.to_date) {
      continue;
    }
    const list = byDate.get(att.date) || [];
    list.push(att);
    byDate.set(att.date, list);
  }
  const missed: MissedShiftDate[] = [];
  byDate.forEach((recs, dateStr) => {
    const sched = resolveEmployeeScheduleForDate({
      empId: adjustingItem.emp_id,
      dateStr,
      empMode,
      shiftConfig,
      weeklySchedule: weekly,
      dayOffConfig,
    });
    const expected = sched.shifts.length > 0 ? sched.shifts.length : empMode === 'both' ? 2 : 1;
    if (expected >= 2) {
      const res = computeFlexibleDailyCreditWeight({
        records: recs,
        expectedShiftsCount: expected,
        flexibleConfig: sched.flexibleConfig,
        graceMinutes: sched.graceMinutes,
      });
      if (res.weight > 0 && res.weight < 1) {
        missed.push({ date: dateStr, scanned: res.orderedRecords.length, expected });
      }
    }
  });
  return missed.sort((a, b) => a.date.localeCompare(b.date));
}

export function validateAdjustPayload(
  adjustingItem: PayrollItem,
  adjustForm: PayrollAdjustPayload,
  adjustReason: string
): AdjustErrors {
  const mDays = getDaysInMonth(adjustingItem.month_year);
  const errs: AdjustErrors = {};

  if (
    !Number.isFinite(adjustForm.days_worked) ||
    adjustForm.days_worked < 0 ||
    adjustForm.days_worked > mDays
  ) {
    errs.days_worked = `ថ្ងៃធ្វើការត្រូវតែនៅចន្លោះ 0 ដល់ ${mDays} ថ្ងៃ`;
  }
  const nonNegativeKeys: Array<{ key: keyof PayrollAdjustPayload; label: string }> = [
    { key: 'calculated_salary', label: 'ប្រាក់ខែគណនាតាមថ្ងៃ' },
    { key: 'allowances', label: 'ប្រាក់ឧបត្ថម្ភ' },
    { key: 'ot_pay', label: 'ប្រាក់ថែមម៉ោង OT' },
    { key: 'nssf_deduction', label: 'វិភាគទាន ប.ស.ស' },
    { key: 'tax_deduction', label: 'ពន្ធលើប្រាក់បៀវត្សរ៍' },
    { key: 'loan_deduction', label: 'កាត់ប្រាក់កម្ចី' },
    { key: 'other_deductions', label: 'ការកាត់ទុកផ្សេងៗ' },
  ];
  for (const item of nonNegativeKeys) {
    const val = Number(adjustForm[item.key]);
    if (!Number.isFinite(val) || val < 0) {
      errs[item.key] = `${item.label}មិនអាចតិចជាង ០ បានទេ`;
    }
  }
  if (adjustReason.trim().length > 300) {
    errs.reason = 'មូលហេតុមិនត្រូវលើស ៣០០ តួអក្សរទេ';
  }
  return errs;
}

export function computeAdjustTotals(adjustForm: PayrollAdjustPayload): {
  adjustGross: number;
  adjustDeductions: number;
  adjustNet: number;
} {
  const adjustGross =
    (Number(adjustForm.calculated_salary) || 0) +
    (Number(adjustForm.allowances) || 0) +
    (Number(adjustForm.ot_pay) || 0);
  const adjustDeductions =
    (Number(adjustForm.nssf_deduction) || 0) +
    (Number(adjustForm.tax_deduction) || 0) +
    (Number(adjustForm.loan_deduction) || 0) +
    (Number(adjustForm.other_deductions) || 0);
  const adjustNet = Math.max(0, adjustGross - adjustDeductions);
  return { adjustGross, adjustDeductions, adjustNet };
}
