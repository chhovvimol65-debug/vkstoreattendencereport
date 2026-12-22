import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Wallet, X } from 'lucide-react';
import { Employee } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { AddLoanFieldErrors, AddLoanFieldKey } from './loans.logic';

interface AddLoanModalProps {
  isOpen: boolean;
  addFormRef: React.RefObject<HTMLFormElement | null>;
  activeEmployees: Employee[];
  addEmpId: string;
  selectedAddEmployee: Employee | null;
  selectedAddEmpLoanStats: { activeCount: number; totalRemaining: number };
  addPrincipalStr: string;
  addLoanDate: string;
  addMonthsStr: string;
  addMonthlyStr: string;
  addStartMonth: string;
  addNote: string;
  addError: string;
  addFieldErrors: AddLoanFieldErrors;
  onEmpIdChange: (empId: string) => void;
  onPrincipalOrMonthsChange: (nextPrincipal: string, nextMonths: string) => void;
  onLoanDateChange: (nextDate: string) => void;
  onMonthlyChange: (nextMonthly: string) => void;
  onStartMonthChange: (nextStartMonth: string) => void;
  onNoteChange: (nextNote: string) => void;
  onClearFieldError: (key: AddLoanFieldKey) => void;
  onScrollFocusedInput: (el: HTMLElement) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttemptClose: () => void;
}

export const AddLoanModal: React.FC<AddLoanModalProps> = ({
  isOpen,
  addFormRef,
  activeEmployees,
  addEmpId,
  selectedAddEmployee,
  selectedAddEmpLoanStats,
  addPrincipalStr,
  addLoanDate,
  addMonthsStr,
  addMonthlyStr,
  addStartMonth,
  addNote,
  addError,
  addFieldErrors,
  onEmpIdChange,
  onPrincipalOrMonthsChange,
  onLoanDateChange,
  onMonthlyChange,
  onStartMonthChange,
  onNoteChange,
  onClearFieldError,
  onScrollFocusedInput,
  onSubmit,
  onAttemptClose,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-loan-modal-title"
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onAttemptClose();
      }}
    >
      <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-xl w-full max-h-[90dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 transition-all">
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1 rounded-full bg-slate-300" aria-hidden="true" />
        </div>

        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 pt-2 sm:pt-5 pb-3 border-b border-slate-200">
          <div className="min-w-0">
            <h3
              id="add-loan-modal-title"
              className="font-bold text-slate-900 text-lg flex items-center gap-2"
            >
              <Wallet className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>កត់ត្រាការខ្ចីប្រាក់បុគ្គលិក</span>
            </h3>
            <p className="text-[13px] text-slate-600 mt-0.5">
              ប្រព័ន្ធនឹងកាត់ប្រាក់សងដោយស្វ័យប្រវត្តិរៀងរាល់ខែក្នុង Payroll
            </p>
          </div>
          <button
            type="button"
            onClick={onAttemptClose}
            aria-label="បិទផ្ទាំង"
            className="min-h-[42px] min-w-[42px] rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form ref={addFormRef} noValidate onSubmit={onSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
            <div>
              <label
                htmlFor="add-loan-employee"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                ជ្រើសរើសបុគ្គលិក (Employee) <span className="text-rose-600">*</span>
              </label>
              <select
                id="add-loan-employee"
                value={addEmpId}
                aria-invalid={Boolean(addFieldErrors.empId)}
                onChange={(e) => {
                  onEmpIdChange(e.target.value);
                  onClearFieldError('empId');
                }}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-medium focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.empId))}`}
              >
                {activeEmployees.length === 0 ? (
                  <option value="">-- មិនមានបុគ្គលិកសកម្មទេ --</option>
                ) : (
                  activeEmployees.map((emp) => (
                    <option key={emp.emp_id} value={emp.emp_id}>
                      {emp.name} ({emp.emp_id}) · គោល {formatMoney(emp.base_salary)}
                    </option>
                  ))
                )}
              </select>
              <FormFieldError message={addFieldErrors.empId} />
              {selectedAddEmployee && selectedAddEmpLoanStats.totalRemaining > 0 && (
                <p className="text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-1.5 font-medium">
                  បុគ្គលិកនេះមានកម្ចីនៅសល់ស្រាប់{' '}
                  <strong className="font-mono">
                    {formatMoney(selectedAddEmpLoanStats.totalRemaining)}
                  </strong>{' '}
                  ({selectedAddEmpLoanStats.activeCount} កិច្ចសន្យាសកម្ម)។
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="add-loan-principal"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  ចំនួនប្រាក់ដែលបានខ្ចី (KHR ៛) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="add-loan-principal"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="100"
                  value={addPrincipalStr}
                  aria-invalid={Boolean(addFieldErrors.principal)}
                  onChange={(e) => onPrincipalOrMonthsChange(e.target.value, addMonthsStr)}
                  onFocus={(e) => onScrollFocusedInput(e.currentTarget)}
                  placeholder="ឧ. 1000000"
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.principal))}`}
                />
                <FormFieldError message={addFieldErrors.principal} />
              </div>
              <div>
                <label
                  htmlFor="add-loan-date"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  កាលបរិច្ឆេទខ្ចីប្រាក់ <span className="text-rose-600">*</span>
                </label>
                <input
                  id="add-loan-date"
                  type="date"
                  value={addLoanDate}
                  aria-invalid={Boolean(addFieldErrors.loanDate)}
                  onChange={(e) => {
                    onLoanDateChange(e.target.value);
                    onClearFieldError('loanDate');
                    onClearFieldError('startMonth');
                  }}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.loanDate))}`}
                />
                <FormFieldError message={addFieldErrors.loanDate} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="add-loan-months"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  រយៈពេលសង (ខែ) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="add-loan-months"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="120"
                  step="1"
                  value={addMonthsStr}
                  aria-invalid={Boolean(addFieldErrors.months)}
                  onChange={(e) => onPrincipalOrMonthsChange(addPrincipalStr, e.target.value)}
                  onFocus={(e) => onScrollFocusedInput(e.currentTarget)}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.months))}`}
                />
                <FormFieldError message={addFieldErrors.months} />
              </div>
              <div>
                <label
                  htmlFor="add-loan-monthly"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  ប្រាក់កាត់ក្នុង ១ ខែ (៛) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="add-loan-monthly"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="100"
                  value={addMonthlyStr}
                  aria-invalid={Boolean(addFieldErrors.monthly)}
                  onChange={(e) => onMonthlyChange(e.target.value)}
                  onFocus={(e) => onScrollFocusedInput(e.currentTarget)}
                  placeholder="ឧ. 250000"
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono font-bold focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.monthly))}`}
                />
                <FormFieldError message={addFieldErrors.monthly} />
              </div>
              <div>
                <label
                  htmlFor="add-loan-start-month"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  ខែចាប់ផ្តើមកាត់ប្រាក់ <span className="text-rose-600">*</span>
                </label>
                <input
                  id="add-loan-start-month"
                  type="month"
                  value={addStartMonth}
                  aria-invalid={Boolean(addFieldErrors.startMonth)}
                  onChange={(e) => {
                    onStartMonthChange(e.target.value);
                    onClearFieldError('startMonth');
                  }}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-base sm:text-sm font-mono focus:outline-none ${getInputValidationClass(Boolean(addFieldErrors.startMonth))}`}
                />
                <FormFieldError message={addFieldErrors.startMonth} />
              </div>
            </div>

            {selectedAddEmployee &&
              selectedAddEmployee.base_salary > 0 &&
              Math.round(Number(addMonthlyStr) || 0) > selectedAddEmployee.base_salary && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[13px] font-medium flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    ប្រាក់កាត់ប្រចាំខែ ({formatMoney(Math.round(Number(addMonthlyStr) || 0))})
                    ធំជាងប្រាក់ខែគោលបុគ្គលិក ({formatMoney(selectedAddEmployee.base_salary)}) —
                    ប្រព័ន្ធនឹងកាត់ត្រឹមប្រាក់ខែជាក់ស្តែងដែលបុគ្គលិកទទួលបានក្នុងខែនោះ។
                  </span>
                </div>
              )}

            <div>
              <label
                htmlFor="add-loan-note"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                កំណត់ចំណាំ / មូលហេតុ (Optional)
              </label>
              <textarea
                id="add-loan-note"
                rows={2}
                maxLength={300}
                value={addNote}
                aria-invalid={Boolean(addFieldErrors.note)}
                onChange={(e) => {
                  onNoteChange(e.target.value);
                  onClearFieldError('note');
                }}
                onFocus={(e) => onScrollFocusedInput(e.currentTarget)}
                placeholder="ឧ. ខ្ចីបុរេប្រទានផ្ទាល់ខ្លួន / ជួសជុលម៉ូតូ..."
                className={`w-full px-3.5 py-2.5 rounded-xl border text-base sm:text-sm focus:outline-none resize-none ${getInputValidationClass(Boolean(addFieldErrors.note))}`}
              />
              <FormFieldError message={addFieldErrors.note} />
            </div>

            {addError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-[13px] font-semibold flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{addError}</span>
              </div>
            )}
          </div>

          <div className="shrink-0 flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onAttemptClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 font-semibold text-sm cursor-pointer"
            >
              បោះបង់
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer"
            >
              រក្សាទុកកម្ចី
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
