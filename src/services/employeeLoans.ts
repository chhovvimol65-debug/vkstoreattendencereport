import { EmployeeLoan, LoanRepayment } from '../types';

export function calculateMonthlyInstallmentKHR(
  principalAmount: number,
  repaymentMonths: number
): number {
  const safePrincipal = Math.max(0, Math.round(Number(principalAmount) || 0));
  const safeMonths = Math.max(1, Math.floor(Number(repaymentMonths) || 1));
  if (safePrincipal <= 0) return 0;
  // Round up to nearest 100 KHR (matching payrollFormula convention) so final month never exceeds balance
  const raw = safePrincipal / safeMonths;
  return Math.min(safePrincipal, Math.ceil((raw - 1e-4) / 100) * 100);
}

export function calculateRepaymentMonths(
  principalAmount: number,
  monthlyDeduction: number
): number {
  const safePrincipal = Math.max(0, Number(principalAmount) || 0);
  const safeMonthly = Math.max(0, Number(monthlyDeduction) || 0);
  if (safePrincipal <= 0 || safeMonthly <= 0) return 1;
  return Math.max(1, Math.ceil(safePrincipal / safeMonthly));
}

export function getEligibleActiveLoansForMonth(
  loans: EmployeeLoan[],
  repayments: LoanRepayment[],
  empId: string,
  monthYear: string
): EmployeeLoan[] {
  const alreadyDeductedLoanIds = new Set(
    repayments
      .filter(
        (r) =>
          r.emp_id === empId &&
          r.payment_type === 'payroll_deduction' &&
          r.month_year === monthYear
      )
      .map((r) => r.loan_id)
  );

  return loans
    .filter(
      (loan) =>
        loan.emp_id === empId &&
        loan.status === 'Active' &&
        (Number(loan.remaining_balance) || 0) > 0 &&
        (!loan.start_month || loan.start_month <= monthYear) &&
        !alreadyDeductedLoanIds.has(loan.loan_id)
    )
    .sort((a, b) => {
      const dateCmp = (a.loan_date || '').localeCompare(b.loan_date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });
}

export interface ComputedPayrollLoanDeduction {
  scheduledAmount: number;
  appliedAmount: number;
  cappedBySalary: boolean;
  totalRemainingBalance: number;
  eligibleLoanIds: string[];
}

export function computePayrollLoanDeductionForEmployee(params: {
  loans: EmployeeLoan[];
  repayments: LoanRepayment[];
  empId: string;
  monthYear: string;
  availableNetBeforeLoan: number;
}): ComputedPayrollLoanDeduction {
  const eligible = getEligibleActiveLoansForMonth(
    params.loans,
    params.repayments,
    params.empId,
    params.monthYear
  );

  let scheduledAmount = 0;
  let totalRemainingBalance = 0;

  for (const loan of eligible) {
    const rem = Math.max(0, Math.round(Number(loan.remaining_balance) || 0));
    const monthly = Math.max(0, Math.round(Number(loan.monthly_deduction) || 0));
    totalRemainingBalance += rem;
    scheduledAmount += Math.min(monthly, rem);
  }

  const maxPayable = Math.max(0, Math.round(Number(params.availableNetBeforeLoan) || 0));
  const appliedAmount = Math.min(scheduledAmount, totalRemainingBalance, maxPayable);

  return {
    scheduledAmount,
    appliedAmount,
    cappedBySalary: appliedAmount < scheduledAmount,
    totalRemainingBalance,
    eligibleLoanIds: eligible.map((l) => l.loan_id),
  };
}

export interface AllocatedLoanRepaymentResult {
  updatedLoans: EmployeeLoan[];
  newRepayments: LoanRepayment[];
  totalAllocated: number;
}

export function allocateLoanRepaymentAmount(params: {
  loans: EmployeeLoan[];
  repayments: LoanRepayment[];
  empId: string;
  monthYear: string;
  payrollId: string;
  totalDeductionAmount: number;
  recordedBy: string;
  recordedAt?: string;
  makeRepaymentId: () => string;
}): AllocatedLoanRepaymentResult {
  let remainingToAllocate = Math.max(0, Math.round(Number(params.totalDeductionAmount) || 0));
  if (remainingToAllocate <= 0) {
    return { updatedLoans: [], newRepayments: [], totalAllocated: 0 };
  }

  // Guard against duplicate repayment for the exact same payroll_id or (loan_id, month_year)
  const existingForPayroll = new Set(
    params.repayments
      .filter(
        (r) =>
          r.payment_type === 'payroll_deduction' &&
          ((params.payrollId && r.payroll_id === params.payrollId) ||
            (params.monthYear && r.month_year === params.monthYear && r.emp_id === params.empId))
      )
      .map((r) => r.loan_id)
  );

  const candidateLoans = params.loans
    .filter(
      (loan) =>
        loan.emp_id === params.empId &&
        loan.status === 'Active' &&
        (Number(loan.remaining_balance) || 0) > 0 &&
        !existingForPayroll.has(loan.loan_id)
    )
    .sort((a, b) => {
      const dateCmp = (a.loan_date || '').localeCompare(b.loan_date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.created_at || '').localeCompare(b.created_at || '');
    });

  const nowIso = params.recordedAt || new Date().toISOString();
  const updatedLoans: EmployeeLoan[] = [];
  const newRepayments: LoanRepayment[] = [];
  let totalAllocated = 0;

  // Pass 1: allocate up to each loan's scheduled monthly deduction first
  // Pass 2: if Admin manually increased loan_deduction on Draft, apply remainder across active loan balances
  const allocatedPerLoan = new Map<string, number>();

  for (const loan of candidateLoans) {
    if (remainingToAllocate <= 0) break;
    const rem = Math.max(0, Math.round(Number(loan.remaining_balance) || 0));
    const monthly = Math.max(0, Math.round(Number(loan.monthly_deduction) || 0));
    const firstSlice = Math.min(remainingToAllocate, monthly > 0 ? monthly : rem, rem);
    if (firstSlice > 0) {
      allocatedPerLoan.set(loan.loan_id, firstSlice);
      remainingToAllocate -= firstSlice;
    }
  }

  if (remainingToAllocate > 0) {
    for (const loan of candidateLoans) {
      if (remainingToAllocate <= 0) break;
      const rem = Math.max(0, Math.round(Number(loan.remaining_balance) || 0));
      const already = allocatedPerLoan.get(loan.loan_id) || 0;
      const headroom = Math.max(0, rem - already);
      const extraSlice = Math.min(remainingToAllocate, headroom);
      if (extraSlice > 0) {
        allocatedPerLoan.set(loan.loan_id, already + extraSlice);
        remainingToAllocate -= extraSlice;
      }
    }
  }

  for (const loan of candidateLoans) {
    const deductAmount = allocatedPerLoan.get(loan.loan_id) || 0;
    if (deductAmount <= 0) continue;

    const balanceBefore = Math.max(0, Math.round(Number(loan.remaining_balance) || 0));
    const balanceAfter = Math.max(0, balanceBefore - deductAmount);
    const nextPaid = Math.min(
      Math.round(Number(loan.principal_amount) || 0),
      Math.round(Number(loan.paid_amount) || 0) + deductAmount
    );
    const nextStatus = balanceAfter <= 0 ? 'Paid' : loan.status;

    updatedLoans.push({
      ...loan,
      paid_amount: nextPaid,
      remaining_balance: balanceAfter,
      status: nextStatus,
      updated_at: nowIso,
    });

    const repaymentUid = params.makeRepaymentId();
    newRepayments.push({
      id: repaymentUid,
      repayment_id: repaymentUid,
      loan_id: loan.loan_id,
      emp_id: loan.emp_id,
      payroll_id: params.payrollId,
      month_year: params.monthYear,
      amount: deductAmount,
      balance_before: balanceBefore,
      balance_after: balanceAfter,
      payment_type: 'payroll_deduction',
      note: `កាត់តាមប្រាក់ខែប្រចាំខែ ${params.monthYear}`,
      recorded_by: params.recordedBy,
      recorded_at: nowIso,
    });

    totalAllocated += deductAmount;
  }

  return { updatedLoans, newRepayments, totalAllocated };
}

export interface EmployeeLoanSummary {
  totalBorrowed: number;
  totalRepaid: number;
  totalRemaining: number;
  nextMonthDeduction: number;
  activeCount: number;
  paidCount: number;
  pausedCount: number;
  loans: EmployeeLoan[];
  repayments: LoanRepayment[];
}

export function summarizeEmployeeLoans(
  loans: EmployeeLoan[],
  repayments: LoanRepayment[],
  empId: string,
  upcomingMonthYear?: string
): EmployeeLoanSummary {
  const empLoans = loans
    .filter((l) => l.emp_id === empId)
    .sort((a, b) => {
      const rank = (s: EmployeeLoan['status']) => (s === 'Active' ? 0 : s === 'Paused' ? 1 : 2);
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return (b.loan_date || '').localeCompare(a.loan_date || '');
    });

  const empRepayments = repayments
    .filter((r) => r.emp_id === empId)
    .sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));

  const deductedThisMonth = new Set(
    upcomingMonthYear
      ? empRepayments
          .filter(
            (r) =>
              r.payment_type === 'payroll_deduction' &&
              r.month_year === upcomingMonthYear
          )
          .map((r) => r.loan_id)
      : []
  );

  let totalBorrowed = 0;
  let totalRepaid = 0;
  let totalRemaining = 0;
  let nextMonthDeduction = 0;
  let activeCount = 0;
  let paidCount = 0;
  let pausedCount = 0;

  for (const loan of empLoans) {
    const principal = Math.max(0, Number(loan.principal_amount) || 0);
    const paid = Math.max(0, Number(loan.paid_amount) || 0);
    const rem = Math.max(0, Number(loan.remaining_balance) || 0);
    const monthly = Math.max(0, Number(loan.monthly_deduction) || 0);

    totalBorrowed += principal;
    totalRepaid += paid;
    totalRemaining += rem;

    if (loan.status === 'Active') {
      activeCount += 1;
      if (
        rem > 0 &&
        (!upcomingMonthYear ||
          ((!loan.start_month || loan.start_month <= upcomingMonthYear) &&
            !deductedThisMonth.has(loan.loan_id)))
      ) {
        nextMonthDeduction += Math.min(monthly, rem);
      }
    } else if (loan.status === 'Paid') {
      paidCount += 1;
    } else if (loan.status === 'Paused') {
      pausedCount += 1;
    }
  }

  return {
    totalBorrowed,
    totalRepaid,
    totalRemaining,
    nextMonthDeduction,
    activeCount,
    paidCount,
    pausedCount,
    loans: empLoans,
    repayments: empRepayments,
  };
}
