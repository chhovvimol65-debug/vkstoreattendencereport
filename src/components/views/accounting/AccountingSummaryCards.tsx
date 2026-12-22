import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Store,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AccountingDivisionId } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { evaluateIncomeVerification } from '../../../services/accountingReport';
import { DivisionStatsSummary } from './accounting.logic';

interface AccountingSummaryCardsProps {
  divisionStats: DivisionStatsSummary;
  divisionFilter: 'all' | AccountingDivisionId;
  exchangeRate: number;
  onSelectDivisionFilter: (filter: 'all' | AccountingDivisionId) => void;
}

export const AccountingSummaryCards: React.FC<AccountingSummaryCardsProps> = ({
  divisionStats,
  divisionFilter,
  exchangeRate,
  onSelectDivisionFilter,
}) => {
  return (
    <>
      {/* SECTION 1: GRAND TOTAL SUMMARY BOXES (Combined Across All 3 Divisions) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Combined Total Income Box */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">
                សរុបចំណូលទាំង ៣ ផ្នែក ({divisionStats.totalIncomeCount} កំណត់ត្រា)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
                {formatMoney(divisionStats.totalIncomeKhr)}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                ≈ {formatMoney(divisionStats.totalIncomeKhr, 'USD', exchangeRate)}
              </div>
              {divisionStats.hasIncomeVerification && (
                <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2 text-slate-600">
                    <span>
                      ជាក់ស្តែង:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatMoney(divisionStats.totalActualCashKhr)}
                      </strong>
                    </span>
                    <span>
                      QR:{' '}
                      <strong className="font-mono text-sky-700">
                        {formatMoney(divisionStats.totalQrIncomeKhr)}
                      </strong>
                    </span>
                  </div>
                  <div
                    className={`font-bold flex items-center gap-1 ${
                      divisionStats.totalVerification.status === 'matched'
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                    }`}
                  >
                    {divisionStats.totalVerification.status === 'matched' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>ផ្ទៀងផ្ទាត់៖ {divisionStats.totalVerification.label}</span>
                  </div>
                </div>
              )}
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
            {divisionStats.byDivision.map((d, idx) => (
              <React.Fragment key={d.id}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span>
                  <strong className="font-sans text-slate-700">{d.label}:</strong>{' '}
                  {formatMoney(d.incomeKhr)}
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Combined Total Expense Box */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">
                សរុបចំណាយទាំង ៣ ផ្នែក ({divisionStats.totalExpenseCount} កំណត់ត្រា)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1.5">
                {formatMoney(divisionStats.totalExpenseKhr)}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                ≈ {formatMoney(divisionStats.totalExpenseKhr, 'USD', exchangeRate)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
            {divisionStats.byDivision.map((d, idx) => (
              <React.Fragment key={d.id}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span>
                  <strong className="font-sans text-slate-700">{d.label}:</strong>{' '}
                  {formatMoney(d.expenseKhr)}
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Combined Net Balance Box */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500">
                តុល្យភាពសុទ្ធរួម (Net Cashflow)
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
                  divisionStats.totalNetKhr >= 0 ? 'text-indigo-700' : 'text-rose-700'
                }`}
              >
                {divisionStats.totalNetKhr < 0 ? '- ' : ''}
                {formatMoney(Math.abs(divisionStats.totalNetKhr))}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                ≈ {divisionStats.totalNetKhr < 0 ? '-' : ''}
                {formatMoney(Math.abs(divisionStats.totalNetKhr), 'USD', exchangeRate)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono tabular-nums">
            {divisionStats.byDivision.map((d, idx) => (
              <React.Fragment key={d.id}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span className={d.netKhr >= 0 ? 'text-slate-700' : 'text-rose-600'}>
                  <strong className="font-sans">{d.label}:</strong>{' '}
                  {d.netKhr < 0 ? '-' : ''}
                  {formatMoney(Math.abs(d.netKhr))}
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 2: 3-DIVISION BREAKDOWN CARDS */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
            <Store className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>សង្ខេបចំណូល និងចំណាយតាមផ្នែកទាំង ៣</span>
          </h3>
          {divisionFilter !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectDivisionFilter('all')}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              បង្ហាញផ្នែកទាំងអស់ឡើងវិញ
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {divisionStats.byDivision.map((divStat, idx) => {
            const isSelected = divisionFilter === divStat.id;
            const totalFlow = divStat.incomeKhr + divStat.expenseKhr;
            const incomePct =
              totalFlow > 0 ? Math.round((divStat.incomeKhr / totalFlow) * 100) : 0;

            return (
              <div
                key={divStat.id}
                className={`bg-white rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectDivisionFilter(isSelected ? 'all' : divStat.id)}
                    className="text-left min-w-0 cursor-pointer group"
                  >
                    <div className="text-xs font-mono text-slate-400">
                      ផ្នែកទី {idx + 1} · {divStat.incomeCount + divStat.expenseCount} កំណត់ត្រា
                    </div>
                    <div className="text-base font-bold text-slate-900 group-hover:text-indigo-700 truncate mt-0.5">
                      {divStat.label}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectDivisionFilter(isSelected ? 'all' : divStat.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isSelected ? 'កំពុងត្រង' : 'មើលបញ្ជី'}
                  </button>
                </div>

                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  <div className="py-2 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-500">ចំណូលសរុប ({divStat.incomeCount})</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        + {formatMoney(divStat.incomeKhr)}
                      </span>
                    </div>
                    {divStat.hasIncomeVerification &&
                      (() => {
                        const dVer = evaluateIncomeVerification({
                          totalIncomeKhr: divStat.incomeKhr,
                          actualCashKhr: divStat.actualCashKhr,
                          qrKhr: divStat.qrIncomeKhr,
                          hasBreakdown: true,
                        });
                        return (
                          <div className="pl-2 border-l-2 border-slate-200 space-y-0.5 text-xs tabular-nums">
                            <div className="flex items-center justify-between gap-2 text-slate-600">
                              <span>ប្រាក់ជាក់ស្តែង</span>
                              <span className="font-mono font-semibold text-slate-800">
                                {formatMoney(divStat.actualCashKhr)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-slate-600">
                              <span>ប្រាក់ត្រូវបាញ់ QR (KHR)</span>
                              <span className="font-mono font-semibold text-sky-700">
                                {formatMoney(divStat.qrIncomeKhr)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-600">ផ្ទៀងផ្ទាត់</span>
                              <span
                                className={`font-bold ${
                                  dVer.status === 'matched' ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {dVer.label}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <span className="text-slate-500">ចំណាយ ({divStat.expenseCount})</span>
                    <span className="font-mono tabular-nums font-bold text-rose-600">
                      - {formatMoney(divStat.expenseKhr)}
                    </span>
                  </div>
                  <div className="pt-2.5 flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-slate-800">សុទ្ធ (Net)</span>
                    <div className="text-right">
                      <div
                        className={`font-mono tabular-nums font-bold ${
                          divStat.netKhr >= 0 ? 'text-indigo-700' : 'text-rose-700'
                        }`}
                      >
                        {divStat.netKhr < 0 ? '- ' : ''}
                        {formatMoney(Math.abs(divStat.netKhr))}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-400">
                        ≈ {divStat.netKhr < 0 ? '-' : ''}
                        {formatMoney(Math.abs(divStat.netKhr), 'USD', exchangeRate)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                  {totalFlow > 0 && (
                    <>
                      <div
                        className="h-full bg-emerald-500"
                        style={{ width: `${incomePct}%` }}
                      />
                      <div
                        className="h-full bg-rose-500"
                        style={{ width: `${100 - incomePct}%` }}
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};
