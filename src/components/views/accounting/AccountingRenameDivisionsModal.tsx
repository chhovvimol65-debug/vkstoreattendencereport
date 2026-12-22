import React from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, X } from 'lucide-react';
import { AccountingDivisionId } from '../../../types';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { DEFAULT_DIV_NAMES, DIVISION_ORDER } from './accounting.logic';

interface AccountingRenameDivisionsModalProps {
  isOpen: boolean;
  renameFormRef: React.RefObject<HTMLFormElement | null>;
  divNameDrafts: Record<AccountingDivisionId, string>;
  renameErrors: Partial<Record<AccountingDivisionId, string>>;
  onChangeDraft: (id: AccountingDivisionId, val: string) => void;
  onResetDefaults: () => void;
  onAttemptClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AccountingRenameDivisionsModal: React.FC<AccountingRenameDivisionsModalProps> = ({
  isOpen,
  renameFormRef,
  divNameDrafts,
  renameErrors,
  onChangeDraft,
  onResetDefaults,
  onAttemptClose,
  onSubmit,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onAttemptClose();
      }}
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
          <div>
            <h3 className="font-bold text-slate-900 text-lg">
              កែឈ្មោះផ្នែកគណនេយ្យទាំង ៣
            </h3>
            <p className="text-[13px] text-slate-600 mt-0.5">
              ឈ្មោះថ្មីនឹងបង្ហាញលើកាតសរុប តារាង និងឯកសារ Export ទាំងអស់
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

        <form
          ref={renameFormRef}
          onSubmit={onSubmit}
          noValidate
          className="space-y-4"
        >
          {DIVISION_ORDER.map((id, idx) => (
            <div key={id}>
              <label
                htmlFor={`rename-div-${id}`}
                className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
              >
                ឈ្មោះផ្នែកទី {idx + 1} (លំនាំដើម៖ {DEFAULT_DIV_NAMES[id]}) <span className="text-rose-600">*</span>
              </label>
              <input
                id={`rename-div-${id}`}
                type="text"
                value={divNameDrafts[id]}
                aria-invalid={Boolean(renameErrors[id])}
                onChange={(e) => onChangeDraft(id, e.target.value)}
                placeholder={DEFAULT_DIV_NAMES[id]}
                className={getInputValidationClass(
                  Boolean(renameErrors[id]),
                  'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[15px] font-semibold focus:outline-none'
                )}
              />
              <FormFieldError message={renameErrors[id]} />
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onResetDefaults}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>ដាក់ឈ្មោះដើមវិញ</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAttemptClose}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 text-[13.5px] font-bold cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>រក្សាទុកឈ្មោះ</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
