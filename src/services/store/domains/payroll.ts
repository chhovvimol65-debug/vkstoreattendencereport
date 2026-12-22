import type {
  PayrollArchive,
  PayrollFieldChange,
  PayrollItem,
  PayrollModification,
} from '../../../types';
import { canUserDo, formatMoney, generateUid } from '../../../utils/helpers';
import {
  calculateEmployeeLateDeductionSummary,
  calculateEmployeeWorkedDays,
  calculatePayrollBreakdown,
} from '../../../utils/payrollFormula';
import { computePayrollLoanDeductionForEmployee } from '../../employeeLoans';
import { buildPayslipRejectedTelegramMessage } from '../../telegram';
import { supabase } from '../client';
import type { StoreContext } from '../internalTypes';
import { saveToStorage } from '../storage';

export function getPayroll(ctx: StoreContext): PayrollItem[] {
  return [...ctx.state.payroll];
}

export function getPayrollHistory(ctx: StoreContext): PayrollArchive[] {
  return [...ctx.state.payrollHistory];
}

export function getPayrollModifications(ctx: StoreContext): PayrollModification[] {
  return [...ctx.state.payrollModifications];
}

export async function upsertPayrollItemInSupabase(
  ctx: StoreContext,
  item: PayrollItem
): Promise<boolean> {
  const coreRow = {
    payroll_id: item.payroll_id,
    emp_id: item.emp_id,
    month_year: item.month_year,
    from_date: item.from_date,
    to_date: item.to_date,
    days_worked: item.days_worked,
    total_hours: item.total_hours,
    base_salary: item.base_salary,
    calculated_salary: item.calculated_salary,
    allowances: item.allowances,
    ot_pay: item.ot_pay,
    nssf_deduction: item.nssf_deduction,
    tax_deduction: item.tax_deduction,
    loan_deduction: item.loan_deduction,
    other_deductions: item.other_deductions,
    net_salary: item.net_salary,
    status: item.status,
    payment_status: item.payment_status,
    review_status: item.review_status,
  };
  const fullRow = {
    ...coreRow,
    emp_name: item.emp_name,
    department: item.department,
    scan_days: item.scan_days ?? 0,
    paid_leave_days: item.paid_leave_days ?? 0,
    paid_day_off_days: item.paid_day_off_days ?? 0,
    unpaid_day_off_days: item.unpaid_day_off_days ?? 0,
    late_minutes_total: Math.max(0, Math.round(Number(item.late_minutes_total) || 0)),
    late_deduction: Math.max(0, Number(item.late_deduction) || 0),
    sent_to_employee: Boolean(item.sent_to_employee),
    sent_at: item.sent_at ?? null,
    sent_by: item.sent_by ?? null,
    reviewed_at: item.reviewed_at ?? null,
    employee_comment: item.employee_comment ?? null,
  };

  const actorEmp = ctx.state.currentUser?.employee;
  if (actorEmp) {
    const rpcRes = await ctx.callPhase3Rpc('app_write_payroll', {
      p_actor_emp_id: actorEmp.emp_id,
      p_actor_device_id: ctx.getActorCredential(),
      p_action: 'upsert_payroll',
      p_payload: fullRow,
    });
    if (rpcRes.ok) return true;
    if (!rpcRes.missingFn) {
      ctx.reportSupabaseWriteError('payroll', rpcRes.message);
      return false;
    }
  }

  const res = await ctx.updateRowResilient(
    'payroll',
    { payroll_id: item.payroll_id },
    fullRow,
    coreRow
  );
  if (res.error) return false;
  if (!res.error && Array.isArray(res.data) && res.data.length === 0) {
    const ins = await ctx.insertRowResilient('payroll', fullRow, coreRow);
    return !ins.error;
  }
  return true;
}

export function computePayrollNetSalary(fields: {
  calculated_salary: number;
  allowances: number;
  ot_pay: number;
  late_deduction?: number;
  nssf_deduction: number;
  tax_deduction: number;
  loan_deduction: number;
  other_deductions: number;
}): number {
  return Math.max(
    0,
    (Math.max(0, Number(fields.calculated_salary) || 0) +
      Math.max(0, Number(fields.allowances) || 0) +
      Math.max(0, Number(fields.ot_pay) || 0)) -
      (Math.max(0, Number(fields.late_deduction) || 0) +
        Math.max(0, Number(fields.nssf_deduction) || 0) +
        Math.max(0, Number(fields.tax_deduction) || 0) +
        Math.max(0, Number(fields.loan_deduction) || 0) +
        Math.max(0, Number(fields.other_deductions) || 0))
  );
}

export function buildPayrollDraftsPreview(
  ctx: StoreContext,
  monthYear: string,
  fromDate: string,
  toDate: string
): PayrollItem[] {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_generate')) {
    throw new Error('អ្នកមិនមានសិទ្ធិគណនាប្រាក់ខែទេ។');
  }
  const activeEmployees = ctx.state.employees.filter((e) => e.status === 'Active');

  const finalizedEmpIds = new Set(
    ctx.state.payroll
      .filter((p) => p.month_year === monthYear && p.status === 'Finalized')
      .map((p) => p.emp_id)
  );

  const dayOffConfig = ctx.getDayOffConfig();
  const shiftConfig = ctx.getShiftConfig();
  const weeklySchedulesMap = ctx.getEmployeeWeeklySchedules();

  return activeEmployees
    .filter((emp) => !finalizedEmpIds.has(emp.emp_id))
    .map((emp) => {
      const empShiftMode = ctx.getEmployeeShiftMode(emp.emp_id);
      const empWeeklySchedule = weeklySchedulesMap[emp.emp_id] || null;
      const { daysWorked, scanDays, paidLeaveDays, paidDayOffDays, unpaidDayOffDays } =
        calculateEmployeeWorkedDays(
          emp.emp_id,
          fromDate,
          toDate,
          ctx.state.attendance,
          ctx.state.leaves,
          dayOffConfig,
          empShiftMode,
          empWeeklySchedule,
          shiftConfig
        );
      const base = Number(emp.base_salary) || 0;
      const lateSummary = calculateEmployeeLateDeductionSummary({
        empId: emp.emp_id,
        baseSalary: base,
        monthYear,
        fromDate,
        toDate,
        attendance: ctx.state.attendance,
        dayOffConfig,
        shiftMode: empShiftMode,
        weeklySchedule: empWeeklySchedule,
        shiftConfig,
      });
      const effectiveLateDeduction = daysWorked > 0 ? lateSummary.lateDeduction : 0;
      const breakdown = calculatePayrollBreakdown(
        base,
        daysWorked,
        monthYear,
        effectiveLateDeduction
      );
      const availableNetBeforeLoan = Math.max(0, breakdown.netSalary);
      const loanCalc = computePayrollLoanDeductionForEmployee({
        loans: ctx.state.employeeLoans,
        repayments: ctx.state.loanRepayments,
        empId: emp.emp_id,
        monthYear,
        availableNetBeforeLoan,
      });
      const finalNetSalary = Math.max(0, availableNetBeforeLoan - loanCalc.appliedAmount);

      return {
        id: generateUid('PAY_REC'),
        payroll_id: `PAY-${monthYear.replace('-', '')}-${emp.emp_id}`,
        emp_id: emp.emp_id,
        emp_name: emp.name,
        department: emp.department,
        month_year: monthYear,
        from_date: fromDate,
        to_date: toDate,
        days_worked: daysWorked,
        scan_days: scanDays,
        paid_leave_days: paidLeaveDays,
        paid_day_off_days: paidDayOffDays,
        unpaid_day_off_days: unpaidDayOffDays,
        total_hours: Math.round(daysWorked * 8 * 10) / 10,
        base_salary: base,
        calculated_salary: breakdown.calculatedSalary,
        allowances: breakdown.allowances,
        ot_pay: 0, // Late check-out never awards automatic OT pay
        late_minutes_total: lateSummary.lateMinutesTotal,
        late_deduction: effectiveLateDeduction,
        nssf_deduction: breakdown.nssfDeduction,
        tax_deduction: 0,
        loan_deduction: loanCalc.appliedAmount,
        other_deductions: 0,
        net_salary: finalNetSalary,
        status: 'Draft',
        payment_status: 'Pending',
        review_status: 'Pending',
        sent_to_employee: false,
        sent_at: null,
        sent_by: null,
        reviewed_at: null,
        employee_comment: null,
      };
    });
}

export function saveGeneratedPayrollDrafts(
  ctx: StoreContext,
  monthYear: string,
  drafts: PayrollItem[]
): PayrollItem[] {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_generate')) {
    throw new Error('អ្នកមិនមានសិទ្ធិរក្សាទុកបញ្ជីប្រាក់ខែទេ។');
  }

  const finalizedEmpIds = new Set(
    ctx.state.payroll
      .filter((p) => p.month_year === monthYear && p.status === 'Finalized')
      .map((p) => p.emp_id)
  );

  const sanitizedDrafts: PayrollItem[] = drafts
    .filter((d) => d.month_year === monthYear && !finalizedEmpIds.has(d.emp_id))
    .map((d) => {
      const daysWorked = Math.max(0, Number(d.days_worked) || 0);
      const baseSalary = Math.max(0, Number(d.base_salary) || 0);
      const calculatedSalary = Math.max(0, Number(d.calculated_salary) || 0);
      const allowances = Math.max(0, Number(d.allowances) || 0);
      const otPay = Math.max(0, Number(d.ot_pay) || 0);
      const lateMinutesTotal = Math.max(0, Math.round(Number(d.late_minutes_total) || 0));
      const lateDeduction = Math.max(0, Number(d.late_deduction) || 0);
      const nssfDeduction = Math.max(0, Number(d.nssf_deduction) || 0);
      const taxDeduction = Math.max(0, Number(d.tax_deduction) || 0);
      const loanDeduction = Math.max(0, Number(d.loan_deduction) || 0);
      const otherDeductions = Math.max(0, Number(d.other_deductions) || 0);
      const netSalary = computePayrollNetSalary({
        calculated_salary: calculatedSalary,
        allowances,
        ot_pay: otPay,
        late_deduction: lateDeduction,
        nssf_deduction: nssfDeduction,
        tax_deduction: taxDeduction,
        loan_deduction: loanDeduction,
        other_deductions: otherDeductions,
      });

      return {
        ...d,
        days_worked: daysWorked,
        total_hours: Math.round(daysWorked * 8 * 10) / 10,
        base_salary: baseSalary,
        calculated_salary: calculatedSalary,
        allowances,
        ot_pay: otPay,
        late_minutes_total: lateMinutesTotal,
        late_deduction: lateDeduction,
        nssf_deduction: nssfDeduction,
        tax_deduction: taxDeduction,
        loan_deduction: loanDeduction,
        other_deductions: otherDeductions,
        net_salary: netSalary,
        status: 'Draft',
        payment_status: 'Pending',
        review_status: 'Pending',
        sent_to_employee: false,
        sent_at: null,
        sent_by: null,
        reviewed_at: null,
        employee_comment: null,
      };
    });

  ctx.state.payroll = ctx.state.payroll.filter(
    (p) => !(p.month_year === monthYear && p.status === 'Draft')
  );
  ctx.state.payroll = [...sanitizedDrafts, ...ctx.state.payroll];
  saveToStorage('payroll', ctx.state.payroll);
  ctx.addAudit(
    'GENERATE_PAYROLL',
    monthYear,
    `បង្កើត និងរក្សាទុក Payroll Drafts ${sanitizedDrafts.length} នាក់`
  );
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    let deletedViaRpc = false;
    if (actorEmp) {
      const delRpc = await ctx.callPhase3Rpc('app_write_payroll', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'delete_drafts',
        p_payload: { month_year: monthYear },
      });
      if (delRpc.ok) {
        deletedViaRpc = true;
      } else if (!delRpc.missingFn) {
        ctx.reportSupabaseWriteError('payroll', delRpc.message);
        return;
      }
    }

    if (!deletedViaRpc) {
      const { error: delErr } = await supabase
        .from('payroll')
        .delete()
        .eq('month_year', monthYear)
        .eq('status', 'Draft');
      if (delErr) {
        ctx.reportSupabaseWriteError('payroll', delErr.message);
      }
    }

    for (const item of sanitizedDrafts) {
      await upsertPayrollItemInSupabase(ctx, item);
    }
  })();

  return sanitizedDrafts;
}

export function generatePayroll(
  ctx: StoreContext,
  monthYear: string,
  fromDate: string,
  toDate: string
): PayrollItem[] {
  const generated = buildPayrollDraftsPreview(ctx, monthYear, fromDate, toDate);
  return saveGeneratedPayrollDrafts(ctx, monthYear, generated);
}

export function sendPayrollToEmployee(
  ctx: StoreContext,
  id: string,
  senderEmpId?: string
): PayrollItem {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_send')) {
    throw new Error('អ្នកមិនមានសិទ្ធិផ្ញើ Pay Slip ទៅបុគ្គលិកទេ។');
  }
  const index = ctx.state.payroll.findIndex((p) => p.id === id);
  if (index === -1) throw new Error('រកមិនឃើញទិន្នន័យ Payroll នេះទេ');

  const nowIso = new Date().toISOString();
  const updated: PayrollItem = {
    ...ctx.state.payroll[index],
    sent_to_employee: true,
    sent_at: nowIso,
    sent_by: senderEmpId || ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
    review_status: 'Pending',
    reviewed_at: null,
    employee_comment: null,
  };

  ctx.state.payroll[index] = updated;
  saveToStorage('payroll', ctx.state.payroll);
  ctx.addAudit(
    'SEND_PAYSLIP',
    updated.payroll_id,
    `បានផ្ញើ Pay Slip ទៅបុគ្គលិក ${updated.emp_name} (${updated.emp_id})`
  );
  ctx.notify();

  void upsertPayrollItemInSupabase(ctx, updated);

  return updated;
}

export function sendAllPayrollToEmployees(
  ctx: StoreContext,
  monthYear?: string,
  senderEmpId?: string
): number {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_send')) {
    throw new Error('អ្នកមិនមានសិទ្ធិផ្ញើ Pay Slip ទៅបុគ្គលិកទេ។');
  }
  const nowIso = new Date().toISOString();
  const sender = senderEmpId || ctx.state.currentUser?.employee?.emp_id || 'ADMIN';
  let count = 0;
  const updatedItems: PayrollItem[] = [];

  ctx.state.payroll = ctx.state.payroll.map((p) => {
    const matchesMonth = !monthYear || p.month_year === monthYear;
    if (
      matchesMonth &&
      p.status === 'Draft' &&
      (!p.sent_to_employee || p.review_status === 'Rejected')
    ) {
      count++;
      const nextItem: PayrollItem = {
        ...p,
        sent_to_employee: true,
        sent_at: nowIso,
        sent_by: sender,
        review_status: 'Pending',
        reviewed_at: null,
        employee_comment: null,
      };
      updatedItems.push(nextItem);
      return nextItem;
    }
    return p;
  });

  if (count > 0) {
    saveToStorage('payroll', ctx.state.payroll);
    ctx.addAudit(
      'SEND_ALL_PAYSLIPS',
      monthYear || 'ALL',
      `បានផ្ញើ Pay Slip ចំនួន ${count} ទៅបុគ្គលិកពិនិត្យ`
    );
    ctx.notify();

    void (async () => {
      for (const item of updatedItems) {
        await upsertPayrollItemInSupabase(ctx, item);
      }
    })();
  }

  return count;
}

export function reviewPaySlip(
  ctx: StoreContext,
  id: string,
  decision: 'Approved' | 'Rejected',
  empId: string,
  comment?: string
): PayrollItem {
  const index = ctx.state.payroll.findIndex((p) => p.id === id);
  if (index === -1) throw new Error('រកមិនឃើញ Pay Slip នេះទេ');

  const existing = ctx.state.payroll[index];
  if (existing.emp_id !== empId) {
    throw new Error('អ្នកមិនមានសិទ្ធិវាយតម្លៃ Pay Slip របស់បុគ្គលិកផ្សេងទេ');
  }
  if (existing.status === 'Finalized') {
    throw new Error('ប័ណ្ណបើកប្រាក់ខែនេះត្រូវបានបិទបញ្ជីរួចហើយ មិនអាចវាយតម្លៃបានទេ');
  }
  if (existing.review_status === 'Approved' || existing.review_status === 'Rejected') {
    throw new Error('អ្នកបានបញ្ជាក់ការយល់ព្រម ឬបដិសេធលើ Pay Slip នេះរួចហើយ មិនអាចចុចម្តងទៀតបានទេ');
  }

  const nowIso = new Date().toISOString();
  const updated: PayrollItem = {
    ...existing,
    review_status: decision,
    reviewed_at: nowIso,
    employee_comment: comment?.trim() ? comment.trim() : null,
  };

  ctx.state.payroll[index] = updated;
  saveToStorage('payroll', ctx.state.payroll);
  ctx.addAudit(
    `PAYSLIP_${decision.toUpperCase()}`,
    updated.payroll_id,
    `បុគ្គលិក ${updated.emp_name} បាន${decision === 'Approved' ? 'យល់ព្រម' : 'បដិសេធ'} Pay Slip${
      comment ? ` (${comment})` : ''
    }`
  );
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_payroll', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'review_payslip',
        p_payload: {
          payroll_id: updated.payroll_id,
          review_status: updated.review_status,
          reviewed_at: updated.reviewed_at,
          employee_comment: updated.employee_comment,
        },
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('payroll', rpcRes.message);
        return;
      }
    }
    await upsertPayrollItemInSupabase(ctx, updated);
  })();

  if (decision === 'Rejected') {
    const chatId = (ctx.state.settings.Telegram_Chat_ID || '').trim();
    if (chatId) {
      const msg = buildPayslipRejectedTelegramMessage(
        ctx.state.settings.Store_Name,
        updated.emp_name,
        updated.emp_id,
        updated.month_year,
        formatMoney(
          updated.net_salary,
          ctx.state.settings.Currency_Code,
          Number(ctx.state.settings.Exchange_Rate) || 4000
        ),
        updated.employee_comment || 'មិនបានបញ្ជាក់មូលហេតុ'
      );
      void ctx.dispatchTelegramViaServer({
        botType: 'attendance',
        purpose: 'payslip_rejected',
        message: msg,
        chatId,
      }).then((res) => {
        ctx.addAudit(
          'TELEGRAM_PAYSLIP_REJECT',
          updated.payroll_id,
          res.message,
          res.success ? 'OK' : 'WARN'
        );
      });
    }
  }

  return updated;
}

export function adjustPayrollItem(
  ctx: StoreContext,
  id: string,
  updates: {
    days_worked: number;
    calculated_salary: number;
    allowances: number;
    ot_pay: number;
    late_deduction?: number;
    nssf_deduction: number;
    tax_deduction: number;
    loan_deduction: number;
    other_deductions: number;
  },
  resendToEmployee: boolean = false,
  reason?: string
): PayrollItem {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  const role = ctx.state.currentUser?.employee?.role || 'Staff';
  if (!canUserDo(actor, 'payroll_adjust')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែតម្រូវទិន្នន័យ Pay Slip ដោយផ្ទាល់ទេ');
  }

  const index = ctx.state.payroll.findIndex((p) => p.id === id);
  if (index === -1) throw new Error('រកមិនឃើញទិន្នន័យ Payroll នេះទេ');

  const existing = ctx.state.payroll[index];
  if (existing.status === 'Finalized') {
    throw new Error('មិនអាចកែតម្រូវទិន្នន័យដែលបាន Finalized រួចទេ');
  }

  const daysWorked = Math.max(0, Number(updates.days_worked) || 0);
  const calculatedSalary = Math.max(0, Number(updates.calculated_salary) || 0);
  const allowances = Math.max(0, Number(updates.allowances) || 0);
  const otPay = Math.max(0, Number(updates.ot_pay) || 0);
  const lateDeduction = Math.max(
    0,
    updates.late_deduction !== undefined
      ? Number(updates.late_deduction) || 0
      : Number(existing.late_deduction) || 0
  );
  const nssfDeduction = Math.max(0, Number(updates.nssf_deduction) || 0);
  const taxDeduction = Math.max(0, Number(updates.tax_deduction) || 0);
  const loanDeduction = Math.max(0, Number(updates.loan_deduction) || 0);
  const otherDeductions = Math.max(0, Number(updates.other_deductions) || 0);

  const netSalary = computePayrollNetSalary({
    calculated_salary: calculatedSalary,
    allowances,
    ot_pay: otPay,
    late_deduction: lateDeduction,
    nssf_deduction: nssfDeduction,
    tax_deduction: taxDeduction,
    loan_deduction: loanDeduction,
    other_deductions: otherDeductions,
  });

  const fieldComparisons: Array<{
    field: string;
    label: string;
    oldVal: number;
    newVal: number;
    unit: 'KHR' | 'days';
  }> = [
    {
      field: 'days_worked',
      label: 'ថ្ងៃធ្វើការ (Days Worked)',
      oldVal: Number(existing.days_worked) || 0,
      newVal: daysWorked,
      unit: 'days',
    },
    {
      field: 'calculated_salary',
      label: 'ប្រាក់ខែគណនាតាមថ្ងៃ (Calculated Salary)',
      oldVal: Number(existing.calculated_salary) || 0,
      newVal: calculatedSalary,
      unit: 'KHR',
    },
    {
      field: 'allowances',
      label: 'ប្រាក់ឧបត្ថម្ភផ្សេងៗ (Allowances)',
      oldVal: Number(existing.allowances) || 0,
      newVal: allowances,
      unit: 'KHR',
    },
    {
      field: 'ot_pay',
      label: 'ប្រាក់ថែមម៉ោង (OT Pay)',
      oldVal: Number(existing.ot_pay) || 0,
      newVal: otPay,
      unit: 'KHR',
    },
    {
      field: 'late_deduction',
      label: 'កាត់ប្រាក់មកយឺត (Late Deduction)',
      oldVal: Number(existing.late_deduction) || 0,
      newVal: lateDeduction,
      unit: 'KHR',
    },
    {
      field: 'nssf_deduction',
      label: 'វិភាគទាន ប.ស.ស (NSSF Deduction)',
      oldVal: Number(existing.nssf_deduction) || 0,
      newVal: nssfDeduction,
      unit: 'KHR',
    },
    {
      field: 'tax_deduction',
      label: 'ពន្ធលើប្រាក់បៀវត្សរ៍ (Tax Deduction)',
      oldVal: Number(existing.tax_deduction) || 0,
      newVal: taxDeduction,
      unit: 'KHR',
    },
    {
      field: 'loan_deduction',
      label: 'កាត់ប្រាក់កម្ចី / បុរេប្រទាន (Loan)',
      oldVal: Number(existing.loan_deduction) || 0,
      newVal: loanDeduction,
      unit: 'KHR',
    },
    {
      field: 'other_deductions',
      label: 'ការកាត់ទុកផ្សេងៗ (Other Deductions)',
      oldVal: Number(existing.other_deductions) || 0,
      newVal: otherDeductions,
      unit: 'KHR',
    },
  ];

  const changes: PayrollFieldChange[] = fieldComparisons
    .filter((c) => c.oldVal !== c.newVal)
    .map((c) => ({
      field: c.field,
      label: c.label,
      old_value: c.oldVal,
      new_value: c.newVal,
      unit: c.unit,
    }));

  const nowIso = new Date().toISOString();
  const updated: PayrollItem = {
    ...existing,
    days_worked: daysWorked,
    total_hours: Math.round(daysWorked * 8 * 10) / 10,
    calculated_salary: calculatedSalary,
    allowances,
    ot_pay: otPay,
    late_minutes_total: Math.max(0, Math.round(Number(existing.late_minutes_total) || 0)),
    late_deduction: lateDeduction,
    nssf_deduction: nssfDeduction,
    tax_deduction: taxDeduction,
    loan_deduction: loanDeduction,
    other_deductions: otherDeductions,
    net_salary: netSalary,
    ...(resendToEmployee
      ? {
          sent_to_employee: true,
          sent_at: nowIso,
          sent_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
          review_status: 'Pending' as const,
          reviewed_at: null,
          employee_comment: null,
        }
      : {}),
  };

  ctx.state.payroll[index] = updated;
  saveToStorage('payroll', ctx.state.payroll);

  const trimmedReason = reason?.trim() ? reason.trim() : null;
  let modEntry: PayrollModification | null = null;
  if (changes.length > 0 || trimmedReason || resendToEmployee) {
    modEntry = {
      id: generateUid('PMOD'),
      payroll_id: updated.payroll_id,
      emp_id: updated.emp_id,
      emp_name: updated.emp_name,
      department: updated.department,
      month_year: updated.month_year,
      modified_at: nowIso,
      modified_by_id: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
      modified_by_name: ctx.state.currentUser?.employee?.name || 'Admin',
      modified_by_role: role,
      reason: trimmedReason,
      resent_to_employee: resendToEmployee,
      net_before: Number(existing.net_salary) || 0,
      net_after: netSalary,
      changes,
    };
    ctx.state.payrollModifications = [modEntry, ...ctx.state.payrollModifications];
    saveToStorage('payroll_modifications', ctx.state.payrollModifications);
  }

  ctx.addAudit(
    'ADJUST_PAYSLIP',
    updated.payroll_id,
    `Admin កែតម្រូវប្រាក់ខែ ${updated.emp_name} (${changes.length} ចំណុច) -> Net ${formatMoney(netSalary)}${
      trimmedReason ? ` | មូលហេតុ: ${trimmedReason}` : ''
    }${resendToEmployee ? ' (និងផ្ញើម្តងទៀត)' : ''}`
  );
  ctx.notify();

  void upsertPayrollItemInSupabase(ctx, updated);

  if (modEntry) {
    const modPayload = { ...modEntry };
    void (async () => {
      const actorEmp = ctx.state.currentUser?.employee;
      if (actorEmp) {
        const rpcRes = await ctx.callPhase3Rpc('app_write_payroll', {
          p_actor_emp_id: actorEmp.emp_id,
          p_actor_device_id: ctx.getActorCredential(),
          p_action: 'insert_modification',
          p_payload: modPayload,
        });
        if (rpcRes.ok) return;
        if (!rpcRes.missingFn) {
          ctx.reportSupabaseWriteError('payroll_modifications', rpcRes.message);
          return;
        }
      }
      await ctx.insertRowResilient(
        'payroll_modifications',
        modPayload,
        undefined,
        { ignoreMissingTable: true }
      );
    })();
  }

  return updated;
}

export function finalizePayroll(ctx: StoreContext, id: string): PayrollArchive {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_finalize')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបិទបញ្ជីប្រាក់ខែចុងក្រោយទេ។');
  }
  const index = ctx.state.payroll.findIndex((p) => p.id === id);
  if (index === -1) throw new Error('រកមិនឃើញ Payroll នេះទេ');
  const item = ctx.state.payroll[index];
  if (item.status === 'Finalized') {
    throw new Error(`បញ្ជីប្រាក់ខែ ${item.payroll_id} ត្រូវបាន Finalized រួចហើយ`);
  }

  const prevPayroll = [...ctx.state.payroll];
  const prevPayrollHistory = [...ctx.state.payrollHistory];
  const prevEmployeeLoans = [...ctx.state.employeeLoans];
  const prevLoanRepayments = [...ctx.state.loanRepayments];

  const nowIso = new Date().toISOString();
  const recorderId = ctx.state.currentUser?.employee?.emp_id || 'ADMIN';

  const loanSettlement = ctx.applyLoanDeductionSettlement([item], recorderId, nowIso);

  const archive: PayrollArchive = {
    id: generateUid('ARCH_REC'),
    archive_id: `ARCH-${Date.now().toString(36).toUpperCase()}`,
    emp_id: item.emp_id,
    name: item.emp_name,
    department: item.department,
    month_year: item.month_year,
    from_date: item.from_date,
    to_date: item.to_date,
    days_worked: item.days_worked,
    scan_days: item.scan_days ?? 0,
    paid_leave_days: item.paid_leave_days ?? 0,
    paid_day_off_days: item.paid_day_off_days ?? 0,
    unpaid_day_off_days: item.unpaid_day_off_days ?? 0,
    total_hours: item.total_hours,
    base_salary: item.base_salary,
    calculated_salary: item.calculated_salary,
    allowances: item.allowances,
    ot_pay: item.ot_pay,
    late_minutes_total: item.late_minutes_total ?? 0,
    late_deduction: item.late_deduction ?? 0,
    nssf_deduction: item.nssf_deduction,
    tax_deduction: item.tax_deduction,
    loan_deduction: item.loan_deduction,
    other_deductions: item.other_deductions,
    net_salary: item.net_salary,
    review_status: 'Approved',
    finalized_date: nowIso,
    status: 'Finalized & Locked',
  };

  ctx.state.payrollHistory = [archive, ...ctx.state.payrollHistory];
  saveToStorage('payroll_history', ctx.state.payrollHistory);

  const finalizedItem: PayrollItem = {
    ...item,
    status: 'Finalized',
    review_status: 'Approved',
    sent_to_employee: true,
  };
  ctx.state.payroll[index] = finalizedItem;
  saveToStorage('payroll', ctx.state.payroll);

  ctx.addAudit('FINALIZE_PAYROLL', item.payroll_id, `បាន Finalize ប្រាក់ខែ ${item.emp_name}`);
  ctx.notify();

  const coreArchiveRow = {
    archive_id: archive.archive_id,
    emp_id: archive.emp_id,
    name: archive.name,
    department: archive.department,
    month_year: archive.month_year,
    from_date: archive.from_date,
    to_date: archive.to_date,
    days_worked: archive.days_worked,
    total_hours: archive.total_hours,
    base_salary: archive.base_salary,
    calculated_salary: archive.calculated_salary,
    allowances: archive.allowances,
    ot_pay: archive.ot_pay,
    loan_deduction: archive.loan_deduction,
    other_deductions: archive.other_deductions,
    net_salary: archive.net_salary,
    review_status: archive.review_status,
    finalized_date: archive.finalized_date,
    status: archive.status,
  };
  const fullArchiveRow = {
    ...coreArchiveRow,
    emp_name: archive.name,
    scan_days: archive.scan_days ?? 0,
    paid_leave_days: archive.paid_leave_days ?? 0,
    paid_day_off_days: archive.paid_day_off_days ?? 0,
    unpaid_day_off_days: archive.unpaid_day_off_days ?? 0,
    late_minutes_total: archive.late_minutes_total ?? 0,
    late_deduction: archive.late_deduction ?? 0,
    nssf_deduction: archive.nssf_deduction ?? 0,
    tax_deduction: archive.tax_deduction ?? 0,
  };

  const rollbackFinalize = () => {
    ctx.state.payroll = prevPayroll;
    ctx.state.payrollHistory = prevPayrollHistory;
    ctx.state.employeeLoans = prevEmployeeLoans;
    ctx.state.loanRepayments = prevLoanRepayments;
    saveToStorage('payroll', prevPayroll);
    saveToStorage('payroll_history', prevPayrollHistory);
    saveToStorage('employee_loans', prevEmployeeLoans);
    saveToStorage('loan_repayments', prevLoanRepayments);
    ctx.notify();
    void ctx.syncFromSupabase();
  };

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    let archivedViaRpc = false;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_payroll', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'insert_archive',
        p_payload: fullArchiveRow,
      });
      if (rpcRes.ok) {
        archivedViaRpc = true;
      } else if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('payroll_history', rpcRes.message);
        rollbackFinalize();
        return;
      } else {
        const insRes = await ctx.insertRowResilient(
          'payroll_history',
          fullArchiveRow,
          coreArchiveRow
        );
        if (insRes.error) {
          rollbackFinalize();
          return;
        }
        archivedViaRpc = true;
      }
    }
    if (!actorEmp && !archivedViaRpc) {
      const insRes = await ctx.insertRowResilient('payroll_history', fullArchiveRow, coreArchiveRow);
      if (insRes.error) {
        rollbackFinalize();
        return;
      }
    }
    const itemOk = await upsertPayrollItemInSupabase(ctx, finalizedItem);
    if (!itemOk) {
      rollbackFinalize();
      return;
    }
    await ctx.persistLoanSettlementToSupabase(loanSettlement);
  })();

  return archive;
}

export function finalizeMonthPayroll(
  ctx: StoreContext,
  monthYear: string,
  options?: { postToAccounting?: boolean; note?: string }
): { finalizedCount: number; totalNet: number; accountingPosted: boolean } {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'payroll_finalize')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបិទបញ្ជីប្រាក់ខែទេ');
  }

  const drafts = ctx.state.payroll.filter(
    (p) => p.month_year === monthYear && p.status === 'Draft'
  );
  if (drafts.length === 0) {
    throw new Error(`មិនមានបញ្ជីប្រាក់ខែ (Draft) ដែលត្រូវបិទសម្រាប់ខែ ${monthYear} ទេ`);
  }

  const prevPayroll = [...ctx.state.payroll];
  const prevPayrollHistory = [...ctx.state.payrollHistory];
  const prevEmployeeLoans = [...ctx.state.employeeLoans];
  const prevLoanRepayments = [...ctx.state.loanRepayments];

  const finalizedDateIso = new Date().toISOString();
  const recorderId = ctx.state.currentUser?.employee?.emp_id || 'ADMIN';
  const loanSettlement = ctx.applyLoanDeductionSettlement(drafts, recorderId, finalizedDateIso);

  const newArchives: PayrollArchive[] = [];
  const updatedFinalizedItems: PayrollItem[] = [];
  let totalNet = 0;

  ctx.state.payroll = ctx.state.payroll.map((item) => {
    if (item.month_year !== monthYear || item.status !== 'Draft') {
      return item;
    }

    totalNet += Number(item.net_salary) || 0;
    const archive: PayrollArchive = {
      id: generateUid('ARCH_REC'),
      archive_id: `ARCH-${Date.now().toString(36).toUpperCase()}-${item.emp_id}`,
      emp_id: item.emp_id,
      name: item.emp_name,
      department: item.department,
      month_year: item.month_year,
      from_date: item.from_date,
      to_date: item.to_date,
      days_worked: item.days_worked,
      scan_days: item.scan_days ?? 0,
      paid_leave_days: item.paid_leave_days ?? 0,
      paid_day_off_days: item.paid_day_off_days ?? 0,
      unpaid_day_off_days: item.unpaid_day_off_days ?? 0,
      total_hours: item.total_hours,
      base_salary: item.base_salary,
      calculated_salary: item.calculated_salary,
      allowances: item.allowances,
      ot_pay: item.ot_pay,
      late_minutes_total: item.late_minutes_total ?? 0,
      late_deduction: item.late_deduction ?? 0,
      nssf_deduction: item.nssf_deduction,
      tax_deduction: item.tax_deduction,
      loan_deduction: item.loan_deduction,
      other_deductions: item.other_deductions,
      net_salary: item.net_salary,
      review_status: 'Approved',
      finalized_date: finalizedDateIso,
      status: 'Finalized & Locked',
    };
    newArchives.push(archive);

    const finalizedItem: PayrollItem = {
      ...item,
      status: 'Finalized',
      review_status: 'Approved',
      sent_to_employee: true,
    };
    updatedFinalizedItems.push(finalizedItem);
    return finalizedItem;
  });

  ctx.state.payrollHistory = [...newArchives, ...ctx.state.payrollHistory];
  saveToStorage('payroll_history', ctx.state.payrollHistory);
  saveToStorage('payroll', ctx.state.payroll);

  let accountingPosted = false;
  if (options?.postToAccounting && totalNet > 0 && canUserDo(actor, 'accounting_write')) {
    const todayStr = finalizedDateIso.slice(0, 10);
    const customNote = options?.note?.trim();
    ctx.addAccounting({
      type: 'expense',
      division: 'div1',
      date: todayStr,
      category: 'ប្រាក់ខែបុគ្គលិក (Payroll)',
      amount: totalNet,
      currency: 'KHR',
      description: customNote
        ? `បិទបញ្ជីប្រាក់ខែ ${monthYear} (${newArchives.length} នាក់) · ${customNote}`
        : `បិទបញ្ជីប្រាក់ខែប្រចាំខែ ${monthYear} (${newArchives.length} នាក់)`,
      created_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
    });
    accountingPosted = true;
  }

  ctx.addAudit(
    'CLOSE_PAYROLL_PERIOD',
    monthYear,
    `បានបិទបញ្ជីប្រាក់ខែខែ ${monthYear} ចំនួន ${newArchives.length} នាក់ (សរុប ${formatMoney(totalNet)})${accountingPosted ? ' + កត់ត្រាចូលគណនេយ្យ' : ''}`
  );
  ctx.notify();

  const rollbackCloseMonth = () => {
    ctx.state.payroll = prevPayroll;
    ctx.state.payrollHistory = prevPayrollHistory;
    ctx.state.employeeLoans = prevEmployeeLoans;
    ctx.state.loanRepayments = prevLoanRepayments;
    saveToStorage('payroll', prevPayroll);
    saveToStorage('payroll_history', prevPayrollHistory);
    saveToStorage('employee_loans', prevEmployeeLoans);
    saveToStorage('loan_repayments', prevLoanRepayments);
    ctx.notify();
    void ctx.syncFromSupabase();
  };

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    let failedArchiveWrite = false;
    for (const archive of newArchives) {
      const coreArchiveRow = {
        archive_id: archive.archive_id,
        emp_id: archive.emp_id,
        name: archive.name,
        department: archive.department,
        month_year: archive.month_year,
        from_date: archive.from_date,
        to_date: archive.to_date,
        days_worked: archive.days_worked,
        total_hours: archive.total_hours,
        base_salary: archive.base_salary,
        calculated_salary: archive.calculated_salary,
        allowances: archive.allowances,
        ot_pay: archive.ot_pay,
        loan_deduction: archive.loan_deduction,
        other_deductions: archive.other_deductions,
        net_salary: archive.net_salary,
        review_status: archive.review_status,
        finalized_date: archive.finalized_date,
        status: archive.status,
      };
      const fullArchiveRow = {
        ...coreArchiveRow,
        emp_name: archive.name,
        scan_days: archive.scan_days ?? 0,
        paid_leave_days: archive.paid_leave_days ?? 0,
        paid_day_off_days: archive.paid_day_off_days ?? 0,
        unpaid_day_off_days: archive.unpaid_day_off_days ?? 0,
        late_minutes_total: archive.late_minutes_total ?? 0,
        late_deduction: archive.late_deduction ?? 0,
        nssf_deduction: archive.nssf_deduction ?? 0,
        tax_deduction: archive.tax_deduction ?? 0,
      };
      if (actorEmp) {
        const rpcRes = await ctx.callPhase3Rpc('app_write_payroll', {
          p_actor_emp_id: actorEmp.emp_id,
          p_actor_device_id: ctx.getActorCredential(),
          p_action: 'insert_archive',
          p_payload: fullArchiveRow,
        });
        if (rpcRes.ok) continue;
        if (!rpcRes.missingFn) {
          ctx.reportSupabaseWriteError('payroll_history', rpcRes.message);
          failedArchiveWrite = true;
          break;
        }
      }
      const insRes = await ctx.insertRowResilient(
        'payroll_history',
        fullArchiveRow,
        coreArchiveRow
      );
      if (insRes.error) {
        failedArchiveWrite = true;
        break;
      }
    }
    if (failedArchiveWrite) {
      rollbackCloseMonth();
      return;
    }

    let failedPayrollWrite = false;
    for (const finalizedItem of updatedFinalizedItems) {
      const ok = await upsertPayrollItemInSupabase(ctx, finalizedItem);
      if (!ok) {
        failedPayrollWrite = true;
        break;
      }
    }
    if (failedPayrollWrite) {
      rollbackCloseMonth();
      return;
    }
    await ctx.persistLoanSettlementToSupabase(loanSettlement);
  })();

  return {
    finalizedCount: newArchives.length,
    totalNet,
    accountingPosted,
  };
}
