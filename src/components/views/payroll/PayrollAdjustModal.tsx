import React from 'react';
import { Send, SlidersHorizontal, X, XCircle } from 'lucide-react';
import { EmployeeLoan, PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getDaysInMonth, roundUpSalaryKHR } from '../../../utils/payrollFormula';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { AdjustErrors, MissedShiftDate, PayrollAdjustPayload } from './payroll.logic';

interface PayrollAdjustModalProps {
  adjustingItem: PayrollItem;
  adjustForm: PayrollAdjustPayload;
  adjustReason: string;
  adjustErrors: AdjustErrors;
  adjustGross: number;
  adjustDeductions: number;
  adjustNet: number;
  adjustingMissedShiftDates: MissedShiftDate[];
  loans: EmployeeLoan[];
  adjustFormRef: React.RefObject<HTMLFormElement | null>;
  onUpdateField: <K extends keyof PayrollAdjustPayload>(key: K, value: number) => void;
  onChangeReason: (reason: string) => void;
  onRecalculateFromDays: () => void;
  onNudgeDaysWorked: (delta: number) => void;
  onAttemptClose: () => void;
  onSaveAdjustment: (resend: boolean) => void;
}

export const PayrollAdjustModal: React.FC<PayrollAdjustModalProps> = ({
  adjustingItem,
  adjustForm,
  adjustReason,
  adjustErrors,
  adjustGross,
  adjustDeductions,
  adjustNet,
  adjustingMissedShiftDates,
  loans,
  adjustFormRef,
  onUpdateField,
  onChangeReason,
  onRecalculateFromDays,
  onNudgeDaysWorked,
  onAttemptClose,
  onSaveAdjustment,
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
        ref={adjustFormRef}
        onSubmit={(e) => {
          e.preventDefault();
          onSaveAdjustment(false);
        }}
        noValidate
        className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>កែតម្រូវ Pay Slip ដោយផ្ទាល់ (Admin Adjustment)</span>
            </h3>
            <div className="text-[13.5px] text-slate-600 mt-1 flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-900">{adjustingItem.emp_name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold">{adjustingItem.emp_id}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">ខែ {adjustingItem.month_year}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold">Base {formatMoney(adjustingItem.base_salary)}</span>
            </div>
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

        {adjustingItem.review_status === 'Rejected' && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-[13.5px] text-rose-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>មូលហេតុដែលបុគ្គលិកបដិសេធ៖</span>
            </div>
            <div className="pl-5 text-rose-800 font-medium">
              {adjustingItem.employee_comment || 'មិនបានបញ្ជាក់មតិយោបល់'}
            </div>
          </div>
        )}

        {/* Worked Days Breakdown & Missed-Shift Alert */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[13px] text-slate-700 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
            <span>
              ប្រភពដើម៖ ស្កេន <strong className="text-slate-900">{adjustingItem.scan_days ?? 0}</strong> ថ្ងៃ + Day Off{' '}
              <strong className="text-slate-900">{adjustingItem.paid_day_off_days ?? 0}</strong> ថ្ងៃ
            </span>
            <span className="text-xs text-slate-500">ច្បាប់ឈប់សម្រាកទាំងអស់ = 0 ៛</span>
          </div>
          {adjustingMissedShiftDates.length > 0 && (
            <div className="text-xs text-amber-900 font-medium pt-0.5">
              មានថ្ងៃស្កេនមិនគ្រប់វេន (0.5 ថ្ងៃ)៖{' '}
              <span className="font-mono tabular-nums">
                {adjustingMissedShiftDates
                  .map((m) => `${m.date} (${m.scanned}/${m.expected} វេន)`)
                  .join(', ')}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13.5px]">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="adjust-days-input" className="font-bold text-slate-800">
                ថ្ងៃធ្វើការ (Days Worked) <span className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                onClick={onRecalculateFromDays}
                className="text-[13px] font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                គណនាប្រាក់ខែតាមថ្ងៃ
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNudgeDaysWorked(-0.5)}
                className="min-h-[44px] px-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                -0.5d
              </button>
              <input
                id="adjust-days-input"
                type="number"
                min={0}
                max={getDaysInMonth(adjustingItem.month_year)}
                step={0.25}
                value={adjustForm.days_worked}
                aria-invalid={Boolean(adjustErrors.days_worked)}
                onChange={(e) => onUpdateField('days_worked', Number(e.target.value))}
                className={getInputValidationClass(
                  Boolean(adjustErrors.days_worked),
                  'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
                )}
              />
              <button
                type="button"
                onClick={() => onNudgeDaysWorked(0.5)}
                className="min-h-[44px] px-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-mono text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                +0.5d
              </button>
            </div>
            <FormFieldError message={adjustErrors.days_worked} />
            <div className="text-[12.5px] text-slate-600 mt-1 font-mono tabular-nums">
              {(() => {
                const mDays = getDaysInMonth(adjustingItem.month_year);
                const dRate =
                  mDays > 0
                    ? roundUpSalaryKHR((Number(adjustingItem.base_salary) || 0) / mDays)
                    : 0;
                return `1 ថ្ងៃ = ${formatMoney(dRate)} · 0.5 ថ្ងៃ = ${formatMoney(roundUpSalaryKHR(dRate * 0.5))} (÷ ${mDays} ថ្ងៃ)`;
              })()}
            </div>
          </div>

          <div>
            <label htmlFor="adjust-calc-salary" className="block font-bold text-slate-800 mb-1.5">
              ប្រាក់ខែគណនាតាមថ្ងៃ (Calculated Salary ៛)
            </label>
            <input
              id="adjust-calc-salary"
              type="number"
              min={0}
              value={adjustForm.calculated_salary}
              aria-invalid={Boolean(adjustErrors.calculated_salary)}
              onChange={(e) => onUpdateField('calculated_salary', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.calculated_salary),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.calculated_salary} />
          </div>

          <div>
            <label htmlFor="adjust-allowances" className="block font-bold text-slate-800 mb-1.5">
              ប្រាក់ឧបត្ថម្ភផ្សេងៗ (Allowances ៛)
            </label>
            <input
              id="adjust-allowances"
              type="number"
              min={0}
              value={adjustForm.allowances}
              aria-invalid={Boolean(adjustErrors.allowances)}
              onChange={(e) => onUpdateField('allowances', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.allowances),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.allowances} />
          </div>

          <div>
            <label htmlFor="adjust-ot" className="block font-bold text-slate-800 mb-1.5">
              ប្រាក់ថែមម៉ោង (OT Pay ៛)
            </label>
            <input
              id="adjust-ot"
              type="number"
              min={0}
              value={adjustForm.ot_pay}
              aria-invalid={Boolean(adjustErrors.ot_pay)}
              onChange={(e) => onUpdateField('ot_pay', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.ot_pay),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.ot_pay} />
            <p className="text-[12px] text-slate-500 mt-1">
              ចេញក្រោយម៉ោងមិនគិត OT ស្វ័យប្រវត្តិទេ (0 ៛) លុះត្រាកំណត់ដោយ Admin។
            </p>
          </div>

          <div>
            <label htmlFor="adjust-late-deduction" className="block font-bold text-amber-900 mb-1.5">
              កាត់ប្រាក់មកយឺត (Late Deduction ៛)
            </label>
            <input
              id="adjust-late-deduction"
              type="number"
              min={0}
              value={adjustForm.late_deduction}
              aria-invalid={Boolean(adjustErrors.late_deduction)}
              onChange={(e) => onUpdateField('late_deduction', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.late_deduction),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.late_deduction} />
            <p className="text-[12px] text-slate-600 mt-1 font-mono tabular-nums">
              យឺតសរុបក្នុងខែ៖ {adjustingItem.late_minutes_total ?? 0} នាទី (បង្គត់ឡើង 100 ៛)
            </p>
          </div>

          <div>
            <label htmlFor="adjust-nssf" className="block font-bold text-slate-800 mb-1.5">
              វិភាគទាន ប.ស.ស (NSSF Deduction ៛)
            </label>
            <input
              id="adjust-nssf"
              type="number"
              min={0}
              value={adjustForm.nssf_deduction}
              aria-invalid={Boolean(adjustErrors.nssf_deduction)}
              onChange={(e) => onUpdateField('nssf_deduction', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.nssf_deduction),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.nssf_deduction} />
          </div>

          <div>
            <label htmlFor="adjust-tax" className="block font-bold text-slate-800 mb-1.5">
              ពន្ធលើប្រាក់បៀវត្សរ៍ (Tax Deduction ៛)
            </label>
            <input
              id="adjust-tax"
              type="number"
              min={0}
              value={adjustForm.tax_deduction}
              aria-invalid={Boolean(adjustErrors.tax_deduction)}
              onChange={(e) => onUpdateField('tax_deduction', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.tax_deduction),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.tax_deduction} />
          </div>

          <div>
            <label htmlFor="adjust-loan" className="block font-bold text-slate-800 mb-1.5">
              កាត់ប្រាក់កម្ចី / បុរេប្រទាន (Loan Deduction ៛)
            </label>
            <input
              id="adjust-loan"
              type="number"
              min={0}
              value={adjustForm.loan_deduction}
              aria-invalid={Boolean(adjustErrors.loan_deduction)}
              onChange={(e) => onUpdateField('loan_deduction', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.loan_deduction),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.loan_deduction} />
            {(() => {
              const activeBalance = loans
                .filter(
                  (l) =>
                    l.emp_id === adjustingItem.emp_id &&
                    l.status === 'Active' &&
                    (Number(l.remaining_balance) || 0) > 0
                )
                .reduce((sum, l) => sum + (Number(l.remaining_balance) || 0), 0);
              if (activeBalance <= 0) return null;
              const exceedsBalance = (Number(adjustForm.loan_deduction) || 0) > activeBalance;
              return (
                <p
                  className={`mt-1.5 text-[12.5px] font-semibold ${
                    exceedsBalance ? 'text-amber-800' : 'text-slate-600'
                  }`}
                >
                  សមតុល្យប្រាក់កម្ចីកំពុងជំពាក់៖{' '}
                  <span className="font-mono font-bold">{formatMoney(activeBalance)}</span>
                  {exceedsBalance && ' · ប្រយ័ត្ន៖ តម្លៃកាត់លើសពីសមតុល្យកម្ចីនៅសល់!'}
                </p>
              );
            })()}
          </div>

          <div>
            <label htmlFor="adjust-other" className="block font-bold text-slate-800 mb-1.5">
              ការកាត់ទុកផ្សេងៗ (Other Deductions ៛)
            </label>
            <input
              id="adjust-other"
              type="number"
              min={0}
              value={adjustForm.other_deductions}
              aria-invalid={Boolean(adjustErrors.other_deductions)}
              onChange={(e) => onUpdateField('other_deductions', Number(e.target.value))}
              className={getInputValidationClass(
                Boolean(adjustErrors.other_deductions),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border font-mono tabular-nums text-[15px] focus:outline-none'
              )}
            />
            <FormFieldError message={adjustErrors.other_deductions} />
          </div>
        </div>

        <div>
          <label htmlFor="adjust-reason" className="block text-[13.5px] font-bold text-slate-800 mb-1.5">
            មូលហេតុ / កំណត់សម្គាល់ការកែតម្រូវ (Optional)
          </label>
          <textarea
            id="adjust-reason"
            rows={2}
            value={adjustReason}
            aria-invalid={Boolean(adjustErrors.reason)}
            onChange={(e) => onChangeReason(e.target.value)}
            placeholder="ឧ. កែតម្រូវថ្ងៃធ្វើការ និងប្រាក់ថែមម៉ោងតាមសំណើបុគ្គលិក..."
            className={getInputValidationClass(
              Boolean(adjustErrors.reason),
              'w-full px-3.5 py-2.5 rounded-xl border text-[14.5px] focus:outline-none resize-none'
            )}
          />
          <FormFieldError message={adjustErrors.reason} />
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-3 gap-3 text-[13.5px]">
          <div>
            <span className="text-slate-600 font-semibold block">ចំណូលដុល (Gross)</span>
            <span className="font-mono tabular-nums font-bold text-slate-900 text-base">
              {formatMoney(adjustGross)}
            </span>
          </div>
          <div>
            <span className="text-slate-600 font-semibold block">ការកាត់ទុកសរុប</span>
            <span className="font-mono tabular-nums font-bold text-rose-700 text-base">
              - {formatMoney(adjustDeductions)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-slate-600 font-semibold block">ប្រាក់ខែសុទ្ធថ្មី (Net)</span>
            <span className="font-mono tabular-nums font-bold text-emerald-700 text-lg">
              {formatMoney(adjustNet)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onAttemptClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 text-[14px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            បោះបង់
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[14px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            រក្សាទុកការកែតម្រូវ
          </button>
          <button
            type="button"
            onClick={() => onSaveAdjustment(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[14px] font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>រក្សាទុក &amp; ផ្ញើទៅបុគ្គលិកម្តងទៀត</span>
          </button>
        </div>
      </form>
    </div>
  );
};
