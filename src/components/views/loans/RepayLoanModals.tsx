import React from 'react';
import { Calendar, Clock, X } from 'lucide-react';
import { EmployeeLoan, LoanRepayment } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { formatDateTime12h } from '../../../services/shifts';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { RepayLoanFieldErrors } from './loans.logic';

interface RepayLoanModalProps {
  repayingLoan: EmployeeLoan | null;
  repayFormRef: React.RefObject<HTMLFormElement | null>;
  repayAmountStr: string;
  repayNote: string;
  repayFieldErrors: RepayLoanFieldErrors;
  onAmountChange: (nextAmount: string) => void;
  onNoteChange: (nextNote: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttemptClose: () => void;
}

export const RepayLoanModal: React.FC<RepayLoanModalProps> = ({
  repayingLoan,
  repayFormRef,
  repayAmountStr,
  repayNote,
  repayFieldErrors,
  onAmountChange,
  onNoteChange,
  onSubmit,
  onAttemptClose,
}) => {
  if (!repayingLoan) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onAttemptClose();
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="font-bold text-slate-900 text-lg">
              កត់ត្រាការសងប្រាក់ផ្ទាល់
            </h3>
            <p className="text-[13px] text-slate-600 mt-0.5">
              {repayingLoan.emp_name} ({repayingLoan.loan_id}) · នៅសល់{' '}
              <strong className="text-rose-700 font-mono">
                {formatMoney(repayingLoan.remaining_balance)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onAttemptClose}
            aria-label="បិទផ្ទាំង"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form ref={repayFormRef} noValidate onSubmit={onSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-semibold text-slate-800">
                ចំនួនប្រាក់សង (KHR ៛) <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => onAmountChange(String(repayingLoan.remaining_balance))}
                className="text-[13px] font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                សងផ្តាច់ទាំងអស់ ({formatMoney(repayingLoan.remaining_balance)})
              </button>
            </div>
            <input
              type="number"
              inputMode="decimal"
              min="1"
              max={repayingLoan.remaining_balance}
              value={repayAmountStr}
              aria-invalid={Boolean(repayFieldErrors.amount)}
              onChange={(e) => onAmountChange(e.target.value)}
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none ${getInputValidationClass(Boolean(repayFieldErrors.amount))}`}
            />
            <FormFieldError message={repayFieldErrors.amount} />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              កំណត់ចំណាំ (Optional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={repayNote}
              aria-invalid={Boolean(repayFieldErrors.note)}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder="ឧ. បុគ្គលិកសងសាច់ប្រាក់ផ្ទាល់ / បាញ់ ABA..."
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm focus:outline-none ${getInputValidationClass(Boolean(repayFieldErrors.note))}`}
            />
            <FormFieldError message={repayFieldErrors.note} />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onAttemptClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 text-sm font-semibold cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
            >
              បញ្ជាក់ការសងប្រាក់
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LoanHistoryModalProps {
  historyLoan: EmployeeLoan | null;
  historyLoanRepayments: LoanRepayment[];
  onClose: () => void;
}

export const LoanHistoryModal: React.FC<LoanHistoryModalProps> = ({
  historyLoan,
  historyLoanRepayments,
  onClose,
}) => {
  if (!historyLoan) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[86dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              ប្រវត្តិការសងប្រាក់កម្ចី · {historyLoan.loan_id}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {historyLoan.emp_name} ({historyLoan.emp_id}) · ខ្ចី{' '}
              {formatMoney(historyLoan.principal_amount)} · នៅសល់{' '}
              <strong className="text-rose-600 font-mono">
                {formatMoney(historyLoan.remaining_balance)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          {historyLoanRepayments.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {historyLoanRepayments.map((rep) => (
                <div
                  key={rep.repayment_id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <span>
                        {rep.payment_type === 'payroll_deduction'
                          ? `កាត់តាម Payroll (${rep.month_year || ''})`
                          : 'សងសាច់ប្រាក់ផ្ទាល់'}
                      </span>
                      {rep.payroll_id && (
                        <span className="font-mono text-xs text-indigo-600">
                          · {rep.payroll_id}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-500 flex flex-wrap items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span className="font-mono">
                        {formatDateTime12h(rep.recorded_at)}
                      </span>
                      {rep.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rep.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <div className="font-mono tabular-nums font-bold text-emerald-700 text-sm">
                      - {formatMoney(rep.amount)}
                    </div>
                    <div className="font-mono tabular-nums text-xs text-slate-500">
                      {formatMoney(rep.balance_before)} → {formatMoney(rep.balance_after)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
              <Clock className="w-6 h-6 text-slate-300" />
              <span>មិនទាន់មានប្រវត្តិការសងប្រាក់សម្រាប់កម្ចីនេះនៅឡើយទេ</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
