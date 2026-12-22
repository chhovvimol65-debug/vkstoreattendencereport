import React from 'react';
import { Lock, X } from 'lucide-react';
import { PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';

interface CloseMonthModalProps {
  monthVal: string;
  monthDrafts: PayrollItem[];
  canWriteAccounting: boolean;
  postExpenseOnClose: boolean;
  closingNote: string;
  closeNoteError: string;
  closeFormRef: React.RefObject<HTMLFormElement | null>;
  onSetPostExpenseOnClose: (checked: boolean) => void;
  onChangeClosingNote: (val: string) => void;
  onAttemptClose: () => void;
  onConfirmClose: () => void;
}

export const CloseMonthModal: React.FC<CloseMonthModalProps> = ({
  monthVal,
  monthDrafts,
  canWriteAccounting,
  postExpenseOnClose,
  closingNote,
  closeNoteError,
  closeFormRef,
  onSetPostExpenseOnClose,
  onChangeClosingNote,
  onAttemptClose,
  onConfirmClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onAttemptClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <form
        ref={closeFormRef}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirmClose();
        }}
        noValidate
        className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <Lock className="w-5 h-5 text-rose-600 shrink-0" />
              <span>បញ្ជាក់ការបិទបញ្ជីប្រាក់ខែ (ខែ {monthVal})</span>
            </h3>
            <p className="text-[13.5px] text-slate-600 mt-1 leading-relaxed">
              បន្ទាប់ពីបិទបញ្ជី ទិន្នន័យ Draft ចំនួន {monthDrafts.length} នាក់នឹងត្រូវចាក់សោជា Finalized និងបង្កើតជារបាយការណ៍គណនេយ្យផ្លូវការ។
            </p>
          </div>
          <button
            type="button"
            onClick={onAttemptClose}
            aria-label="បិទផ្ទាំង"
            className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-[13.5px]">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-600 font-semibold block">ចំនួនបុគ្គលិកត្រូវបិទ</span>
            <span className="font-mono tabular-nums font-bold text-slate-900 text-lg mt-0.5 block">
              {monthDrafts.length} នាក់
            </span>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span className="text-emerald-800 font-semibold block">ប្រាក់ខែសុទ្ធត្រូវទូទាត់</span>
            <span className="font-mono tabular-nums font-bold text-emerald-700 text-lg mt-0.5 block">
              {formatMoney(
                monthDrafts.reduce((sum, d) => sum + (Number(d.net_salary) || 0), 0)
              )}
            </span>
          </div>
        </div>

        {canWriteAccounting && (
          <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={postExpenseOnClose}
              onChange={(e) => onSetPostExpenseOnClose(e.target.checked)}
              className="mt-1 w-4 h-4 accent-indigo-600 rounded cursor-pointer"
            />
            <div className="text-[13.5px]">
              <div className="font-bold text-slate-900">
                កត់ត្រាចំណាយប្រាក់ខែចូលបញ្ជីគណនេយ្យស្វ័យប្រវត្តិ
              </div>
              <div className="text-slate-600 mt-0.5 leading-relaxed">
                បង្កើតកំណត់ត្រាចំណាយ (Expense: ប្រាក់ខែបុគ្គលិក) ក្នុងម៉ឺនុយគណនេយ្យភ្លាមៗពេលបិទបញ្ជី
              </div>
            </div>
          </label>
        )}

        <div>
          <label
            htmlFor="payroll-close-note-input"
            className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
          >
            កំណត់សម្គាល់សម្រាប់គណនេយ្យ (Optional)
          </label>
          <input
            id="payroll-close-note-input"
            type="text"
            value={closingNote}
            aria-invalid={Boolean(closeNoteError)}
            onChange={(e) => onChangeClosingNote(e.target.value)}
            placeholder="ឧ. បើកប្រាក់ខែតាមធនាគារ ABA ថ្ងៃទី ០១..."
            className={getInputValidationClass(
              Boolean(closeNoteError),
              'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-[15px] focus:outline-none'
            )}
          />
          <FormFieldError message={closeNoteError} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onAttemptClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 text-[14px] font-bold cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>បញ្ជាក់ការបិទបញ្ជី &amp; ទៅរបាយការណ៍គណនេយ្យ</span>
          </button>
        </div>
      </form>
    </div>
  );
};
