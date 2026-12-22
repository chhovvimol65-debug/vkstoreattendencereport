import React from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  History,
  Lock,
} from 'lucide-react';
import { PayrollArchive, PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getDaysInMonth } from '../../../utils/payrollFormula';
import { PayrollStep, PeriodTotals } from './payroll.logic';
import { PayrollStatusBadge } from './PayrollStatusBadge';

interface PayrollStep3CloseProps {
  monthVal: string;
  isMonthClosed: boolean;
  canGenerate: boolean;
  canFinalize: boolean;
  canViewModHistory: boolean;
  monthPayroll: PayrollItem[];
  monthDrafts: PayrollItem[];
  monthFinalizedCount: number;
  approvedCount: number;
  pendingReviewCount: number;
  unsentDraftCount: number;
  rejectedCount: number;
  periodTotals: PeriodTotals;
  displayedArchives: PayrollArchive[];
  totalArchiveCount: number;
  showAllArchiveMonths: boolean;
  onToggleShowAllArchiveMonths: () => void;
  onOpenStep4Finalized: () => void;
  onOpenCloseModal: () => void;
  onSetActiveStep: (step: PayrollStep) => void;
  onFinalizeOne: (item: PayrollItem) => void;
  onSelectPayslip: (item: PayrollArchive) => void;
  onOpenModHistoryFor: (payrollId: string) => void;
}

export const PayrollStep3Close: React.FC<PayrollStep3CloseProps> = ({
  monthVal,
  isMonthClosed,
  canGenerate,
  canFinalize,
  canViewModHistory,
  monthPayroll,
  monthDrafts,
  monthFinalizedCount,
  approvedCount,
  pendingReviewCount,
  unsentDraftCount,
  rejectedCount,
  periodTotals,
  displayedArchives,
  totalArchiveCount,
  showAllArchiveMonths,
  onToggleShowAllArchiveMonths,
  onOpenStep4Finalized,
  onOpenCloseModal,
  onSetActiveStep,
  onFinalizeOne,
  onSelectPayslip,
  onOpenModHistoryFor,
}) => {
  return (
    <div className="space-y-6 no-print">
      {/* Dedicated Period Close & Lock Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Lock className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>ជំហានទី ៣ · បិទបញ្ជីប្រាក់ខែប្រចាំខែ ({monthVal})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              ពិនិត្យបញ្ជីមុនពេលបិទចាក់សោ រួចចុចបិទរបាយការណ៍ដើម្បីរៀបចំរបាយការណ៍ផ្លូវការជូនផ្នែកគណនេយ្យ
            </p>
          </div>

          {isMonthClosed ? (
            <button
              type="button"
              onClick={onOpenStep4Finalized}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>បើករបាយការណ៍គណនេយ្យ (ជំហានទី ៤)</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            canFinalize &&
            monthDrafts.length > 0 && (
              <button
                type="button"
                onClick={onOpenCloseModal}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Lock className="w-4 h-4 shrink-0" />
                <span>បិទបញ្ជីប្រាក់ខែ &amp; រៀបចំរបាយការណ៍គណនេយ្យ</span>
              </button>
            )
          )}
        </div>

        {/* Period Status Notice */}
        {monthPayroll.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3">
            <span>
              មិនទាន់មានទិន្នន័យគណនាប្រាក់ខែសម្រាប់ខែ <strong className="font-mono">{monthVal}</strong> នៅឡើយទេ។
            </span>
            {canGenerate && (
              <button
                type="button"
                onClick={() => onSetActiveStep('step1')}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs whitespace-nowrap cursor-pointer"
              >
                ទៅគណនាប្រាក់ខែ (ជំហានទី ១)
              </button>
            )}
          </div>
        ) : isMonthClosed ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                បញ្ជីប្រាក់ខែខែ {monthVal} ត្រូវបានបិទ និងចាក់សោរួចរាល់ហើយ ({monthFinalizedCount} នាក់)
              </div>
              <p className="text-xs text-emerald-800 mt-0.5">
                អ្នកអាចចូលទៅជំហានទី ៤ ដើម្បីទាញយក PDF / Excel ឬព្រីនរបាយការណ៍ផ្លូវការជូនគណនេយ្យបានភ្លាមៗ។
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Pre-Close Verification Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-slate-500 block">បុគ្គលិកសរុបក្នុងខែ</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 text-lg mt-1 block">
                  {monthPayroll.length} នាក់
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-slate-500 block">បុគ្គលិកយល់ព្រមរួច</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 text-lg mt-1 block">
                  {approvedCount} / {monthPayroll.length}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-slate-500 block">រង់ចាំ / មិនទាន់ផ្ញើ / បដិសេធ</span>
                <span
                  className={`font-mono tabular-nums font-bold text-lg mt-1 block ${
                    pendingReviewCount + unsentDraftCount + rejectedCount > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {pendingReviewCount + unsentDraftCount + rejectedCount} នាក់
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-slate-500 block">សរុបប្រាក់ខែសុទ្ធត្រូវបិទ</span>
                <span className="font-mono tabular-nums font-bold text-indigo-700 text-lg mt-1 block">
                  {formatMoney(periodTotals.net)}
                </span>
              </div>
            </div>

            {(rejectedCount > 0 || pendingReviewCount > 0 || unsentDraftCount > 0) && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    បច្ចុប្បន្ននៅមានបុគ្គលិក {unsentDraftCount} នាក់មិនទាន់ផ្ញើ Payslip, {pendingReviewCount} នាក់កំពុងរង់ចាំ និង {rejectedCount} នាក់បានបដិសេធ។ ប្រសិនបើអ្នកចុចបិទបញ្ជីឥឡូវនេះ ធាតុ Draft ទាំងអស់នឹងត្រូវចាក់សោជា Finalized ស្វ័យប្រវត្តិ។
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSetActiveStep('step2')}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  ត្រឡប់ពិនិត្យជំហានទី ២
                </button>
              </div>
            )}
          </>
        )}

        {/* Individual Draft Lock Table (when still drafts) */}
        {monthDrafts.length > 0 && canFinalize && (
          <div className="border-t border-slate-100 pt-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-700">
              ធាតុ Draft ដែលរង់ចាំបិទបញ្ជី ({monthDrafts.length} នាក់)
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-[13.5px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200 whitespace-nowrap">
                    <th className="py-3 px-3.5">កូដ</th>
                    <th className="py-3 px-3.5">បុគ្គលិក</th>
                    <th className="py-3 px-3.5">នាយកដ្ឋាន</th>
                    <th className="py-3 px-3.5 text-center">ថ្ងៃធ្វើការ</th>
                    <th className="py-3 px-3.5 text-right">ប្រាក់/ថ្ងៃ</th>
                    <th className="py-3 px-3.5 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                    <th className="py-3 px-3.5">ការពិនិត្យ</th>
                    <th className="py-3 px-3.5 text-right">បិទតាមបុគ្គល</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthDrafts.map((p) => {
                    const mDays = getDaysInMonth(p.month_year);
                    const dRate = mDays > 0 ? Math.round((Number(p.base_salary) || 0) / mDays) : 0;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-3.5 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {p.emp_id}
                        </td>
                        <td className="py-3 px-3.5 font-bold text-slate-900 whitespace-nowrap">
                          {p.emp_name}
                        </td>
                        <td className="py-3 px-3.5 text-slate-700 whitespace-nowrap">
                          {p.department}
                        </td>
                        <td className="py-3 px-3.5 text-center font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                          {p.days_worked}/{mDays} ថ្ងៃ
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatMoney(dRate)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                          {formatMoney(p.net_salary)}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <PayrollStatusBadge item={p} />
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onFinalizeOne(p)}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold text-[13px] whitespace-nowrap cursor-pointer"
                          >
                            Finalize &amp; Lock
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Finalized Archives Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <Archive className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              ប្រវត្តិបញ្ជីប្រាក់ខែដែលបានបិទរួច ({displayedArchives.length})
            </span>
          </h4>

          <button
            type="button"
            onClick={onToggleShowAllArchiveMonths}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[13px] font-bold whitespace-nowrap cursor-pointer"
          >
            {showAllArchiveMonths ? `បង្ហាញតែខែ ${monthVal}` : `បង្ហាញប្រវត្តិខែទាំងអស់ (${totalArchiveCount})`}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200 whitespace-nowrap">
                <th className="py-3.5 px-4">កូដ Archive</th>
                <th className="py-3.5 px-4">បុគ្គលិក</th>
                <th className="py-3.5 px-4">ខែ</th>
                <th className="py-3.5 px-4 text-center">ថ្ងៃធ្វើការ</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់មូលដ្ឋាន (Base)</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់/ថ្ងៃ</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                <th className="py-3.5 px-4">កាលបរិច្ឆេទបិទបញ្ជី</th>
                <th className="py-3 px-4 text-center">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedArchives.length > 0 ? (
                displayedArchives.map((h) => {
                  const mDays = getDaysInMonth(h.month_year);
                  const dRate = mDays > 0 ? Math.round((Number(h.base_salary) || 0) / mDays) : 0;
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-indigo-600 text-xs whitespace-nowrap">
                        {h.archive_id}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {h.name}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {h.month_year}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap">
                        {h.days_worked}/{mDays} ថ្ងៃ
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(h.base_salary)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatMoney(dRate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-600 whitespace-nowrap">
                        {formatMoney(h.net_salary)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {new Date(h.finalized_date).toLocaleDateString('km-KH')}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectPayslip(h)}
                            className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition-colors whitespace-nowrap cursor-pointer"
                          >
                            មើល Payslip
                          </button>
                          {canViewModHistory && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenModHistoryFor(
                                  `PAY-${h.month_year.replace('-', '')}-${h.emp_id}`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>ប្រវត្តិ</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    មិនទាន់មានទិន្នន័យបិទបញ្ជីសម្រាប់ខែ {monthVal} នៅឡើយទេ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
