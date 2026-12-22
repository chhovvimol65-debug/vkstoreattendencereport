import React from 'react';
import type { summarizeEmployeeLoans } from '../../../services/employeeLoans';
import { formatMoney } from '../../../utils/helpers';

interface PaySlipLoansTabProps {
  myLoanSummary: ReturnType<typeof summarizeEmployeeLoans>;
  empName?: string;
  empId: string;
  exchangeRate: number;
}

export const PaySlipLoansTab: React.FC<PaySlipLoansTabProps> = ({
  myLoanSummary,
  empName,
  empId,
  exchangeRate,
}) => (
  <div className="space-y-5 no-print">
    {/* 4 Summary KPI Boxes */}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="text-xs text-slate-500 font-semibold">ប្រាក់បានខ្ចីសរុប</div>
        <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
          {formatMoney(myLoanSummary.totalBorrowed)}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
          ≈ {formatMoney(myLoanSummary.totalBorrowed, 'USD', exchangeRate)}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="text-xs text-slate-500 font-semibold">ប្រាក់បានសងរួច</div>
        <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
          {formatMoney(myLoanSummary.totalRepaid)}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
          {myLoanSummary.paidCount} កិច្ចសន្យាបានសងដាច់
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="text-xs text-slate-500 font-semibold">ប្រាក់នៅសល់ត្រូវសង</div>
        <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-600 mt-1">
          {formatMoney(myLoanSummary.totalRemaining)}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
          ≈ {formatMoney(myLoanSummary.totalRemaining, 'USD', exchangeRate)}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="text-xs text-slate-500 font-semibold">ត្រូវកាត់ខែបន្ទាប់</div>
        <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
          {formatMoney(myLoanSummary.nextMonthDeduction)}
        </div>
        <div className="text-xs text-slate-500 mt-0.5">
          {myLoanSummary.activeCount > 0
            ? `កាត់ស្វ័យប្រវត្តិតាម Payroll (${myLoanSummary.activeCount} សកម្ម)`
            : 'គ្មានការកាត់ប្រាក់កម្ចី'}
        </div>
      </div>
    </div>

    {/* Employee Loans List */}
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            បញ្ជីប្រាក់កម្ចីផ្ទាល់ខ្លួនរបស់ខ្ញុំ ({myLoanSummary.loans.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            បង្ហាញតែព័ត៌មានកម្ចីផ្ទាល់ខ្លួនរបស់ {empName || empId} ({empId})
          </p>
        </div>
      </div>

      {myLoanSummary.loans.length > 0 ? (
        <div className="divide-y divide-slate-100">
          {myLoanSummary.loans.map((loan) => {
            const pct =
              loan.principal_amount > 0
                ? Math.min(100, Math.round((loan.paid_amount / loan.principal_amount) * 100))
                : 0;
            const statusLabel =
              loan.status === 'Paid'
                ? 'បានសងរួច (Paid)'
                : loan.status === 'Paused'
                  ? 'ផ្អាកកាត់ប្រាក់ (Paused)'
                  : 'កំពុងសង (Active)';
            const statusClass =
              loan.status === 'Paid'
                ? 'text-emerald-700'
                : loan.status === 'Paused'
                  ? 'text-amber-700'
                  : 'text-indigo-700';

            return (
              <div key={loan.loan_id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 font-mono">
                      {loan.loan_id}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      ថ្ងៃខ្ចី៖ <span className="font-mono">{loan.loan_date}</span> · ចាប់ផ្តើមកាត់ខែ{' '}
                      <span className="font-mono">{loan.start_month}</span>
                      {loan.note ? ` · ${loan.note}` : ''}
                    </div>
                  </div>
                  <span className={`text-xs font-bold ${statusClass}`}>{statusLabel}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 rounded-xl p-3">
                  <div>
                    <span className="text-slate-500 block">ទឹកប្រាក់ខ្ចី</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatMoney(loan.principal_amount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">កាត់ប្រចាំខែ</span>
                    <span className="font-mono tabular-nums font-bold text-indigo-700">
                      {formatMoney(loan.monthly_deduction)} ({loan.repayment_months} ខែ)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">បានសងរួច</span>
                    <span className="font-mono tabular-nums font-bold text-emerald-700">
                      {formatMoney(loan.paid_amount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">នៅសល់ត្រូវសង</span>
                    <span className="font-mono tabular-nums font-bold text-rose-600">
                      {formatMoney(loan.remaining_balance)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>ភាគរយបានសង</span>
                    <span className="font-mono font-bold text-slate-700">{pct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-12 px-4 text-center text-sm text-slate-400">
          អ្នកមិនមានកំណត់ត្រាការខ្ចីប្រាក់ពីក្រុមហ៊ុនទេ
        </div>
      )}
    </div>

    {/* Employee Repayment / Payroll Deduction History */}
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100">
        <h3 className="text-sm sm:text-base font-bold text-slate-900">
          ប្រវត្តិនៃការកាត់ប្រាក់ខែ និងការសងប្រាក់ ({myLoanSummary.repayments.length})
        </h3>
      </div>

      {myLoanSummary.repayments.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">កាលបរិច្ឆេទ</th>
                <th className="py-3 px-4 font-semibold">កូដកម្ចី</th>
                <th className="py-3 px-4 font-semibold">វិធីសាស្ត្រ / Payroll</th>
                <th className="py-3 px-4 font-semibold text-right">ប្រាក់បានកាត់/សង</th>
                <th className="py-3 px-4 font-semibold text-right">សមតុល្យមុន → ក្រោយ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myLoanSummary.repayments.map((rep) => (
                <tr key={rep.repayment_id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {new Date(rep.recorded_at).toLocaleDateString('km-KH')}
                  </td>
                  <td className="py-3 px-4 font-mono font-bold text-indigo-600 whitespace-nowrap">
                    {rep.loan_id}
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    <div>
                      {rep.payment_type === 'payroll_deduction'
                        ? `កាត់តាមប្រាក់ខែ (${rep.month_year || ''})`
                        : 'សងសាច់ប្រាក់ផ្ទាល់'}
                    </div>
                    {rep.payroll_id && (
                      <div className="text-xs font-mono text-slate-500">{rep.payroll_id}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                    - {formatMoney(rep.amount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatMoney(rep.balance_before)} →{' '}
                    <strong className="text-slate-900">{formatMoney(rep.balance_after)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-10 px-4 text-center text-sm text-slate-400">
          មិនទាន់មានប្រវត្តិការកាត់ប្រាក់ខែសម្រាប់សងកម្ចីនៅឡើយទេ
        </div>
      )}
    </div>
  </div>
);
