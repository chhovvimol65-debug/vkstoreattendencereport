import React from 'react';
import {
  ArrowRight,
  Eye,
  History,
  MessageSquare,
  Search,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getDaysInMonth, roundUpSalaryKHR } from '../../../utils/payrollFormula';
import { PayrollStep, ReviewFilter, computeItemTotalDeductions } from './payroll.logic';
import { PayrollStatusBadge } from './PayrollStatusBadge';

interface PayrollStep2ReviewProps {
  monthVal: string;
  monthPayrollCount: number;
  step2Rows: PayrollItem[];
  approvedCount: number;
  pendingReviewCount: number;
  unsentDraftCount: number;
  rejectedCount: number;
  canSend: boolean;
  canAdjust: boolean;
  canViewModHistory: boolean;
  hasTelegramAlertHandler: boolean;
  reviewFilter: ReviewFilter;
  searchQuery: string;
  onSetReviewFilter: (filter: ReviewFilter) => void;
  onSetSearchQuery: (q: string) => void;
  onOpenTelegramAlert: () => void;
  onSendAll: () => void;
  onSelectPayslip: (item: PayrollItem) => void;
  onOpenModHistoryFor: (payrollId: string) => void;
  getModCount: (payrollId: string) => number;
  onOpenAdjustModal: (item: PayrollItem) => void;
  onSendOne: (item: PayrollItem) => void;
  onSetActiveStep: (step: PayrollStep) => void;
}

export const PayrollStep2Review: React.FC<PayrollStep2ReviewProps> = ({
  monthVal,
  monthPayrollCount,
  step2Rows,
  approvedCount,
  pendingReviewCount,
  unsentDraftCount,
  rejectedCount,
  canSend,
  canAdjust,
  canViewModHistory,
  hasTelegramAlertHandler,
  reviewFilter,
  searchQuery,
  onSetReviewFilter,
  onSetSearchQuery,
  onOpenTelegramAlert,
  onSendAll,
  onSelectPayslip,
  onOpenModHistoryFor,
  getModCount,
  onOpenAdjustModal,
  onSendOne,
  onSetActiveStep,
}) => {
  return (
    <div className="space-y-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {/* Header & Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                ជំហានទី ២ · ពិនិត្យ កែតម្រូវ និងផ្ញើ Pay Slip ({monthVal})
              </h3>
              <p className="text-[13.5px] text-slate-600 mt-0.5">
                យល់ព្រម {approvedCount} · រង់ចាំពិនិត្យ {pendingReviewCount} · មិនទាន់ផ្ញើ {unsentDraftCount} · បដិសេធ {rejectedCount}
              </p>
            </div>

            {canSend && monthPayrollCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasTelegramAlertHandler && (
                  <button
                    type="button"
                    onClick={onOpenTelegramAlert}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-[13.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    <span>ផ្ញើ Alert ទៅ Telegram</span>
                  </button>
                )}
                {unsentDraftCount > 0 && (
                  <button
                    type="button"
                    onClick={onSendAll}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[13.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>ផ្ញើ Pay Slip ទៅបុគ្គលិក ({unsentDraftCount})</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Search & Filter Segmented Controls */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSetSearchQuery(e.target.value)}
                placeholder="ស្វែងរកតាមឈ្មោះ កូដបុគ្គលិក ឬនាយកដ្ឋាន..."
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-[14.5px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
              {(
                [
                  { key: 'ALL', label: `ទាំងអស់ (${monthPayrollCount})` },
                  { key: 'UNSENT', label: `មិនទាន់ផ្ញើ (${unsentDraftCount})` },
                  { key: 'PENDING', label: `រង់ចាំ (${pendingReviewCount})` },
                  { key: 'REJECTED', label: `បដិសេធ (${rejectedCount})` },
                  { key: 'APPROVED', label: `យល់ព្រម (${approvedCount})` },
                ] as Array<{ key: ReviewFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onSetReviewFilter(tab.key)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    reviewFilter === tab.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* High-Density Review Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13.5px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200 whitespace-nowrap">
                <th className="py-3.5 px-4">កូដ</th>
                <th className="py-3.5 px-4">បុគ្គលិក</th>
                <th className="py-3.5 px-4 text-center">ថ្ងៃធ្វើការ</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់/ថ្ងៃ</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់គោល + បន្ថែម</th>
                <th className="py-3.5 px-4 text-right text-amber-800">កាត់មកយឺត</th>
                <th className="py-3.5 px-4 text-right">កាត់ទុកសរុប</th>
                <th className="py-3.5 px-4 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                <th className="py-3.5 px-4">ការពិនិត្យបុគ្គលិក</th>
                <th className="py-3.5 px-4 text-right">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {step2Rows.length > 0 ? (
                step2Rows.map((p) => {
                  const rowDays = getDaysInMonth(p.month_year);
                  const dailyRate =
                    rowDays > 0 ? roundUpSalaryKHR((Number(p.base_salary) || 0) / rowDays) : 0;
                  const gross =
                    (Number(p.calculated_salary) || 0) +
                    (Number(p.allowances) || 0) +
                    (Number(p.ot_pay) || 0);
                  const lateDed = Number(p.late_deduction) || 0;
                  const deduct = computeItemTotalDeductions(p);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                        {p.emp_id}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{p.emp_name}</div>
                        <div className="text-[12.5px] text-slate-600">
                          {p.department} · <span className="font-mono">{p.payroll_id}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                        {p.days_worked} / {rowDays} ថ្ងៃ
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(dailyRate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatMoney(gross)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                        <div>{lateDed > 0 ? `-${formatMoney(lateDed)}` : formatMoney(0)}</div>
                        {(p.late_minutes_total ?? 0) > 0 && (
                          <div className="text-[11.5px] text-slate-500">
                            {p.late_minutes_total} នាទី
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                        <div>-{formatMoney(deduct)}</div>
                        {Number(p.loan_deduction) > 0 && (
                          <div className="text-[12px] text-amber-800 font-medium">
                            កម្ចី -{formatMoney(p.loan_deduction)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                        {formatMoney(p.net_salary)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <PayrollStatusBadge item={p} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectPayslip(p)}
                            className="min-h-[36px] px-3 py-1 rounded-lg text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
                            title="មើលប័ណ្ណបើកប្រាក់ (Payslip)"
                          >
                            <Eye className="w-4 h-4" />
                            <span>មើល</span>
                          </button>

                          {canViewModHistory && (
                            <button
                              type="button"
                              onClick={() => onOpenModHistoryFor(p.payroll_id)}
                              className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
                              title="មើលប្រវត្តិកែតម្រូវ"
                            >
                              <History className="w-4 h-4" />
                              <span>ប្រវត្តិ{getModCount(p.payroll_id) > 0 ? ` (${getModCount(p.payroll_id)})` : ''}</span>
                            </button>
                          )}

                          {canAdjust && p.status === 'Draft' && (
                            <button
                              type="button"
                              onClick={() => onOpenAdjustModal(p)}
                              className={`min-h-[36px] px-3 py-1 rounded-lg font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer ${
                                p.review_status === 'Rejected'
                                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                              }`}
                              title="កែតម្រូវទិន្នន័យ Pay Slip ដោយ Admin"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              <span>កែតម្រូវ</span>
                            </button>
                          )}

                          {canSend &&
                            p.status === 'Draft' &&
                            (!p.sent_to_employee || p.review_status === 'Rejected') && (
                              <button
                                type="button"
                                onClick={() => onSendOne(p)}
                                className="min-h-[36px] px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[13px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>
                                  {p.review_status === 'Rejected' ? 'ផ្ញើម្តងទៀត' : 'ផ្ញើ Payslip'}
                                </span>
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm text-slate-600">
                    មិនមានទិន្នន័យត្រូវនឹងតម្រងសម្រាប់ខែ {monthVal} ទេ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Step Footer Navigation */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onSetActiveStep('step3')}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
          >
            <span>បន្តទៅជំហានទី ៣ · បិទបញ្ជីប្រចាំខែ</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};
