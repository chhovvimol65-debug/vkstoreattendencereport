import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Eye,
  Lock,
  Play,
  RotateCcw,
} from 'lucide-react';
import { PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getDaysInMonth, roundUpSalaryKHR } from '../../../utils/payrollFormula';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import {
  PayrollStep,
  PeriodErrors,
  PeriodTotals,
  StagedDraftEditableField,
  computeItemTotalDeductions,
} from './payroll.logic';
import { PayrollStatusBadge } from './PayrollStatusBadge';

interface PayrollStep1GenerateProps {
  monthVal: string;
  daysInMonth: number;
  fromDate: string;
  toDate: string;
  isMonthClosed: boolean;
  monthPayroll: PayrollItem[];
  monthDrafts: PayrollItem[];
  monthFinalizedItems: PayrollItem[];
  monthArchivesCount: number;
  stagedDrafts: PayrollItem[] | null;
  periodTotals: PeriodTotals;
  periodFormRef: React.RefObject<HTMLFormElement | null>;
  periodErrors: PeriodErrors;
  onMonthChange: (newMonth: string) => void;
  onQuickMonth: (which: 'this' | 'last') => void;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  onGeneratePeriod: (e?: React.FormEvent) => void;
  onUpdateStagedField: (empId: string, field: StagedDraftEditableField, value: number) => void;
  onSaveStagedDrafts: () => void;
  onDiscardStagedDrafts: () => void;
  onSetActiveStep: (step: PayrollStep) => void;
  onOpenPayrollHistory: () => void;
  onSelectPayslip: (item: PayrollItem) => void;
}

export const PayrollStep1Generate: React.FC<PayrollStep1GenerateProps> = ({
  monthVal,
  daysInMonth,
  fromDate,
  toDate,
  isMonthClosed,
  monthPayroll,
  monthDrafts,
  monthFinalizedItems,
  monthArchivesCount,
  stagedDrafts,
  periodTotals,
  periodFormRef,
  periodErrors,
  onMonthChange,
  onQuickMonth,
  onFromDateChange,
  onToDateChange,
  onGeneratePeriod,
  onUpdateStagedField,
  onSaveStagedDrafts,
  onDiscardStagedDrafts,
  onSetActiveStep,
  onOpenPayrollHistory,
  onSelectPayslip,
}) => {
  const isStagingMode = Boolean(stagedDrafts && stagedDrafts.length > 0);
  const displayedCount = isStagingMode
    ? monthFinalizedItems.length + (stagedDrafts?.length ?? 0)
    : monthPayroll.length;

  return (
    <div className="space-y-5 no-print">
      <form
        ref={periodFormRef}
        onSubmit={(e) => onGeneratePeriod(e)}
        noValidate
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg">
              ជំហានទី ១ · កំណត់កាលបរិច្ឆេទ និងគណនាប្រាក់បៀវត្សរ៍
            </h3>
            <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
              ខែ {monthVal} មាន{' '}
              <strong className="font-mono tabular-nums text-slate-900">{daysInMonth} ថ្ងៃ</strong>{' '}
              · រូបមន្ត៖ (ប្រាក់ខែគោល ÷ {daysInMonth} ថ្ងៃ) × ថ្ងៃធ្វើការ − កាត់មកយឺត (បង្គត់ឡើង 100៛) · ចេញក្រោយម៉ោងមិនគិត OT ស្វ័យប្រវត្តិ (OT=0៛ លុះត្រាកែបន្ថែមដោយ Admin)
            </p>
          </div>

          {(() => {
            const now = new Date();
            const thisStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const lastStr = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
            return (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => onQuickMonth('this')}
                  className={`min-h-[34px] px-3.5 py-1 rounded-lg text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    monthVal === thisStr
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  ខែនេះ
                </button>
                <button
                  type="button"
                  onClick={() => onQuickMonth('last')}
                  className={`min-h-[34px] px-3.5 py-1 rounded-lg text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    monthVal === lastStr
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  ខែមុន
                </button>
              </div>
            );
          })()}
        </div>

        {/* Row 1: Dedicated 3-Column Date Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div>
            <label
              htmlFor="payroll-month-input"
              className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
            >
              ខែគណនា (Month) <span className="text-rose-600">*</span>
            </label>
            <input
              id="payroll-month-input"
              type="month"
              value={monthVal}
              aria-invalid={Boolean(periodErrors.monthVal)}
              onChange={(e) => onMonthChange(e.target.value)}
              className={getInputValidationClass(
                Boolean(periodErrors.monthVal),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[14.5px] font-mono tabular-nums focus:outline-none'
              )}
            />
            <FormFieldError message={periodErrors.monthVal} />
          </div>

          <div>
            <label
              htmlFor="payroll-from-input"
              className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
            >
              ចាប់ពីថ្ងៃ (From) <span className="text-rose-600">*</span>
            </label>
            <input
              id="payroll-from-input"
              type="date"
              value={fromDate}
              aria-invalid={Boolean(periodErrors.fromDate)}
              onChange={(e) => onFromDateChange(e.target.value)}
              className={getInputValidationClass(
                Boolean(periodErrors.fromDate),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[14.5px] font-mono tabular-nums focus:outline-none'
              )}
            />
            <FormFieldError message={periodErrors.fromDate} />
          </div>

          <div>
            <label
              htmlFor="payroll-to-input"
              className="block text-[13.5px] font-bold text-slate-800 mb-1.5"
            >
              រហូតដល់ថ្ងៃ (To) <span className="text-rose-600">*</span>
            </label>
            <input
              id="payroll-to-input"
              type="date"
              value={toDate}
              aria-invalid={Boolean(periodErrors.toDate)}
              onChange={(e) => onToDateChange(e.target.value)}
              className={getInputValidationClass(
                Boolean(periodErrors.toDate),
                'w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-[14.5px] font-mono tabular-nums focus:outline-none'
              )}
            />
            <FormFieldError message={periodErrors.toDate} />
          </div>
        </div>

        {/* Row 2: Full-Width Action Footer */}
        <div className="border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isMonthClosed}
            title={
              isMonthClosed
                ? `ខែ ${monthVal} បានគណនា និងបិទបញ្ជីរួចហើយ`
                : monthDrafts.length > 0
                  ? `គណនាឡើងវិញសម្រាប់ខែ ${monthVal}`
                  : `គណនាប្រាក់ខែសម្រាប់ខែ ${monthVal}`
            }
            className={`w-full min-h-[46px] px-6 py-2.5 rounded-xl font-bold text-[14.5px] inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              isMonthClosed
                ? 'bg-slate-100 border border-slate-200 text-slate-500 cursor-not-allowed'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-xs'
            }`}
          >
            {isMonthClosed ? (
              <>
                <Lock className="w-4 h-4 shrink-0" />
                <span>បានគណនា &amp; បិទបញ្ជីរួច ({monthVal})</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-white shrink-0" />
                <span>
                  {monthDrafts.length > 0 || isStagingMode
                    ? `គណនាឡើងវិញ (${monthVal})`
                    : `គណនា Payroll (${monthVal})`}
                </span>
              </>
            )}
          </button>
        </div>

        {isMonthClosed ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-[13.5px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                ខែ <strong className="font-mono">{monthVal}</strong> ត្រូវបានគណនា និងបិទបញ្ជីជាផ្លូវការរួចហើយ (
                <span className="font-mono tabular-nums font-bold">
                  {monthPayroll.length || monthArchivesCount}
                </span>{' '}
                នាក់) — ប៊ូតុងគណនាត្រូវបានចាក់សោដើម្បីការពារទិន្នន័យ។
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSetActiveStep('step4')}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                មើលរបាយការណ៍គណនេយ្យ
              </button>
              <button
                type="button"
                onClick={onOpenPayrollHistory}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                ប្រវត្តិប្រាក់បៀវត្សរ៍
              </button>
            </div>
          </div>
        ) : isStagingMode ? (
          <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-[13.5px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-indigo-700 shrink-0" />
              <span>
                កំពុងស្ថិតក្នុងទម្រង់កែប្រែបណ្តោះអាសន្ន ({stagedDrafts?.length ?? 0} នាក់) — កែតួលេខប្រាក់ខែផ្ទាល់ក្នុងតារាងខាងក្រោម រួចចុច <strong>រក្សាទុកប្រាក់ខែ</strong> ដើម្បីរក្សាទុកទៅប្រព័ន្ធ។
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDiscardStagedDrafts}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>បោះបង់</span>
              </button>
              <button
                type="button"
                onClick={onSaveStagedDrafts}
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Check className="w-4 h-4" />
                <span>រក្សាទុកប្រាក់ខែ ({stagedDrafts?.length ?? 0} នាក់)</span>
              </button>
            </div>
          </div>
        ) : monthDrafts.length > 0 ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[13.5px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                ខែ <strong className="font-mono">{monthVal}</strong> ធ្លាប់បានគណនារួចហើយ — បច្ចុប្បន្នមាន Draft ចំនួន{' '}
                <strong className="font-mono tabular-nums">{monthDrafts.length} នាក់</strong>
                {monthFinalizedItems.length > 0
                  ? ` និង Finalized ${monthFinalizedItems.length} នាក់`
                  : ''}
                ។ អ្នកអាចពិនិត្យនៅជំហានទី ២ ឬចុចគណនាឡើងវិញដើម្បីកែតួលេខបុគ្គលិកមុនរក្សាទុក។
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSetActiveStep('step2')}
              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
            >
              ទៅជំហានទី ២ · ផ្ញើ Payslip
            </button>
          </div>
        ) : null}
      </form>

      {/* Clean 4-Column KPI Strip (Live updates while editing staged drafts) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-bold block">បុគ្គលិកក្នុងខែ {monthVal}</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {displayedCount} <span className="text-sm font-sans font-semibold text-slate-600">នាក់</span>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-bold block">ប្រាក់ខែដុលសរុប (Gross)</span>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatMoney(periodTotals.gross)}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-bold block">ការកាត់ទុកសរុប (Deduct)</span>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            - {formatMoney(periodTotals.deductions)}
          </div>
          {periodTotals.lateDeduction > 0 && (
            <div className="text-[12px] font-mono tabular-nums text-amber-800 mt-0.5">
              មកយឺត -{formatMoney(periodTotals.lateDeduction)}
            </div>
          )}
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-bold block">សរុបសុទ្ធត្រូវបើក (Net Pay)</span>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatMoney(periodTotals.net)}
          </div>
        </div>
      </div>

      {/* Full-Width Preview / Inline Edit Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-900 text-base">
              {isStagingMode
                ? `តារាងកែប្រែប្រាក់ខែមុនរក្សាទុក (${monthVal})`
                : `លទ្ធផលគណនាប្រាក់ខែបឋម (${monthVal})`}
            </h4>
            <p className="text-[13.5px] text-slate-600 mt-0.5">
              {isStagingMode
                ? `កែតួលេខផ្ទាល់ក្នុងតារាង (${stagedDrafts?.length ?? 0} នាក់) · Net Salary គណនាដោយស្វ័យប្រវត្តិ · ចេញក្រោយម៉ោងមិនគិត OT ស្វ័យប្រវត្តិ`
                : `Draft ${monthDrafts.length} នាក់ · Finalized ${monthFinalizedItems.length} នាក់`}
            </p>
          </div>

          {isStagingMode ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDiscardStagedDrafts}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold text-[13.5px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>បោះបង់</span>
              </button>
              <button
                type="button"
                onClick={onSaveStagedDrafts}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[13.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>រក្សាទុកប្រាក់ខែ ({stagedDrafts?.length ?? 0} នាក់)</span>
              </button>
            </div>
          ) : (
            monthPayroll.length > 0 && (
              <button
                type="button"
                onClick={() => onSetActiveStep('step2')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-[13.5px] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span>បន្តទៅជំហានទី ២ · ពិនិត្យ &amp; ផ្ញើ Payslip</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            )
          )}
        </div>

        {isStagingMode && stagedDrafts ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 text-[12.5px] font-bold border-b border-slate-200 whitespace-nowrap">
                  <th className="py-3 px-3">បុគ្គលិក</th>
                  <th className="py-3 px-2.5 text-center">ថ្ងៃធ្វើការ</th>
                  <th className="py-3 px-2.5 text-right">ប្រាក់គោល (៛)</th>
                  <th className="py-3 px-2.5 text-right">ប្រាក់គណនា (៛)</th>
                  <th className="py-3 px-2.5 text-right">ឧបត្ថម្ភ (៛)</th>
                  <th className="py-3 px-2.5 text-right">OT ដោយដៃ (៛)</th>
                  <th className="py-3 px-2.5 text-right text-amber-800">កាត់មកយឺត (៛)</th>
                  <th className="py-3 px-2.5 text-right">ប.ស.ស (៛)</th>
                  <th className="py-3 px-2.5 text-right">ពន្ធ (៛)</th>
                  <th className="py-3 px-2.5 text-right">កម្ចី (៛)</th>
                  <th className="py-3 px-2.5 text-right">កាត់ផ្សេងៗ (៛)</th>
                  <th className="py-3 px-3 text-right">សុទ្ធ Net (៛)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stagedDrafts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{p.emp_name}</div>
                      <div className="text-[11.5px] font-mono text-indigo-700">
                        {p.emp_id} · {p.department}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        max={daysInMonth}
                        step={0.25}
                        aria-label={`ថ្ងៃធ្វើការ ${p.emp_name}`}
                        value={p.days_worked}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'days_worked', Number(e.target.value))
                        }
                        className="w-20 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`ប្រាក់គោល ${p.emp_name}`}
                        value={p.base_salary}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'base_salary', Number(e.target.value))
                        }
                        className="w-28 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`ប្រាក់គណនា ${p.emp_name}`}
                        value={p.calculated_salary}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'calculated_salary', Number(e.target.value))
                        }
                        className="w-28 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`ឧបត្ថម្ភ ${p.emp_name}`}
                        value={p.allowances}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'allowances', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`OT ${p.emp_name}`}
                        value={p.ot_pay}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'ot_pay', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`កាត់មកយឺត ${p.emp_name}`}
                        value={p.late_deduction ?? 0}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'late_deduction', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-amber-300 bg-amber-50/50 text-right font-mono tabular-nums text-[13px] text-amber-900 focus:outline-none focus:border-amber-600"
                      />
                      {(p.late_minutes_total ?? 0) > 0 && (
                        <div className="text-[11px] font-mono text-amber-800 text-right mt-0.5">
                          យឺត {p.late_minutes_total} នាទី
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`បសស ${p.emp_name}`}
                        value={p.nssf_deduction}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'nssf_deduction', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`ពន្ធ ${p.emp_name}`}
                        value={p.tax_deduction}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'tax_deduction', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`កម្ចី ${p.emp_name}`}
                        value={p.loan_deduction}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'loan_deduction', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`កាត់ផ្សេងៗ ${p.emp_name}`}
                        value={p.other_deductions}
                        onChange={(e) =>
                          onUpdateStagedField(p.emp_id, 'other_deductions', Number(e.target.value))
                        }
                        className="w-24 min-h-[36px] px-2 py-1 rounded-lg border border-slate-300 text-right font-mono tabular-nums text-[13px] bg-white focus:outline-none focus:border-indigo-600"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                      {formatMoney(p.net_salary)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13.5px] border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200 whitespace-nowrap">
                  <th className="py-3.5 px-4">កូដ</th>
                  <th className="py-3.5 px-4">ឈ្មោះបុគ្គលិក</th>
                  <th className="py-3.5 px-4">នាយកដ្ឋាន</th>
                  <th className="py-3.5 px-4 text-center">ថ្ងៃធ្វើការ</th>
                  <th className="py-3.5 px-4 text-right">Base Salary</th>
                  <th className="py-3.5 px-4 text-right">ប្រាក់/ថ្ងៃ</th>
                  <th className="py-3.5 px-4 text-right">បន្ថែម / OT</th>
                  <th className="py-3.5 px-4 text-right text-amber-800">កាត់មកយឺត</th>
                  <th className="py-3.5 px-4 text-right">កាត់ទុកសរុប</th>
                  <th className="py-3.5 px-4 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                  <th className="py-3.5 px-4">ស្ថានភាព</th>
                  <th className="py-3.5 px-4 text-center">មើល</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthPayroll.length > 0 ? (
                  monthPayroll.map((p) => {
                    const rowDaysInMonth = getDaysInMonth(p.month_year);
                    const dailyRate =
                      rowDaysInMonth > 0
                        ? roundUpSalaryKHR((Number(p.base_salary) || 0) / rowDaysInMonth)
                        : 0;
                    const extra = (Number(p.allowances) || 0) + (Number(p.ot_pay) || 0);
                    const lateDed = Number(p.late_deduction) || 0;
                    const deduct = computeItemTotalDeductions(p);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-indigo-600 whitespace-nowrap">
                          {p.emp_id}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                          {p.emp_name}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {p.department}
                        </td>
                        <td className="py-3 px-4 text-center font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                          <div>
                            {p.days_worked} / {rowDaysInMonth} ថ្ងៃ
                          </div>
                          {((p.paid_day_off_days ?? 0) > 0 || (p.scan_days ?? 0) > 0) && (
                            <div className="text-[12px] font-medium text-sky-700 mt-0.5">
                              ស្កេន {p.scan_days ?? 0}
                              {(p.paid_day_off_days ?? 0) > 0 ? ` + Off ${p.paid_day_off_days}` : ''}
                            </div>
                          )}
                          {(p.unpaid_day_off_days ?? 0) > 0 && (
                            <div className="text-[12px] font-medium text-amber-800">
                              Off លើសកូតា {p.unpaid_day_off_days}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatMoney(p.base_salary)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatMoney(dailyRate)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          +{formatMoney(extra)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                          <div>{lateDed > 0 ? `-${formatMoney(lateDed)}` : formatMoney(0)}</div>
                          {(p.late_minutes_total ?? 0) > 0 && (
                            <div className="text-[11.5px] text-slate-500">
                              {p.late_minutes_total} នាទី
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                          <div>-{formatMoney(deduct)}</div>
                          {Number(p.loan_deduction) > 0 && (
                            <div className="text-[12px] text-amber-800 font-medium">
                              កម្ចី -{formatMoney(p.loan_deduction)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                          {formatMoney(p.net_salary)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <PayrollStatusBadge item={p} />
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectPayslip(p)}
                            className="min-h-[36px] px-3 py-1 rounded-lg text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-1.5 text-[13px] font-bold cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                            <span>Payslip</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={12} className="py-14 px-6 text-center text-sm text-slate-600">
                      មិនទាន់មានទិន្នន័យគណនាសម្រាប់ខែ {monthVal} ទេ — សូមចុចប៊ូតុង{' '}
                      <strong className="text-slate-800">គណនា Payroll ({monthVal})</strong> ខាងលើ។
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
