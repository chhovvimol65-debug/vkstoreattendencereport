import React from 'react';
import { Eye, History, Printer, Wallet } from 'lucide-react';
import type { UnifiedPaySlipRecord } from '../../../utils/payrollFormula';
import { formatMoney } from '../../../utils/helpers';
import { PaySlipStatusBadge } from './PaySlipStatusBadge';
import type { PaySlipTab } from './payslip.logic';

interface PaySlipHistoryTabProps {
  historyTotals: {
    count: number;
    totalNet: number;
    totalDays: number;
    avgNet: number;
  };
  historyYears: string[];
  historyYearFilter: string;
  filteredHistorySlips: UnifiedPaySlipRecord[];
  exchangeRate: number;
  onChangeYearFilter: (year: string) => void;
  onOpenSlipFromHistory: (slipId: string, shouldPrint?: boolean) => void;
  onSwitchTab: (tab: PaySlipTab) => void;
}

export const PaySlipHistoryTab: React.FC<PaySlipHistoryTabProps> = ({
  historyTotals,
  historyYears,
  historyYearFilter,
  filteredHistorySlips,
  exchangeRate,
  onChangeYearFilter,
  onOpenSlipFromHistory,
  onSwitchTab,
}) => (
  <div className="space-y-5 no-print">
    {/* Unified Compact 3-Metric Summary Strip (2+1 on mobile, 3-across on desktop) */}
    <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 divide-x divide-slate-100 overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">ចំនួនខែបើកប្រាក់ខែ</div>
        <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
          {historyTotals.count} ខែ
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
          ធ្វើការសរុប {historyTotals.totalDays} ថ្ងៃ
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="text-xs font-medium text-slate-500">មធ្យមប្រចាំខែ (Average)</div>
        <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
          {formatMoney(historyTotals.avgNet)}
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
          ≈ {formatMoney(historyTotals.avgNet, 'USD', exchangeRate)}
        </div>
      </div>

      <div className="col-span-2 sm:col-span-1 p-4 sm:p-5 flex sm:block items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-slate-500">
            ប្រាក់ខែសុទ្ធទទួលបានសរុប (Total Net)
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatMoney(historyTotals.totalNet)}
          </div>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums sm:mt-0.5 shrink-0">
          ≈ {formatMoney(historyTotals.totalNet, 'USD', exchangeRate)}
        </div>
      </div>
    </div>

    {/* Unified Monthly Archive Card */}
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-sans text-sm sm:text-base font-bold text-slate-900">
            ប្រវត្តិប្រាក់ខែប្រចាំខែ (Payroll History &amp; Archives)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            ចុចមើលលម្អិត ឬព្រីនប័ណ្ណប្រាក់ខែខែចាស់ៗឡើងវិញបានគ្រប់ពេល
          </p>
        </div>

        {historyYears.length > 0 && (
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => onChangeYearFilter('ALL')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                historyYearFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              គ្រប់ឆ្នាំ
            </button>
            {historyYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => onChangeYearFilter(yr)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  historyYearFilter === yr
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        )}
      </div>

      {filteredHistorySlips.length === 0 ? (
        <div className="px-6 py-10 sm:py-12 text-center space-y-4">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <History className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-bold text-slate-900">
              មិនទាន់មានប្រវត្តិបិទបញ្ជីប្រាក់ខែនៅឡើយទេ
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              រាល់ប័ណ្ណប្រាក់ខែប្រចាំខែដែលត្រូវបានផ្ញើ ឬបិទបញ្ជី (Finalize) ដោយ Admin
              នឹងរក្សាទុកជាប្រវត្តិនៅទីនេះដោយស្វ័យប្រវត្តិ។
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('daily')}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>តាមដានប្រាក់ខែប្រចាំថ្ងៃ</span>
          </button>
        </div>
      ) : (
        <>
          {/* Mobile Card List (No horizontal table squeeze on phones) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredHistorySlips.map((slip) => {
              const slipExtras = (Number(slip.allowances) || 0) + (Number(slip.ot_pay) || 0);
              const slipLateDed = Number(slip.late_deduction) || 0;
              const slipDeductions =
                slipLateDed +
                (Number(slip.nssf_deduction) || 0) +
                (Number(slip.tax_deduction) || 0) +
                (Number(slip.loan_deduction) || 0) +
                (Number(slip.other_deductions) || 0);
              return (
                <div key={slip.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        ខែ {slip.month_year}
                      </div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {slip.payroll_id} · {slip.days_worked} ថ្ងៃ
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-base font-bold text-emerald-700 tabular-nums">
                        {formatMoney(slip.net_salary)}
                      </div>
                      <div className="mt-0.5">
                        <PaySlipStatusBadge
                          status={slip.review_status}
                          payrollStatus={slip.status}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
                    <span>គណនា {formatMoney(slip.calculated_salary)}</span>
                    <span className="text-emerald-700">+{formatMoney(slipExtras)}</span>
                    {slipLateDed > 0 && (
                      <span className="text-amber-800">យឺត -{formatMoney(slipLateDed)}</span>
                    )}
                    <span className="text-rose-600">-{formatMoney(slipDeductions)}</span>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenSlipFromHistory(slip.id, false)}
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>មើលលម្អិត</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSlipFromHistory(slip.id, true)}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>ព្រីន</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">ខែ / ឆ្នាំ</th>
                  <th className="py-3 px-4 font-semibold">លេខសម្គាល់ប័ណ្ណ</th>
                  <th className="py-3 px-4 font-semibold text-right">ថ្ងៃធ្វើការ</th>
                  <th className="py-3 px-4 font-semibold text-right">ប្រាក់គណនា</th>
                  <th className="py-3 px-4 font-semibold text-right">ឧបត្ថម្ភ + OT</th>
                  <th className="py-3 px-4 font-semibold text-right text-amber-800">កាត់មកយឺត</th>
                  <th className="py-3 px-4 font-semibold text-right">កាត់ទុកសរុប</th>
                  <th className="py-3 px-4 font-semibold text-right">ប្រាក់សុទ្ធទទួលបាន</th>
                  <th className="py-3 px-4 font-semibold">ស្ថានភាព</th>
                  <th className="py-3 px-4 font-semibold text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistorySlips.map((slip) => {
                  const slipExtras = (Number(slip.allowances) || 0) + (Number(slip.ot_pay) || 0);
                  const slipLateDed = Number(slip.late_deduction) || 0;
                  const slipDeductions =
                    slipLateDed +
                    (Number(slip.nssf_deduction) || 0) +
                    (Number(slip.tax_deduction) || 0) +
                    (Number(slip.loan_deduction) || 0) +
                    (Number(slip.other_deductions) || 0);
                  return (
                    <tr key={slip.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {slip.month_year}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {slip.payroll_id}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {slip.days_worked} ថ្ងៃ · {slip.total_hours} ម៉ោង
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatMoney(slip.calculated_salary)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        +{formatMoney(slipExtras)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                        {slipLateDed > 0 ? `-${formatMoney(slipLateDed)}` : '0 ៛'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        -{formatMoney(slipDeductions)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                        {formatMoney(slip.net_salary)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PaySlipStatusBadge
                          status={slip.review_status}
                          payrollStatus={slip.status}
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenSlipFromHistory(slip.id, false)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>មើលលម្អិត</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenSlipFromHistory(slip.id, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 shrink-0" />
                            <span>ព្រីន</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  </div>
);
