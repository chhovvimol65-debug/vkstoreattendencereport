import React from 'react';
import { X } from 'lucide-react';
import { EmployeeLoan } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { calculateRepaymentMonths } from '../../../services/employeeLoans';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { EditLoanFieldErrors, EditLoanFieldKey } from './loans.logic';

interface EditLoanModalProps {
  editingLoan: EmployeeLoan | null;
  editFormRef: React.RefObject<HTMLFormElement | null>;
  editMonthlyStr: string;
  editMonthsStr: string;
  editStartMonth: string;
  editNote: string;
  editFieldErrors: EditLoanFieldErrors;
  onMonthlyChange: (nextMonthly: string) => void;
  onMonthsChange: (nextMonths: string) => void;
  onStartMonthChange: (nextStartMonth: string) => void;
  onNoteChange: (nextNote: string) => void;
  onClearFieldError: (key: EditLoanFieldKey) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttemptClose: () => void;
}

export const EditLoanModal: React.FC<EditLoanModalProps> = ({
  editingLoan,
  editFormRef,
  editMonthlyStr,
  editMonthsStr,
  editStartMonth,
  editNote,
  editFieldErrors,
  onMonthlyChange,
  onMonthsChange,
  onStartMonthChange,
  onNoteChange,
  onClearFieldError,
  onSubmit,
  onAttemptClose,
}) => {
  if (!editingLoan) return null;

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
              កែលក្ខខណ្ឌកម្ចី {editingLoan.loan_id}
            </h3>
            <p className="text-[13px] text-slate-600 mt-0.5">
              {editingLoan.emp_name} · នៅសល់ {formatMoney(editingLoan.remaining_balance)}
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

        <form ref={editFormRef} noValidate onSubmit={onSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              ប្រាក់កាត់ប្រចាំខែថ្មី (KHR ៛) <span className="text-rose-600">*</span>
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="1"
              max={editingLoan.remaining_balance}
              value={editMonthlyStr}
              aria-invalid={Boolean(editFieldErrors.monthly)}
              onChange={(e) => {
                onMonthlyChange(e.target.value);
                onClearFieldError('monthly');
                const val = Math.round(Number(e.target.value) || 0);
                if (val > 0) {
                  onMonthsChange(
                    String(calculateRepaymentMonths(editingLoan.remaining_balance, val))
                  );
                  onClearFieldError('months');
                }
              }}
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none ${getInputValidationClass(Boolean(editFieldErrors.monthly))}`}
            />
            <FormFieldError message={editFieldErrors.monthly} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                ខែនៅសល់ប៉ាន់ស្មាន <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                value={editMonthsStr}
                aria-invalid={Boolean(editFieldErrors.months)}
                onChange={(e) => {
                  onMonthsChange(e.target.value);
                  onClearFieldError('months');
                }}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono focus:outline-none ${getInputValidationClass(Boolean(editFieldErrors.months))}`}
              />
              <FormFieldError message={editFieldErrors.months} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                ខែចាប់ផ្តើមកាត់ <span className="text-rose-600">*</span>
              </label>
              <input
                type="month"
                value={editStartMonth}
                aria-invalid={Boolean(editFieldErrors.startMonth)}
                onChange={(e) => {
                  onStartMonthChange(e.target.value);
                  onClearFieldError('startMonth');
                }}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono focus:outline-none ${getInputValidationClass(Boolean(editFieldErrors.startMonth))}`}
              />
              <FormFieldError message={editFieldErrors.startMonth} />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              កំណត់ចំណាំ
            </label>
            <input
              type="text"
              maxLength={300}
              value={editNote}
              aria-invalid={Boolean(editFieldErrors.note)}
              onChange={(e) => {
                onNoteChange(e.target.value);
                onClearFieldError('note');
              }}
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm focus:outline-none ${getInputValidationClass(Boolean(editFieldErrors.note))}`}
            />
            <FormFieldError message={editFieldErrors.note} />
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
              className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
            >
              រក្សាទុកការកែប្រែ
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
