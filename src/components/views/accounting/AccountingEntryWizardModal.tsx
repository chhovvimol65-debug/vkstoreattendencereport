import React from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  QrCode,
  X,
} from 'lucide-react';
import { AccountingDivisionId, AccountingEntry } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { IncomeVerificationResult } from '../../../services/accountingReport';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import {
  DEFAULT_CATEGORIES,
  DIVISION_ORDER,
  EntryWizardDraft,
  WIZARD_STEPS,
  WizardFieldErrors,
} from './accounting.logic';

interface AccountingEntryWizardModalProps {
  isOpen: boolean;
  editingEntry?: AccountingEntry | null;
  modalMode: 'income' | 'expense';
  wizardStep: number;
  isLastStep: boolean;
  entryDraft: EntryWizardDraft;
  wizardErrors: WizardFieldErrors;
  wizardFormRef: React.RefObject<HTMLFormElement | null>;
  hasValidAmount: boolean;
  numericAmount: number;
  numericActualCash: number;
  numericQrAmountKhr: number;
  previewAmountKhr: number;
  previewActualCashKhr: number;
  liveDraftVerification: IncomeVerificationResult;
  exchangeRate: number;
  divisionLabels: Record<AccountingDivisionId, string>;
  categoryOptions: Record<'income' | 'expense', string[]>;
  activeCategoryChoices: string[];
  usedDivisionsForDraftContext: Set<AccountingDivisionId>;
  isSelectedDivisionDuplicate: boolean;
  onUpdateDraft: (patch: Partial<EntryWizardDraft>) => void;
  onGoToStep: (step: number) => void;
  onStepBack: () => void;
  onRequestClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AccountingEntryWizardModal: React.FC<AccountingEntryWizardModalProps> = ({
  isOpen,
  editingEntry = null,
  modalMode,
  wizardStep,
  isLastStep,
  entryDraft,
  wizardErrors,
  wizardFormRef,
  hasValidAmount,
  numericAmount,
  numericActualCash,
  numericQrAmountKhr,
  previewAmountKhr,
  previewActualCashKhr,
  liveDraftVerification,
  exchangeRate,
  divisionLabels,
  categoryOptions,
  activeCategoryChoices,
  usedDivisionsForDraftContext,
  isSelectedDivisionDuplicate,
  onUpdateDraft,
  onGoToStep,
  onStepBack,
  onRequestClose,
  onSubmit,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-modal-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onRequestClose();
      }}
      className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-stretch md:items-center justify-center p-0 md:p-5"
    >
      <div className="bg-white rounded-none md:rounded-2xl max-w-none md:max-w-4xl w-full h-full md:h-auto md:max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl border-0 md:border md:border-slate-200">
        {/* Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-200 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-5 pb-3.5 bg-white">
          <div className="min-w-0">
            <h3 id="wizard-modal-title" className="font-bold text-slate-900 text-lg sm:text-xl truncate">
              {editingEntry
                ? entryDraft.type === 'income'
                  ? `កែប្រែចំណូល · ${editingEntry.entry_id}`
                  : `កែប្រែចំណាយ · ${editingEntry.entry_id}`
                : entryDraft.type === 'income'
                  ? 'បន្ថែមចំណូលថ្មី (Add Income)'
                  : 'បន្ថែមចំណាយថ្មី (Add Expense)'}
            </h3>
            <p className="text-[13.5px] text-slate-600 mt-0.5">
              ជំហានទី {wizardStep + 1} នៃ {WIZARD_STEPS.length} —{' '}
              <strong className="text-slate-900">{WIZARD_STEPS[wizardStep].title}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestClose}
            aria-label="បោះបង់"
            className="md:hidden min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-[13.5px] whitespace-nowrap cursor-pointer shrink-0"
          >
            បោះបង់
          </button>
          <button
            type="button"
            onClick={onRequestClose}
            aria-label="បិទផ្ទាំង"
            className="hidden md:flex min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form wraps scrollable body + sticky footer so Enter & Submit work natively */}
        <form
          ref={wizardFormRef}
          onSubmit={onSubmit}
          noValidate
          className="flex-1 min-h-0 flex flex-col"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
            {/* Compact 3-Step Progress Header */}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 p-1 bg-slate-100 rounded-xl">
              {WIZARD_STEPS.map((step) => {
                const isActive = step.id === wizardStep;
                const isCompleted =
                  (step.id === 0 && hasValidAmount && wizardStep > 0) ||
                  (step.id === 1 && wizardStep > 1 && Boolean(entryDraft.category.trim()));

                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => onGoToStep(step.id)}
                    className={`min-h-[46px] px-2.5 sm:px-3.5 py-2 rounded-lg text-left flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs border border-indigo-300'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[12px] font-mono text-slate-600">
                        ជំហានទី {step.id + 1}
                      </div>
                      <div className="text-[13px] font-bold truncate">{step.title}</div>
                    </div>
                    {isCompleted && (
                      <span
                        title="បានបំពេញរួច"
                        className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* STEP 1: AMOUNT & TYPE (Single-View Multi-Column Grid) */}
            {wizardStep === 0 && (
              <div className="space-y-3.5 sm:space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                  <div>
                    <label
                      htmlFor="wizard-type-select"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ប្រភេទប្រតិបត្តិការ (Type)
                    </label>
                    {modalMode === 'income' ? (
                      <select
                        id="wizard-type-select"
                        value="income"
                        disabled={Boolean(editingEntry)}
                        onChange={() => {
                          const nextCat =
                            categoryOptions.income[0] || DEFAULT_CATEGORIES.income[0];
                          onUpdateDraft({
                            type: 'income',
                            category: nextCat,
                            categoryTouched: false,
                          });
                        }}
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/40 text-sm font-bold text-emerald-800 focus:outline-none focus:border-emerald-500 cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                      >
                        <option value="income">ចំណូល</option>
                      </select>
                    ) : (
                      <select
                        id="wizard-type-select"
                        value="expense"
                        disabled={Boolean(editingEntry)}
                        onChange={() => {
                          const nextCat =
                            categoryOptions.expense[0] || DEFAULT_CATEGORIES.expense[0];
                          onUpdateDraft({
                            type: 'expense',
                            category: nextCat,
                            categoryTouched: false,
                          });
                        }}
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50/40 text-sm font-bold text-rose-800 focus:outline-none focus:border-rose-500 cursor-pointer disabled:opacity-80 disabled:cursor-not-allowed"
                      >
                        <option value="expense">ចំណាយ</option>
                      </select>
                    )}
                    {editingEntry && (
                      <p className="text-[11.5px] text-slate-500 mt-1">
                        ប្រភេទប្រតិបត្តិការមិនអាចប្តូរពេលកែប្រែបានទេ
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="wizard-currency-select"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      រូបិយប័ណ្ណ (Currency)
                    </label>
                    <select
                      id="wizard-currency-select"
                      value={entryDraft.currency}
                      onChange={(e) =>
                        onUpdateDraft({ currency: e.target.value as 'KHR' | 'USD' })
                      }
                      className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="KHR">ប្រាក់រៀល (KHR ៛)</option>
                      <option value="USD">ដុល្លារ (USD $)</option>
                    </select>
                  </div>
                </div>

                {entryDraft.type === 'income' ? (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/35 space-y-1.5">
                        <label
                          htmlFor="wizard-amount-input"
                          className="block text-[13.5px] font-bold text-emerald-900"
                        >
                          ១. ចំណូលសរុប ({entryDraft.currency === 'USD' ? 'USD $' : 'KHR ៛'}) <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="wizard-amount-input"
                          type="number"
                          inputMode="decimal"
                          value={entryDraft.amountStr}
                          aria-invalid={Boolean(wizardErrors.amount)}
                          onChange={(e) => onUpdateDraft({ amountStr: e.target.value })}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            window.setTimeout(() => {
                              el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            }, 140);
                          }}
                          min="0"
                          step="any"
                          placeholder={entryDraft.currency === 'USD' ? 'ឧ. 50' : 'ឧ. 200000'}
                          className={getInputValidationClass(
                            Boolean(wizardErrors.amount),
                            'w-full min-h-[46px] px-3.5 py-2 rounded-xl border bg-white text-base font-mono tabular-nums font-bold focus:outline-none'
                          )}
                        />
                        <FormFieldError message={wizardErrors.amount} />
                        <div className="text-[12.5px] font-mono tabular-nums text-emerald-800 min-h-[18px]">
                          {entryDraft.currency === 'USD' && hasValidAmount
                            ? `≈ ${formatMoney(previewAmountKhr)}`
                            : 'តួលេខចំណូលសរុប'}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-300 bg-slate-50/60 space-y-1.5">
                        <label
                          htmlFor="wizard-actual-cash-input"
                          className="block text-[13.5px] font-bold text-slate-900"
                        >
                          ២. ប្រាក់ជាក់ស្តែង ({entryDraft.currency === 'USD' ? 'USD $' : 'KHR ៛'})
                        </label>
                        <input
                          id="wizard-actual-cash-input"
                          type="number"
                          inputMode="decimal"
                          value={entryDraft.actualCashStr}
                          aria-invalid={Boolean(wizardErrors.actualCash)}
                          onChange={(e) => onUpdateDraft({ actualCashStr: e.target.value })}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            window.setTimeout(() => {
                              el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            }, 140);
                          }}
                          min="0"
                          step="any"
                          placeholder={entryDraft.currency === 'USD' ? 'ឧ. 30 ឬ 0' : 'ឧ. 150000 ឬ 0'}
                          className={getInputValidationClass(
                            Boolean(wizardErrors.actualCash),
                            'w-full min-h-[46px] px-3.5 py-2 rounded-xl border bg-white text-base font-mono tabular-nums font-bold focus:outline-none'
                          )}
                        />
                        <FormFieldError message={wizardErrors.actualCash} />
                        <div className="text-[12.5px] font-mono tabular-nums text-slate-600 min-h-[18px]">
                          {entryDraft.currency === 'USD' && numericActualCash > 0
                            ? `≈ ${formatMoney(previewActualCashKhr)}`
                            : 'សាច់ប្រាក់ទទួលបានជាក់ស្តែង'}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-sky-200 bg-sky-50/40 space-y-1.5">
                        <label
                          htmlFor="wizard-qr-amount-input"
                          className="text-[13.5px] font-bold text-sky-900 flex items-center gap-1.5"
                        >
                          <QrCode className="w-4 h-4 text-sky-700 shrink-0" />
                          <span>៣. ប្រាក់ត្រូវបាញ់ QR (KHR ៛)</span>
                        </label>
                        <input
                          id="wizard-qr-amount-input"
                          type="number"
                          inputMode="decimal"
                          value={entryDraft.qrAmountStr}
                          aria-invalid={Boolean(wizardErrors.qrAmount)}
                          onChange={(e) => onUpdateDraft({ qrAmountStr: e.target.value })}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            window.setTimeout(() => {
                              el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            }, 140);
                          }}
                          min="0"
                          step="any"
                          placeholder="ឧ. 50000 ឬ 0"
                          className={getInputValidationClass(
                            Boolean(wizardErrors.qrAmount),
                            'w-full min-h-[46px] px-3.5 py-2 rounded-xl border bg-white text-base font-mono tabular-nums font-bold focus:outline-none'
                          )}
                        />
                        <FormFieldError message={wizardErrors.qrAmount} />
                        <div className="text-[12.5px] text-sky-800 min-h-[18px]">
                          គិតជារៀល (KHR ៛) ជានិច្ច
                        </div>
                      </div>
                    </div>

                    <div
                      className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        liveDraftVerification.status === 'matched'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : liveDraftVerification.status === 'none'
                            ? 'bg-slate-50 border-slate-200 text-slate-800'
                            : 'bg-rose-50 border-rose-300 text-rose-900'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                        {liveDraftVerification.status === 'matched' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
                        ) : liveDraftVerification.status === 'none' ? (
                          <AlertCircle className="w-5 h-5 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
                        ) : (
                          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold">
                            ៤. ប្រអប់ផ្ទៀងផ្ទាត់ (ជាក់ស្តែង + បាញ់ QR ធៀប ចំណូលសរុប)
                          </div>
                          <div className="text-[12.5px] font-mono tabular-nums opacity-95 mt-0.5">
                            {formatMoney(previewActualCashKhr)} + {formatMoney(numericQrAmountKhr)} ={' '}
                            <strong>{formatMoney(liveDraftVerification.combinedReceivedKhr)}</strong>{' '}
                            | ចំណូលសរុប: <strong>{formatMoney(previewAmountKhr)}</strong>
                          </div>
                        </div>
                      </div>

                      <div
                        className={`px-3.5 py-1.5 rounded-lg text-[13.5px] font-bold whitespace-nowrap shrink-0 self-start sm:self-center ${
                          liveDraftVerification.status === 'matched'
                            ? 'bg-emerald-600 text-white'
                            : liveDraftVerification.status === 'none'
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-rose-600 text-white'
                        }`}
                      >
                        {liveDraftVerification.label}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="wizard-amount-input"
                        className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
                      >
                        ចំនួនទឹកប្រាក់ (Amount) <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="wizard-amount-input"
                        type="number"
                        inputMode="decimal"
                        value={entryDraft.amountStr}
                        aria-invalid={Boolean(wizardErrors.amount)}
                        onChange={(e) => onUpdateDraft({ amountStr: e.target.value })}
                        onFocus={(e) => {
                          const el = e.currentTarget;
                          window.setTimeout(() => {
                            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                          }, 140);
                        }}
                        min="0"
                        step="any"
                        placeholder="ឧ. 100000 ឬ 25"
                        className={getInputValidationClass(
                          Boolean(wizardErrors.amount),
                          'w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-base font-mono tabular-nums font-bold focus:outline-none'
                        )}
                      />
                      <FormFieldError message={wizardErrors.amount} />
                    </div>

                    {hasValidAmount && (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="text-slate-700 font-semibold">តម្លៃសមមូលគិតជាប្រាក់រៀល៖</span>
                        <span className="font-mono tabular-nums font-bold text-indigo-700">
                          {formatMoney(previewAmountKhr)}
                          {entryDraft.currency === 'USD' &&
                            ` (1$ = ${exchangeRate.toLocaleString('en-US')}៛)`}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* STEP 2: CATEGORY & DIVISION */}
            {wizardStep === 1 && (
              <div className="space-y-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <label className="block text-sm font-bold text-slate-800">
                      ជ្រើសរើសផ្នែក (Division) <span className="text-rose-600">*</span>
                    </label>
                    <span className="text-[12.5px] text-slate-600">
                      ផ្នែកមួយអាចបញ្ចូលបានតែ ១ ដងប៉ុណ្ណោះក្នុងមួយថ្ងៃ ({entryDraft.date})
                    </span>
                  </div>
                  <div
                    aria-invalid={Boolean(wizardErrors.division || isSelectedDivisionDuplicate)}
                    className={`grid grid-cols-3 gap-2.5 p-1.5 rounded-xl ${
                      wizardErrors.division || isSelectedDivisionDuplicate
                        ? 'bg-rose-50 ring-2 ring-rose-500/20'
                        : 'bg-slate-100'
                    }`}
                  >
                    {DIVISION_ORDER.map((id, idx) => {
                      const alreadyEntered = usedDivisionsForDraftContext.has(id);
                      const isSelected = entryDraft.division === id;

                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateDraft({ division: id })}
                          className={`min-h-[56px] px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                            alreadyEntered
                              ? isSelected
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-rose-50/70 text-rose-700 border border-rose-200 hover:bg-rose-100/70'
                              : isSelected
                                ? 'bg-indigo-600 text-white shadow-xs'
                                : 'text-slate-800 hover:bg-white/80'
                          }`}
                        >
                          <div
                            className={`text-[12px] font-mono ${
                              isSelected
                                ? alreadyEntered
                                  ? 'text-rose-100'
                                  : 'text-indigo-100'
                                : alreadyEntered
                                  ? 'text-rose-600'
                                  : 'text-slate-600'
                            }`}
                          >
                            {alreadyEntered ? 'បានបញ្ចូលរួច' : `ផ្នែកទី ${idx + 1}`}
                          </div>
                          <div className="text-[13.5px] sm:text-sm font-bold truncate">
                            {divisionLabels[id]}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <FormFieldError
                    message={
                      wizardErrors.division ||
                      (isSelectedDivisionDuplicate
                        ? `ផ្នែក "${divisionLabels[entryDraft.division]}" ត្រូវបានបញ្ចូលសម្រាប់ថ្ងៃ ${entryDraft.date} រួចហើយ! សូមជ្រើសរើសផ្នែកផ្សេង ឬផ្លាស់ប្តូរកាលបរិច្ឆេទ។`
                        : undefined)
                    }
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label
                      htmlFor="wizard-category-select"
                      className="block text-sm font-bold text-slate-800"
                    >
                      {entryDraft.type === 'income' ? 'ប្រភេទចំណូល' : 'ប្រភេទចំណាយ'} <span className="text-rose-600">*</span>
                    </label>

                    <select
                      id="wizard-category-select"
                      value={entryDraft.category}
                      aria-invalid={Boolean(wizardErrors.category)}
                      onChange={(e) =>
                        onUpdateDraft({
                          category: e.target.value,
                          categoryTouched: true,
                        })
                      }
                      className={getInputValidationClass(
                        Boolean(wizardErrors.category),
                        'w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-[15px] font-semibold focus:outline-none cursor-pointer'
                      )}
                    >
                      {activeCategoryChoices.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <FormFieldError message={wizardErrors.category} />
                  </div>

                  <div>
                    <label
                      htmlFor="wizard-date-input"
                      className="block text-sm font-bold text-slate-800 mb-2"
                    >
                      កាលបរិច្ឆេទ (Date) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="wizard-date-input"
                      type="date"
                      value={entryDraft.date}
                      aria-invalid={Boolean(wizardErrors.date)}
                      onChange={(e) => onUpdateDraft({ date: e.target.value })}
                      className={getInputValidationClass(
                        Boolean(wizardErrors.date),
                        'w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-[15px] font-mono focus:outline-none'
                      )}
                    />
                    <FormFieldError message={wizardErrors.date} />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: CONFIRM DETAILS */}
            {wizardStep === 2 && (
              <div className="space-y-5">
                <div>
                  <label
                    htmlFor="wizard-description-input"
                    className="block text-sm font-bold text-slate-800 mb-2"
                  >
                    ការពិពណ៌នាបន្ថែម (Description)
                  </label>
                  <textarea
                    id="wizard-description-input"
                    value={entryDraft.description}
                    aria-invalid={Boolean(wizardErrors.description)}
                    onChange={(e) => onUpdateDraft({ description: e.target.value })}
                    onFocus={(e) => {
                      const el = e.currentTarget;
                      window.setTimeout(() => {
                        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                      }, 140);
                    }}
                    rows={3}
                    className={getInputValidationClass(
                      Boolean(wizardErrors.description),
                      'w-full px-4 py-3 rounded-xl border text-base focus:outline-none resize-none'
                    )}
                    placeholder={`ព័ត៌មានលម្អិតសម្រាប់ ${divisionLabels[entryDraft.division]}...`}
                  />
                  <FormFieldError message={wizardErrors.description} />
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      សង្ខេបព័ត៌មានមុនរក្សាទុក
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => onGoToStep(0)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        កែទឹកប្រាក់/ប្រភេទ
                      </button>
                      <button
                        type="button"
                        onClick={() => onGoToStep(1)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        កែផ្នែក/ប្រភេទចំណូល
                      </button>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs sm:text-sm">
                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">ប្រភេទប្រតិបត្តិការ</dt>
                      <dd
                        className={`font-bold mt-0.5 ${
                          entryDraft.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {entryDraft.type === 'income' ? '+ ចំណូល (Income)' : '- ចំណាយ (Expense)'}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">
                        {entryDraft.type === 'income' ? 'ចំណូលសរុប' : 'ចំនួនទឹកប្រាក់'}
                      </dt>
                      <dd className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                        {formatMoney(numericAmount, entryDraft.currency)}
                        {entryDraft.currency === 'USD' && (
                          <span className="text-xs font-normal text-slate-500 ml-1.5">
                            (≈ {formatMoney(previewAmountKhr)})
                          </span>
                        )}
                      </dd>
                    </div>

                    {entryDraft.type === 'income' && (
                      <>
                        <div className="flex items-center justify-between sm:block">
                          <dt className="text-slate-500">ប្រាក់ជាក់ស្តែង</dt>
                          <dd className="font-mono tabular-nums font-bold text-slate-900 mt-0.5">
                            {formatMoney(numericActualCash, entryDraft.currency)}
                            {entryDraft.currency === 'USD' && numericActualCash > 0 && (
                              <span className="text-xs font-normal text-slate-500 ml-1.5">
                                (≈ {formatMoney(previewActualCashKhr)})
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between sm:block">
                          <dt className="text-slate-500">ប្រាក់ត្រូវបាញ់ QR (KHR ៛)</dt>
                          <dd className="font-mono tabular-nums font-bold text-sky-700 mt-0.5">
                            {formatMoney(numericQrAmountKhr)}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between sm:block sm:col-span-2">
                          <dt className="text-slate-500">លទ្ធផលផ្ទៀងផ្ទាត់</dt>
                          <dd
                            className={`font-bold mt-0.5 ${
                              liveDraftVerification.status === 'matched'
                                ? 'text-emerald-700'
                                : 'text-rose-600'
                            }`}
                          >
                            {liveDraftVerification.label} (ជាក់ស្តែង + QR ={' '}
                            {formatMoney(liveDraftVerification.combinedReceivedKhr)})
                          </dd>
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">ផ្នែក (Division)</dt>
                      <dd className="font-bold text-slate-900 mt-0.5">
                        {divisionLabels[entryDraft.division]}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">
                        {entryDraft.type === 'income' ? 'ប្រភេទចំណូល' : 'ប្រភេទចំណាយ'}
                      </dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{entryDraft.category}</dd>
                    </div>

                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">កាលបរិច្ឆេទ</dt>
                      <dd className="font-mono tabular-nums text-slate-800 mt-0.5">
                        {entryDraft.date}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between sm:block">
                      <dt className="text-slate-500">ការពិពណ៌នា</dt>
                      <dd className="text-slate-700 mt-0.5 truncate">
                        {entryDraft.description.trim() || '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer Actions: Back, Cancel (Desktop only), Next -> Save */}
          <div className="shrink-0 flex flex-row items-center justify-between gap-2 px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <div
              className={`${
                wizardStep > 0 ? 'flex flex-1 md:flex-initial' : 'hidden md:flex'
              } items-center gap-2 md:w-auto`}
            >
              <button
                type="button"
                onClick={onRequestClose}
                className="hidden md:inline-flex min-h-[46px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 font-bold text-sm items-center justify-center whitespace-nowrap cursor-pointer"
              >
                បោះបង់
              </button>
              {wizardStep > 0 && (
                <button
                  type="button"
                  onClick={onStepBack}
                  className="flex-1 md:flex-initial min-h-[46px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>ថយក្រោយ</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              className={`${
                wizardStep > 0 ? 'flex-1 md:flex-initial' : 'w-full md:w-auto'
              } min-h-[46px] px-6 py-2.5 rounded-xl text-white font-bold text-[15px] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                isLastStep
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              {isLastStep ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{editingEntry ? 'រក្សាទុកការកែប្រែ' : 'រក្សាទុក (Save)'}</span>
                </>
              ) : (
                <>
                  <span>បន្ទាប់ (Next)</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
