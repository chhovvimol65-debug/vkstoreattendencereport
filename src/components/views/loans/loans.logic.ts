import { Employee, EmployeeLoan, EmployeeLoanStatus } from '../../../types';
import { formatMoney } from '../../../utils/helpers';

export type StatusFilter = 'ALL' | EmployeeLoanStatus;

export type AddLoanFieldKey =
  | 'empId'
  | 'principal'
  | 'loanDate'
  | 'months'
  | 'monthly'
  | 'startMonth'
  | 'note';

export type EditLoanFieldKey = 'monthly' | 'months' | 'startMonth' | 'note';
export type RepayLoanFieldKey = 'amount' | 'note';

export type AddLoanFieldErrors = Partial<Record<AddLoanFieldKey, string>>;
export type EditLoanFieldErrors = Partial<Record<EditLoanFieldKey, string>>;
export type RepayLoanFieldErrors = Partial<Record<RepayLoanFieldKey, string>>;

export interface LoanKpiStats {
  activeCount: number;
  totalPrincipalActive: number;
  totalRemaining: number;
  scheduledMonthly: number;
}

export function getLoanStatusMeta(status: EmployeeLoanStatus): {
  label: string;
  textColor: string;
} {
  switch (status) {
    case 'Paid':
      return { label: 'បានសងរួច (Paid)', textColor: 'text-emerald-700' };
    case 'Paused':
      return { label: 'ផ្អាកកាត់ប្រាក់ (Paused)', textColor: 'text-amber-700' };
    case 'Active':
    default:
      return { label: 'កំពុងសង (Active)', textColor: 'text-indigo-700' };
  }
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function computeLoanStats(loans: EmployeeLoan[]): LoanKpiStats {
  let activeCount = 0;
  let totalPrincipalActive = 0;
  let totalRemaining = 0;
  let scheduledMonthly = 0;
  for (const loan of loans) {
    const rem = Math.max(0, Number(loan.remaining_balance) || 0);
    if (loan.status === 'Active') {
      activeCount += 1;
      totalPrincipalActive += Number(loan.principal_amount) || 0;
      totalRemaining += rem;
      scheduledMonthly += Math.min(Number(loan.monthly_deduction) || 0, rem);
    } else if (loan.status === 'Paused') {
      totalRemaining += rem;
    }
  }
  return { activeCount, totalPrincipalActive, totalRemaining, scheduledMonthly };
}

export function filterLoans(
  loans: EmployeeLoan[],
  statusFilter: StatusFilter,
  searchQuery: string
): EmployeeLoan[] {
  const q = searchQuery.trim().toLowerCase();
  return loans.filter((l) => {
    if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
    if (q) {
      const hay = `${l.loan_id} ${l.emp_id} ${l.emp_name} ${l.department} ${l.note || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeEmployeeLoanStats(
  loans: EmployeeLoan[],
  empId: string
): { activeCount: number; totalRemaining: number } {
  if (!empId) return { activeCount: 0, totalRemaining: 0 };
  let activeCount = 0;
  let totalRemaining = 0;
  for (const l of loans) {
    if (l.emp_id === empId && l.status !== 'Paid' && l.remaining_balance > 0) {
      if (l.status === 'Active') activeCount += 1;
      totalRemaining += Math.max(0, Number(l.remaining_balance) || 0);
    }
  }
  return { activeCount, totalRemaining };
}

export function validateAddLoanInput(params: {
  activeEmployeesCount: number;
  addEmpId: string;
  selectedAddEmployee: Employee | null;
  addPrincipalStr: string;
  addLoanDate: string;
  addMonthsStr: string;
  addMonthlyStr: string;
  addStartMonth: string;
  addNote: string;
}): {
  fieldErrors: AddLoanFieldErrors;
  principal: number;
  months: number;
  monthly: number;
} {
  const {
    activeEmployeesCount,
    addEmpId,
    selectedAddEmployee,
    addPrincipalStr,
    addLoanDate,
    addMonthsStr,
    addMonthlyStr,
    addStartMonth,
    addNote,
  } = params;

  const fieldErrors: AddLoanFieldErrors = {};

  if (activeEmployeesCount === 0) {
    fieldErrors.empId = 'មិនទាន់មានបុគ្គលិកសកម្ម (Active) នៅក្នុងប្រព័ន្ធសម្រាប់កត់ត្រាការខ្ចីប្រាក់ទេ។';
  } else if (!addEmpId) {
    fieldErrors.empId = 'សូមជ្រើសរើសបុគ្គលិក។';
  } else if (!selectedAddEmployee) {
    fieldErrors.empId = 'បុគ្គលិកដែលបានជ្រើសរើសមិនត្រឹមត្រូវ ឬឈប់ធ្វើការហើយ។';
  }

  const rawPrincipal = Number(addPrincipalStr);
  const principal = Number.isFinite(rawPrincipal) ? Math.round(rawPrincipal) : 0;
  if (!addPrincipalStr.trim()) {
    fieldErrors.principal = 'សូមបញ្ចូលចំនួនប្រាក់ដែលបានខ្ចី។';
  } else if (!Number.isFinite(rawPrincipal) || principal <= 0) {
    fieldErrors.principal = 'ចំនួនប្រាក់ដែលបានខ្ចីត្រូវតែជាលេខធំជាង ០ ៛។';
  } else if (principal > 1_000_000_000) {
    fieldErrors.principal = 'ចំនួនប្រាក់ខ្ចីមិនអាចលើសពី ១,០០០,០០០,០០០ ៛ បានទេ។';
  }

  if (!addLoanDate || !isValidCalendarDate(addLoanDate)) {
    fieldErrors.loanDate = 'សូមជ្រើសរើសកាលបរិច្ឆេទខ្ចីប្រាក់ឱ្យបានត្រឹមត្រូវ។';
  }

  const rawMonths = Number(addMonthsStr);
  const months = Number.isFinite(rawMonths) ? rawMonths : NaN;
  if (!addMonthsStr.trim()) {
    fieldErrors.months = 'សូមបញ្ចូលរយៈពេលសង (ខែ)។';
  } else if (!Number.isInteger(months) || months < 1 || months > 120) {
    fieldErrors.months = 'រយៈពេលសងត្រូវតែជាចំនួនខែពេញ ចន្លោះពី ១ ដល់ ១២០ ខែ។';
  }

  const rawMonthly = Number(addMonthlyStr);
  const monthly = Number.isFinite(rawMonthly) ? Math.round(rawMonthly) : 0;
  if (!addMonthlyStr.trim()) {
    fieldErrors.monthly = 'សូមបញ្ចូលប្រាក់ត្រូវកាត់ក្នុង ១ ខែ។';
  } else if (!Number.isFinite(rawMonthly) || monthly <= 0) {
    fieldErrors.monthly = 'ប្រាក់កាត់ក្នុង ១ ខែ ត្រូវតែជាលេខធំជាង ០ ៛។';
  } else if (principal > 0 && monthly > principal) {
    fieldErrors.monthly = `ប្រាក់កាត់ក្នុង ១ ខែ មិនអាចធំជាងប្រាក់ខ្ចីសរុប (${formatMoney(principal)}) បានទេ។`;
  }

  const isStartMonthValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(addStartMonth);
  if (!addStartMonth || !isStartMonthValid) {
    fieldErrors.startMonth = 'សូមជ្រើសរើសខែចាប់ផ្តើមកាត់ប្រាក់ឱ្យបានត្រឹមត្រូវ។';
  } else if (isValidCalendarDate(addLoanDate) && addStartMonth < addLoanDate.slice(0, 7)) {
    fieldErrors.startMonth = `ខែចាប់ផ្តើមកាត់ប្រាក់ មិនអាចមុនខែខ្ចីប្រាក់ (${addLoanDate.slice(0, 7)}) បានទេ។`;
  }

  if (addNote.trim().length > 300) {
    fieldErrors.note = 'កំណត់ចំណាំមិនអាចលើសពី ៣០០ តួអក្សរបានទេ។';
  }

  return { fieldErrors, principal, months, monthly };
}

export function validateEditLoanInput(params: {
  remainingBalance: number;
  editMonthlyStr: string;
  editMonthsStr: string;
  editStartMonth: string;
  editNote: string;
}): {
  errors: EditLoanFieldErrors;
  monthly: number;
  months: number;
} {
  const { remainingBalance, editMonthlyStr, editMonthsStr, editStartMonth, editNote } = params;
  const errors: EditLoanFieldErrors = {};

  const rawMonthly = Number(editMonthlyStr);
  const monthly = Number.isFinite(rawMonthly) ? Math.round(rawMonthly) : 0;
  if (!editMonthlyStr.trim() || !Number.isFinite(rawMonthly) || monthly <= 0) {
    errors.monthly = 'ប្រាក់ត្រូវកាត់ប្រចាំខែត្រូវតែធំជាង ០ ៛។';
  } else if (monthly > remainingBalance) {
    errors.monthly = `មិនអាចកាត់លើសពីសមតុល្យនៅសល់ (${formatMoney(remainingBalance)}) បានទេ។`;
  }

  const rawMonths = Number(editMonthsStr);
  const months = Number.isFinite(rawMonths) ? Math.floor(rawMonths) : 0;
  if (!editMonthsStr.trim() || !Number.isInteger(rawMonths) || months < 1 || months > 120) {
    errors.months = 'រយៈពេលនៅសល់ត្រូវតែចន្លោះពី ១ ដល់ ១២០ ខែ។';
  }

  if (!editStartMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(editStartMonth)) {
    errors.startMonth = 'សូមជ្រើសរើសខែចាប់ផ្តើមកាត់ឱ្យបានត្រឹមត្រូវ។';
  }

  if (editNote.trim().length > 300) {
    errors.note = 'កំណត់ចំណាំមិនអាចលើសពី ៣០០ តួអក្សរបានទេ។';
  }

  return { errors, monthly, months };
}

export function validateRepayLoanInput(params: {
  remainingBalance: number;
  repayAmountStr: string;
  repayNote: string;
}): {
  errors: RepayLoanFieldErrors;
  amount: number;
} {
  const { remainingBalance, repayAmountStr, repayNote } = params;
  const errors: RepayLoanFieldErrors = {};
  const rawAmt = Number(repayAmountStr);
  const amount = Number.isFinite(rawAmt) ? Math.round(rawAmt) : 0;

  if (!repayAmountStr.trim() || !Number.isFinite(rawAmt) || amount <= 0) {
    errors.amount = 'ចំនួនប្រាក់សងត្រូវតែធំជាង ០ ៛។';
  } else if (amount > remainingBalance) {
    errors.amount = `មិនអាចបញ្ចូលលើសពីសមតុល្យនៅសល់ (${formatMoney(remainingBalance)}) បានទេ។`;
  }

  if (repayNote.trim().length > 300) {
    errors.note = 'កំណត់ចំណាំមិនអាចលើសពី ៣០០ តួអក្សរបានទេ។';
  }

  return { errors, amount };
}
