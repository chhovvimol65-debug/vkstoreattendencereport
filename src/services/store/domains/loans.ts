import type {
  EmployeeLoan,
  EmployeeLoanStatus,
  LoanRepayment,
  PayrollItem,
} from '../../../types';
import {
  canUserDo,
  canUserView,
  formatMoney,
  getTodayDateString,
} from '../../../utils/helpers';
import {
  allocateLoanRepaymentAmount,
  calculateMonthlyInstallmentKHR,
  calculateRepaymentMonths,
} from '../../employeeLoans';
import { isMissingTableError } from '../helpers';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function applyLoanDeductionSettlement(
  ctx: StoreContext,
  items: PayrollItem[],
  recorderId: string,
  recordedAtIso: string
): { updatedLoans: EmployeeLoan[]; newRepayments: LoanRepayment[] } {
  const allUpdatedLoans: EmployeeLoan[] = [];
  const allNewRepayments: LoanRepayment[] = [];
  let workingLoans = [...ctx.state.employeeLoans];
  let workingRepayments = [...ctx.state.loanRepayments];

  for (const item of items) {
    const deduct = Math.max(0, Math.round(Number(item.loan_deduction) || 0));
    if (deduct <= 0) continue;

    const allocation = allocateLoanRepaymentAmount({
      loans: workingLoans,
      repayments: workingRepayments,
      empId: item.emp_id,
      monthYear: item.month_year,
      payrollId: item.payroll_id,
      totalDeductionAmount: deduct,
      recordedBy: recorderId,
      recordedAt: recordedAtIso,
      makeRepaymentId: () =>
        `REP-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`,
    });

    if (allocation.updatedLoans.length > 0) {
      const updatedMap = new Map(allocation.updatedLoans.map((u) => [u.loan_id, u]));
      workingLoans = workingLoans.map((l) => updatedMap.get(l.loan_id) || l);
      allUpdatedLoans.push(...allocation.updatedLoans);
    }
    if (allocation.newRepayments.length > 0) {
      workingRepayments = [...allocation.newRepayments, ...workingRepayments];
      allNewRepayments.push(...allocation.newRepayments);
    }
  }

  if (allUpdatedLoans.length > 0) {
    ctx.state.employeeLoans = workingLoans;
    saveToStorage('employee_loans', ctx.state.employeeLoans);
  }
  if (allNewRepayments.length > 0) {
    ctx.state.loanRepayments = workingRepayments;
    saveToStorage('loan_repayments', ctx.state.loanRepayments);
  }

  return {
    updatedLoans: allUpdatedLoans,
    newRepayments: allNewRepayments,
  };
}

export async function persistLoanSettlementToSupabase(
  ctx: StoreContext,
  settlement: {
    updatedLoans: EmployeeLoan[];
    newRepayments: LoanRepayment[];
  }
): Promise<void> {
  if (settlement.updatedLoans.length === 0 && settlement.newRepayments.length === 0) return;

  const actorEmp = ctx.state.currentUser?.employee;
  const actorCredential = ctx.getActorCredential();

  for (const loan of settlement.updatedLoans) {
    const updatePayload = {
      loan_id: loan.loan_id,
      paid_amount: loan.paid_amount,
      remaining_balance: loan.remaining_balance,
      status: loan.status,
      updated_at: loan.updated_at || new Date().toISOString(),
    };
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_loan', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: actorCredential,
        p_action: 'update_loan',
        p_payload: updatePayload,
      });
      if (rpcRes.ok) continue;
      if (rpcRes.missingTable) {
        ctx.state.loansSchemaMissing = true;
        ctx.notify();
        continue;
      }
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('employee_loans', rpcRes.message);
        continue;
      }
    }

    const res = await ctx.updateRowResilient(
      'employee_loans',
      { loan_id: loan.loan_id },
      {
        paid_amount: loan.paid_amount,
        remaining_balance: loan.remaining_balance,
        status: loan.status,
        updated_at: updatePayload.updated_at,
      },
      undefined,
      { ignoreMissingTable: true }
    );
    if (res.error && isMissingTableError(res.error)) {
      ctx.state.loansSchemaMissing = true;
    }
  }

  for (const rep of settlement.newRepayments) {
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_loan', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: actorCredential,
        p_action: 'insert_repayment',
        p_payload: { ...rep },
      });
      if (rpcRes.ok) continue;
      if (rpcRes.missingTable) {
        ctx.state.loansSchemaMissing = true;
        ctx.notify();
        continue;
      }
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('loan_repayments', rpcRes.message);
        continue;
      }
    }

    const res = await ctx.insertRowResilient(
      'loan_repayments',
      { ...rep },
      undefined,
      { ignoreMissingTable: true }
    );
    if (res.error && isMissingTableError(res.error)) {
      ctx.state.loansSchemaMissing = true;
    }
  }
}

export function getEmployeeLoans(ctx: StoreContext): EmployeeLoan[] {
  const actor = ctx.state.currentUser?.employee;
  if (!actor) return [];
  const canViewAll = canUserDo(actor, 'loans_manage') || canUserView(actor, 'payroll');
  const source = canViewAll
    ? ctx.state.employeeLoans
    : ctx.state.employeeLoans.filter((l) => l.emp_id === actor.emp_id);
  return source.map((l) => ({ ...l }));
}

export function getLoanRepayments(ctx: StoreContext): LoanRepayment[] {
  const actor = ctx.state.currentUser?.employee;
  if (!actor) return [];
  const canViewAll = canUserDo(actor, 'loans_manage') || canUserView(actor, 'payroll');
  const source = canViewAll
    ? ctx.state.loanRepayments
    : ctx.state.loanRepayments.filter((r) => r.emp_id === actor.emp_id);
  return source.map((r) => ({ ...r }));
}

export function createEmployeeLoan(
  ctx: StoreContext,
  input: {
    emp_id: string;
    principal_amount: number;
    loan_date: string;
    start_month: string;
    monthly_deduction?: number;
    repayment_months?: number;
    note?: string;
  }
): EmployeeLoan {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'loans_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកត់ត្រាការខ្ចីប្រាក់របស់បុគ្គលិកទេ។');
  }

  const emp = ctx.state.employees.find((e) => e.emp_id === input.emp_id);
  if (!emp) {
    throw new Error('រកមិនឃើញបុគ្គលិកដែលបានជ្រើសរើសទេ។');
  }

  const principal = Math.round(Number(input.principal_amount) || 0);
  if (!Number.isFinite(principal) || principal <= 0) {
    throw new Error('ចំនួនប្រាក់ដែលបានខ្ចីត្រូវតែធំជាង ០ ៛។');
  }

  const monthsInput = Math.floor(Number(input.repayment_months) || 0);
  const monthlyInput = Math.round(Number(input.monthly_deduction) || 0);

  const monthlyDeduction =
    monthlyInput > 0
      ? Math.min(principal, monthlyInput)
      : calculateMonthlyInstallmentKHR(principal, Math.max(1, monthsInput || 1));

  const repaymentMonths =
    monthsInput > 0
      ? monthsInput
      : calculateRepaymentMonths(principal, monthlyDeduction);

  const loanDate = (input.loan_date || getTodayDateString()).slice(0, 10);
  const startMonth = (input.start_month || loanDate.slice(0, 7)).slice(0, 7);
  const nowIso = new Date().toISOString();
  const loanCode = `LN-${startMonth.replace('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;

  const record: EmployeeLoan = {
    id: loanCode,
    loan_id: loanCode,
    emp_id: emp.emp_id,
    emp_name: emp.name,
    department: emp.department || 'ទូទៅ',
    principal_amount: principal,
    loan_date: loanDate,
    start_month: startMonth,
    monthly_deduction: monthlyDeduction,
    repayment_months: repaymentMonths,
    paid_amount: 0,
    remaining_balance: principal,
    status: 'Active',
    note: input.note?.trim() || null,
    created_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
    created_at: nowIso,
    updated_at: nowIso,
  };

  ctx.state.employeeLoans = [record, ...ctx.state.employeeLoans];
  saveToStorage('employee_loans', ctx.state.employeeLoans);
  ctx.addAudit(
    'CREATE_EMPLOYEE_LOAN',
    record.loan_id,
    `កត់ត្រាការខ្ចីប្រាក់ ${emp.name} (${emp.emp_id}) ចំនួន ${formatMoney(principal)} · កាត់ ${formatMoney(monthlyDeduction)}/ខែ (${repaymentMonths} ខែ)`
  );
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_loan', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'create_loan',
        p_payload: { ...record },
      });
      if (rpcRes.ok) return;
      if (rpcRes.missingTable) {
        ctx.state.loansSchemaMissing = true;
        ctx.notify();
        return;
      }
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('employee_loans', rpcRes.message);
        return;
      }
    }

    const res = await ctx.insertRowResilient(
      'employee_loans',
      { ...record },
      undefined,
      { ignoreMissingTable: true }
    );
    if (res.error && isMissingTableError(res.error)) {
      ctx.state.loansSchemaMissing = true;
      ctx.notify();
    }
  })();

  return record;
}

export function updateEmployeeLoan(
  ctx: StoreContext,
  loanId: string,
  updates: {
    monthly_deduction?: number;
    repayment_months?: number;
    start_month?: string;
    note?: string;
  }
): EmployeeLoan {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'loans_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែព័ត៌មានប្រាក់កម្ចីទេ។');
  }

  const index = ctx.state.employeeLoans.findIndex(
    (l) => l.loan_id === loanId || l.id === loanId
  );
  if (index === -1) throw new Error('រកមិនឃើញកំណត់ត្រាប្រាក់កម្ចីនេះទេ។');

  const existing = ctx.state.employeeLoans[index];
  if (existing.status === 'Paid' && existing.remaining_balance <= 0) {
    throw new Error('ប្រាក់កម្ចីនេះបានសងរួចរាល់ហើយ មិនអាចកែប្រែការកាត់ប្រចាំខែបានទេ។');
  }

  const nextMonthly =
    updates.monthly_deduction !== undefined
      ? Math.max(0, Math.min(existing.remaining_balance, Math.round(Number(updates.monthly_deduction) || 0)))
      : existing.monthly_deduction;

  const nextMonths =
    updates.repayment_months !== undefined && updates.repayment_months > 0
      ? Math.floor(updates.repayment_months)
      : nextMonthly > 0
        ? calculateRepaymentMonths(existing.remaining_balance, nextMonthly)
        : existing.repayment_months;

  const nowIso = new Date().toISOString();
  const updated: EmployeeLoan = {
    ...existing,
    monthly_deduction: nextMonthly,
    repayment_months: nextMonths,
    start_month: updates.start_month ? updates.start_month.slice(0, 7) : existing.start_month,
    note: updates.note !== undefined ? updates.note.trim() || null : existing.note,
    updated_at: nowIso,
  };

  ctx.state.employeeLoans[index] = updated;
  saveToStorage('employee_loans', ctx.state.employeeLoans);
  ctx.addAudit(
    'UPDATE_EMPLOYEE_LOAN',
    updated.loan_id,
    `កែប្រែលក្ខខណ្ឌកម្ចី ${updated.emp_name}: កាត់ ${formatMoney(updated.monthly_deduction)}/ខែ`
  );
  ctx.notify();

  void (async () => {
    const updatePayload = {
      loan_id: updated.loan_id,
      monthly_deduction: updated.monthly_deduction,
      repayment_months: updated.repayment_months,
      start_month: updated.start_month,
      note: updated.note,
      updated_at: nowIso,
    };
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_loan', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'update_loan',
        p_payload: updatePayload,
      });
      if (rpcRes.ok) return;
      if (rpcRes.missingTable) {
        ctx.state.loansSchemaMissing = true;
        ctx.notify();
        return;
      }
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('employee_loans', rpcRes.message);
        return;
      }
    }

    await ctx.updateRowResilient(
      'employee_loans',
      { loan_id: updated.loan_id },
      {
        monthly_deduction: updated.monthly_deduction,
        repayment_months: updated.repayment_months,
        start_month: updated.start_month,
        note: updated.note,
        updated_at: nowIso,
      },
      undefined,
      { ignoreMissingTable: true }
    );
  })();

  return updated;
}

export function setEmployeeLoanStatus(
  ctx: StoreContext,
  loanId: string,
  nextStatus: 'Active' | 'Paused'
): EmployeeLoan {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'loans_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិផ្លាស់ប្តូរស្ថានភាពកម្ចីទេ។');
  }

  const index = ctx.state.employeeLoans.findIndex(
    (l) => l.loan_id === loanId || l.id === loanId
  );
  if (index === -1) throw new Error('រកមិនឃើញកំណត់ត្រាប្រាក់កម្ចីនេះទេ។');

  const existing = ctx.state.employeeLoans[index];
  if (existing.remaining_balance <= 0 || existing.status === 'Paid') {
    throw new Error('កម្ចីនេះត្រូវបានសងគ្រប់ចំនួនរួចហើយ។');
  }

  const nowIso = new Date().toISOString();
  const updated: EmployeeLoan = {
    ...existing,
    status: nextStatus,
    updated_at: nowIso,
  };

  ctx.state.employeeLoans[index] = updated;
  saveToStorage('employee_loans', ctx.state.employeeLoans);
  ctx.addAudit(
    nextStatus === 'Paused' ? 'PAUSE_EMPLOYEE_LOAN' : 'RESUME_EMPLOYEE_LOAN',
    updated.loan_id,
    `${nextStatus === 'Paused' ? 'ផ្អាក' : 'បើកបន្ត'}ការកាត់ប្រាក់កម្ចី ${updated.emp_name}`
  );
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_loan', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'update_loan',
        p_payload: {
          loan_id: updated.loan_id,
          status: updated.status,
          updated_at: nowIso,
        },
      });
      if (rpcRes.ok) return;
      if (rpcRes.missingTable) {
        ctx.state.loansSchemaMissing = true;
        ctx.notify();
        return;
      }
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('employee_loans', rpcRes.message);
        return;
      }
    }

    await ctx.updateRowResilient(
      'employee_loans',
      { loan_id: updated.loan_id },
      { status: updated.status, updated_at: nowIso },
      undefined,
      { ignoreMissingTable: true }
    );
  })();

  return updated;
}

export function recordManualLoanRepayment(
  ctx: StoreContext,
  input: {
    loan_id: string;
    amount: number;
    note?: string;
  }
): { loan: EmployeeLoan; repayment: LoanRepayment } {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'loans_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកត់ត្រាការសងប្រាក់កម្ចីទេ។');
  }

  const index = ctx.state.employeeLoans.findIndex(
    (l) => l.loan_id === input.loan_id || l.id === input.loan_id
  );
  if (index === -1) throw new Error('រកមិនឃើញកំណត់ត្រាប្រាក់កម្ចីនេះទេ។');

  const existing = ctx.state.employeeLoans[index];
  if (existing.remaining_balance <= 0 || existing.status === 'Paid') {
    throw new Error('កម្ចីនេះត្រូវបានសងគ្រប់ចំនួនរួចហើយ។');
  }

  const rawAmount = Math.round(Number(input.amount) || 0);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    throw new Error('ចំនួនប្រាក់សងត្រូវតែធំជាង ០ ៛។');
  }
  if (rawAmount > existing.remaining_balance) {
    throw new Error(
      `មិនអាចកត់ត្រាសងលើសពីសមតុល្យនៅសល់ (${formatMoney(existing.remaining_balance)}) បានទេ។`
    );
  }

  const nowIso = new Date().toISOString();
  const balanceBefore = existing.remaining_balance;
  const balanceAfter = Math.max(0, balanceBefore - rawAmount);
  const nextPaid = Math.min(existing.principal_amount, existing.paid_amount + rawAmount);
  const nextStatus: EmployeeLoanStatus = balanceAfter <= 0 ? 'Paid' : existing.status;

  const updatedLoan: EmployeeLoan = {
    ...existing,
    paid_amount: nextPaid,
    remaining_balance: balanceAfter,
    status: nextStatus,
    updated_at: nowIso,
  };

  const repId = `REP-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const repayment: LoanRepayment = {
    id: repId,
    repayment_id: repId,
    loan_id: existing.loan_id,
    emp_id: existing.emp_id,
    payroll_id: null,
    month_year: nowIso.slice(0, 7),
    amount: rawAmount,
    balance_before: balanceBefore,
    balance_after: balanceAfter,
    payment_type: 'manual_payment',
    note: input.note?.trim() || 'សងសាច់ប្រាក់ផ្ទាល់',
    recorded_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
    recorded_at: nowIso,
  };

  ctx.state.employeeLoans[index] = updatedLoan;
  ctx.state.loanRepayments = [repayment, ...ctx.state.loanRepayments];
  saveToStorage('employee_loans', ctx.state.employeeLoans);
  saveToStorage('loan_repayments', ctx.state.loanRepayments);

  ctx.addAudit(
    'MANUAL_LOAN_REPAYMENT',
    updatedLoan.loan_id,
    `កត់ត្រាសងប្រាក់ផ្ទាល់ ${updatedLoan.emp_name} ចំនួន ${formatMoney(rawAmount)} (នៅសល់ ${formatMoney(balanceAfter)})`
  );
  ctx.notify();

  void persistLoanSettlementToSupabase(ctx, {
    updatedLoans: [updatedLoan],
    newRepayments: [repayment],
  });

  return { loan: updatedLoan, repayment };
}
