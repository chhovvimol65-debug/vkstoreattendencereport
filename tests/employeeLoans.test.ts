import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateLoanRepaymentAmount,
  calculateMonthlyInstallmentKHR,
  computePayrollLoanDeductionForEmployee,
} from '../src/services/employeeLoans.ts';
import type { EmployeeLoan, LoanRepayment } from '../src/types/index.ts';

function makeLoan(
  overrides: Partial<EmployeeLoan> & { loan_id: string }
): EmployeeLoan {
  return {
    id: overrides.loan_id,
    emp_id: 'EMP001',
    emp_name: 'Sokha',
    department: 'Sales',
    principal_amount: 400_000,
    loan_date: '2026-10-01',
    start_month: '2026-11',
    monthly_deduction: 100_000,
    repayment_months: 4,
    paid_amount: 0,
    remaining_balance: 400_000,
    status: 'Active',
    created_at: '2026-10-01T08:00:00Z',
    ...overrides,
  };
}

test('calculateMonthlyInstallmentKHR rounds up to 100 KHR without exceeding principal', () => {
  assert.equal(calculateMonthlyInstallmentKHR(100_000, 3), 33_400);
  assert.equal(calculateMonthlyInstallmentKHR(400_000, 4), 100_000);
  assert.equal(calculateMonthlyInstallmentKHR(0, 4), 0);
});

test('computePayrollLoanDeductionForEmployee caps deduction at available net salary and respects start_month', () => {
  const loans: EmployeeLoan[] = [
    makeLoan({ loan_id: 'LN-1', monthly_deduction: 150_000, remaining_balance: 300_000 }),
    makeLoan({ loan_id: 'LN-2', start_month: '2026-12', monthly_deduction: 100_000, remaining_balance: 200_000 }),
  ];

  // LN-2 has start_month 2026-12, so only LN-1 is eligible in 2026-11
  const normal = computePayrollLoanDeductionForEmployee({
    loans,
    repayments: [],
    empId: 'EMP001',
    monthYear: '2026-11',
    availableNetBeforeLoan: 800_000,
  });
  assert.equal(normal.scheduledAmount, 150_000);
  assert.equal(normal.appliedAmount, 150_000);
  assert.equal(normal.cappedBySalary, false);
  assert.deepEqual(normal.eligibleLoanIds, ['LN-1']);

  // Low net salary caps loan deduction cleanly at availableNetBeforeLoan
  const capped = computePayrollLoanDeductionForEmployee({
    loans,
    repayments: [],
    empId: 'EMP001',
    monthYear: '2026-11',
    availableNetBeforeLoan: 90_000,
  });
  assert.equal(capped.appliedAmount, 90_000);
  assert.equal(capped.cappedBySalary, true);
});

test('allocateLoanRepaymentAmount marks loan Paid when balance hits 0 and prevents duplicate month deduction', () => {
  const loans: EmployeeLoan[] = [
    makeLoan({
      loan_id: 'LN-A',
      principal_amount: 100_000,
      monthly_deduction: 100_000,
      remaining_balance: 100_000,
    }),
  ];

  let seq = 1;
  const firstRun = allocateLoanRepaymentAmount({
    loans,
    repayments: [],
    empId: 'EMP001',
    monthYear: '2026-11',
    payrollId: 'PAY-202611-EMP001',
    totalDeductionAmount: 100_000,
    recordedBy: 'ADMIN',
    recordedAt: '2026-11-30T10:00:00Z',
    makeRepaymentId: () => `REP-${seq++}`,
  });

  assert.equal(firstRun.totalAllocated, 100_000);
  assert.equal(firstRun.updatedLoans[0].remaining_balance, 0);
  assert.equal(firstRun.updatedLoans[0].status, 'Paid');
  assert.equal(firstRun.newRepayments.length, 1);

  // Re-running same payroll/month must not allocate again
  const duplicateRun = allocateLoanRepaymentAmount({
    loans: [makeLoan({ loan_id: 'LN-A', remaining_balance: 50_000 })],
    repayments: firstRun.newRepayments as LoanRepayment[],
    empId: 'EMP001',
    monthYear: '2026-11',
    payrollId: 'PAY-202611-EMP001',
    totalDeductionAmount: 50_000,
    recordedBy: 'ADMIN',
    makeRepaymentId: () => `REP-${seq++}`,
  });
  assert.equal(duplicateRun.totalAllocated, 0);
  assert.equal(duplicateRun.newRepayments.length, 0);
});
