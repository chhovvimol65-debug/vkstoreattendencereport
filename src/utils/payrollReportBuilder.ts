import { Employee, PayrollArchive, PayrollItem } from '../types';
import { getDaysInMonth, roundUpSalaryKHR } from './payrollFormula';

export interface AccountingPayrollReportRow {
  emp_id: string;
  emp_name: string;
  position: string;
  department: string;
  days_worked: number;
  days_in_month: number;
  base_salary: number;
  daily_rate: number;
  calculated_salary: number;
  allowances: number;
  ot_pay: number;
  allowances_ot: number;
  late_minutes_total: number;
  late_deduction: number;
  deductions_total: number;
  gross_salary: number;
  net_salary: number;
  statusLabel: 'Finalized' | 'Draft';
  sourceType: 'payroll' | 'archive';
  rawItem?: PayrollItem | PayrollArchive;
}

export interface AccountingPayrollReportSummary {
  rows: AccountingPayrollReportRow[];
  totalBase: number;
  totalCalculated: number;
  totalAllowancesOt: number;
  totalGross: number;
  totalLateDeductions: number;
  totalDeductions: number;
  totalNet: number;
  byDepartment: Array<{
    department: string;
    count: number;
    gross: number;
    deductions: number;
    net: number;
  }>;
}

function buildEmployeePositionMap(employees: Employee[]): Map<string, string> {
  const map = new Map<string, string>();
  employees.forEach((emp) => {
    if (emp.emp_id) {
      map.set(emp.emp_id, emp.position?.trim() || 'បុគ្គលិក');
    }
  });
  return map;
}

export function mapPayrollItemToReportRow(
  item: PayrollItem,
  positionMap: Map<string, string>,
  fallbackMonthYear?: string
): AccountingPayrollReportRow {
  const monthKey = item.month_year || fallbackMonthYear || '';
  const mDays = getDaysInMonth(monthKey);
  const baseSal = Number(item.base_salary) || 0;
  const dailyRate = mDays > 0 ? roundUpSalaryKHR(baseSal / mDays) : 0;
  const calc = Number(item.calculated_salary) || 0;
  const allowances = Number(item.allowances) || 0;
  const otPay = Number(item.ot_pay) || 0;
  const extra = allowances + otPay;
  const lateMinutesTotal = Math.max(0, Math.round(Number(item.late_minutes_total) || 0));
  const lateDeduction = Math.max(0, Number(item.late_deduction) || 0);
  const deductions =
    lateDeduction +
    (Number(item.nssf_deduction) || 0) +
    (Number(item.tax_deduction) || 0) +
    (Number(item.loan_deduction) || 0) +
    (Number(item.other_deductions) || 0);
  const gross = calc + extra;
  const net = Number(item.net_salary) || 0;

  return {
    emp_id: item.emp_id,
    emp_name: item.emp_name,
    position: positionMap.get(item.emp_id) || '—',
    department: item.department || 'ទូទៅ',
    days_worked: Number(item.days_worked) || 0,
    days_in_month: mDays,
    base_salary: baseSal,
    daily_rate: dailyRate,
    calculated_salary: calc,
    allowances,
    ot_pay: otPay,
    allowances_ot: extra,
    late_minutes_total: lateMinutesTotal,
    late_deduction: lateDeduction,
    deductions_total: deductions,
    gross_salary: gross,
    net_salary: net,
    statusLabel: item.status === 'Finalized' ? 'Finalized' : 'Draft',
    sourceType: 'payroll',
    rawItem: item,
  };
}

export function mapPayrollArchiveToReportRow(
  archive: PayrollArchive,
  positionMap: Map<string, string>,
  fallbackMonthYear?: string
): AccountingPayrollReportRow {
  const monthKey = archive.month_year || fallbackMonthYear || '';
  const mDays = getDaysInMonth(monthKey);
  const baseSal = Number(archive.base_salary) || 0;
  const dailyRate = mDays > 0 ? roundUpSalaryKHR(baseSal / mDays) : 0;
  const calc = Number(archive.calculated_salary) || 0;
  const allowances = Number(archive.allowances) || 0;
  const otPay = Number(archive.ot_pay) || 0;
  const extra = allowances + otPay;
  const lateMinutesTotal = Math.max(0, Math.round(Number(archive.late_minutes_total) || 0));
  const lateDeduction = Math.max(0, Number(archive.late_deduction) || 0);
  const loan = Number(archive.loan_deduction) || 0;
  const other = Number(archive.other_deductions) || 0;
  const net = Number(archive.net_salary) || 0;

  // Prefer persisted nssf_deduction / tax_deduction from historical snapshot;
  // only infer residual statutory deduction for legacy archive rows missing those fields.
  const hasStoredStatutory =
    archive.nssf_deduction != null || archive.tax_deduction != null;
  const storedStatutory =
    (Number(archive.nssf_deduction) || 0) + (Number(archive.tax_deduction) || 0);
  const statutory = hasStoredStatutory
    ? storedStatutory
    : Math.max(0, calc + extra - lateDeduction - loan - other - net);

  const deductions = statutory + lateDeduction + loan + other;
  const gross = calc + extra;

  return {
    emp_id: archive.emp_id,
    emp_name: archive.name,
    position: positionMap.get(archive.emp_id) || '—',
    department: archive.department || 'ទូទៅ',
    days_worked: Number(archive.days_worked) || 0,
    days_in_month: mDays,
    base_salary: baseSal,
    daily_rate: dailyRate,
    calculated_salary: calc,
    allowances,
    ot_pay: otPay,
    allowances_ot: extra,
    late_minutes_total: lateMinutesTotal,
    late_deduction: lateDeduction,
    deductions_total: deductions,
    gross_salary: gross,
    net_salary: net,
    statusLabel: 'Finalized',
    sourceType: 'archive',
    rawItem: archive,
  };
}

export function summarizeAccountingRows(
  rows: AccountingPayrollReportRow[]
): AccountingPayrollReportSummary {
  const totalBase = rows.reduce((sum, r) => sum + r.base_salary, 0);
  const totalCalculated = rows.reduce((sum, r) => sum + r.calculated_salary, 0);
  const totalAllowancesOt = rows.reduce((sum, r) => sum + r.allowances_ot, 0);
  const totalGross = rows.reduce((sum, r) => sum + r.gross_salary, 0);
  const totalLateDeductions = rows.reduce((sum, r) => sum + r.late_deduction, 0);
  const totalDeductions = rows.reduce((sum, r) => sum + r.deductions_total, 0);
  const totalNet = rows.reduce((sum, r) => sum + r.net_salary, 0);

  const deptMap = new Map<
    string,
    { department: string; count: number; gross: number; deductions: number; net: number }
  >();
  rows.forEach((r) => {
    const deptKey = r.department || 'ទូទៅ';
    const existing = deptMap.get(deptKey) || {
      department: deptKey,
      count: 0,
      gross: 0,
      deductions: 0,
      net: 0,
    };
    existing.count += 1;
    existing.gross += r.gross_salary;
    existing.deductions += r.deductions_total;
    existing.net += r.net_salary;
    deptMap.set(deptKey, existing);
  });

  return {
    rows,
    totalBase,
    totalCalculated,
    totalAllowancesOt,
    totalGross,
    totalLateDeductions,
    totalDeductions,
    totalNet,
    byDepartment: Array.from(deptMap.values()).sort((a, b) => b.net - a.net),
  };
}

export function buildAccountingReportForMonth(params: {
  monthYear: string;
  reportScope: 'finalized' | 'all';
  monthPayroll: PayrollItem[];
  monthArchives: PayrollArchive[];
  employees: Employee[];
}): AccountingPayrollReportSummary {
  const { monthYear, reportScope, monthPayroll, monthArchives, employees } = params;
  const positionMap = buildEmployeePositionMap(employees);

  const sourceItems =
    reportScope === 'finalized'
      ? monthPayroll.filter((p) => p.status === 'Finalized')
      : monthPayroll;

  const rows: AccountingPayrollReportRow[] =
    sourceItems.length > 0
      ? sourceItems.map((p) => mapPayrollItemToReportRow(p, positionMap, monthYear))
      : reportScope === 'finalized'
        ? monthArchives.map((h) => mapPayrollArchiveToReportRow(h, positionMap, monthYear))
        : [];

  return summarizeAccountingRows(rows);
}

export interface HistoricalMonthBucket {
  monthYear: string;
  year: string;
  month: string;
  finalizedDate: string;
  summary: AccountingPayrollReportSummary;
}

/**
 * Builds immutable month-by-month historical payroll snapshots from saved `payrollHistory`
 * (primary source) and any `Finalized` records in `payroll` not yet mirrored in `payrollHistory`.
 * Never recomputes old months from current employee base salaries.
 */
export function buildHistoricalMonthBuckets(params: {
  payrollHistory: PayrollArchive[];
  payroll: PayrollItem[];
  employees: Employee[];
}): HistoricalMonthBucket[] {
  const { payrollHistory, payroll, employees } = params;
  const positionMap = buildEmployeePositionMap(employees);

  const monthGroups = new Map<
    string,
    { finalizedDate: string; rowsByEmp: Map<string, AccountingPayrollReportRow> }
  >();

  // 1. Primary source: archived snapshots in payroll_history
  payrollHistory.forEach((archive) => {
    const mKey = (archive.month_year || '').trim();
    if (!mKey) return;
    let bucket = monthGroups.get(mKey);
    if (!bucket) {
      bucket = { finalizedDate: archive.finalized_date || '', rowsByEmp: new Map() };
      monthGroups.set(mKey, bucket);
    }
    if (
      archive.finalized_date &&
      (!bucket.finalizedDate || archive.finalized_date > bucket.finalizedDate)
    ) {
      bucket.finalizedDate = archive.finalized_date;
    }
    bucket.rowsByEmp.set(
      archive.emp_id,
      mapPayrollArchiveToReportRow(archive, positionMap, mKey)
    );
  });

  // 2. Supplement with any Finalized payroll items not yet present in payroll_history
  payroll
    .filter((p) => p.status === 'Finalized')
    .forEach((item) => {
      const mKey = (item.month_year || '').trim();
      if (!mKey) return;
      let bucket = monthGroups.get(mKey);
      if (!bucket) {
        bucket = { finalizedDate: item.reviewed_at || item.to_date || '', rowsByEmp: new Map() };
        monthGroups.set(mKey, bucket);
      }
      if (!bucket.rowsByEmp.has(item.emp_id)) {
        bucket.rowsByEmp.set(
          item.emp_id,
          mapPayrollItemToReportRow(item, positionMap, mKey)
        );
      }
    });

  const buckets: HistoricalMonthBucket[] = [];
  monthGroups.forEach((group, monthYear) => {
    const rows = Array.from(group.rowsByEmp.values()).sort((a, b) =>
      a.emp_id.localeCompare(b.emp_id)
    );
    const [year = '', month = ''] = monthYear.split('-');
    buckets.push({
      monthYear,
      year,
      month,
      finalizedDate: group.finalizedDate,
      summary: summarizeAccountingRows(rows),
    });
  });

  return buckets.sort((a, b) => b.monthYear.localeCompare(a.monthYear));
}
