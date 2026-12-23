import React from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { AccountingDivisionId, AccountingEntry } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { evaluateIncomeVerification } from '../../../services/accountingReport';
import {
  DivisionStatsSummary,
  convertToKhrAmount,
  resolveEntryDivision,
} from './accounting.logic';

interface AccountingLedgerTableProps {
  periodScopedEntries: AccountingEntry[];
  filteredEntries: AccountingEntry[];
  divisionStats: DivisionStatsSummary;
  divisionLabels: Record<AccountingDivisionId, string>;
  divisionFilter: 'all' | AccountingDivisionId;
  typeFilter: 'all' | 'income' | 'expense';
  dateFilter: string;
  monthFilter: string;
  fromDateFilter: string;
  toDateFilter: string;
  searchQuery: string;
  exchangeRate: number;
  canWrite: boolean;
  onSetDivisionFilter: (val: 'all' | AccountingDivisionId) => void;
  onSetTypeFilter: (val: 'all' | 'income' | 'expense') => void;
  onSetDateFilter: (val: string) => void;
  onSetMonthFilter: (val: string) => void;
  onSetFromDateFilter: (val: string) => void;
  onSetToDateFilter: (val: string) => void;
  onSetSearchQuery: (val: string) => void;
  onEditEntry: (entry: AccountingEntry) => void;
  onVoidEntry: (entry: AccountingEntry) => void;
}

export const AccountingLedgerTable: React.FC<AccountingLedgerTableProps> = ({
  periodScopedEntries,
  filteredEntries,
  divisionStats,
  divisionLabels,
  divisionFilter,
  typeFilter,
  dateFilter,
  monthFilter,
  fromDateFilter,
  toDateFilter,
  searchQuery,
  exchangeRate,
  canWrite,
  onSetDivisionFilter,
  onSetTypeFilter,
  onSetDateFilter,
  onSetMonthFilter,
  onSetFromDateFilter,
  onSetToDateFilter,
  onSetSearchQuery,
  onEditEntry,
  onVoidEntry,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => onSetDivisionFilter('all')}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                divisionFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ផ្នែកទាំងអស់ ({periodScopedEntries.length})
            </button>
            {divisionStats.byDivision.map((d) => {
              const count = periodScopedEntries.filter(
                (e) => resolveEntryDivision(e) === d.id
              ).length;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSetDivisionFilter(d.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    divisionFilter === d.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start lg:self-auto overflow-x-auto">
            {(
              [
                { id: 'all', label: 'ទាំងអស់' },
                { id: 'income', label: 'ចំណូល (Income)' },
                { id: 'expense', label: 'ចំណាយ (Expense)' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSetTypeFilter(t.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  typeFilter === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="relative w-full lg:flex-1 lg:max-w-[240px] xl:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSetSearchQuery(e.target.value)}
              placeholder="ស្វែងរកតាមកូដ ផ្នែក ឬការពិពណ៌នា..."
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Date, Month & Date-Range Filters positioned directly underneath the Income/Expense tabs */}
          <div className="flex flex-wrap items-center lg:justify-end gap-1.5 sm:gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label
                htmlFor="accounting-date-filter"
                className="text-xs font-semibold text-slate-500 whitespace-nowrap"
              >
                តាមថ្ងៃ៖
              </label>
              <input
                id="accounting-date-filter"
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  onSetDateFilter(nextDate);
                  if (nextDate) {
                    onSetMonthFilter('');
                    onSetFromDateFilter('');
                    onSetToDateFilter('');
                  }
                }}
                className="w-[126px] min-h-[36px] px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => {
                  const today = new Date().toISOString().slice(0, 10);
                  onSetDateFilter(today);
                  onSetMonthFilter('');
                  onSetFromDateFilter('');
                  onSetToDateFilter('');
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                ថ្ងៃនេះ
              </button>
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => onSetDateFilter('')}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  ទាំងអស់
                </button>
              )}
            </div>

            <span className="text-slate-300 hidden sm:inline">|</span>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="accounting-month-filter"
                className="text-xs font-semibold text-slate-500 whitespace-nowrap"
              >
                តាមខែ៖
              </label>
              <input
                id="accounting-month-filter"
                type="month"
                value={monthFilter}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  onSetMonthFilter(nextMonth);
                  if (nextMonth) {
                    onSetDateFilter('');
                    onSetFromDateFilter('');
                    onSetToDateFilter('');
                  }
                }}
                className="w-[132px] min-h-[36px] px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500"
              />
              {monthFilter && (
                <button
                  type="button"
                  onClick={() => onSetMonthFilter('')}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  ទាំងអស់
                </button>
              )}
            </div>

            <span className="text-slate-300 hidden sm:inline">|</span>

            <div className="flex flex-wrap items-center gap-1.5">
              <label
                htmlFor="accounting-from-filter"
                className="text-xs font-semibold text-slate-500 whitespace-nowrap"
              >
                ចន្លោះថ្ងៃ៖
              </label>
              <input
                id="accounting-from-filter"
                type="date"
                aria-label="ចាប់ពីថ្ងៃ"
                value={fromDateFilter}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  onSetFromDateFilter(nextFrom);
                  if (nextFrom) {
                    onSetDateFilter('');
                    onSetMonthFilter('');
                  }
                }}
                className="w-[122px] min-h-[36px] px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500"
              />
              <span className="text-xs text-slate-400">–</span>
              <input
                id="accounting-to-filter"
                type="date"
                aria-label="ដល់ថ្ងៃ"
                value={toDateFilter}
                onChange={(e) => {
                  const nextTo = e.target.value;
                  onSetToDateFilter(nextTo);
                  if (nextTo) {
                    onSetDateFilter('');
                    onSetMonthFilter('');
                  }
                }}
                className="w-[122px] min-h-[36px] px-2 py-1 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-indigo-500"
              />
              {(fromDateFilter || toDateFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    onSetFromDateFilter('');
                    onSetToDateFilter('');
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  ទាំងអស់
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Responsive Ledger List: Zero Horizontal Scroll */}
      <div className="w-full overflow-x-hidden">
        {/* Mobile & Small Tablet Stacked View (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredEntries.length > 0 ? (
            filteredEntries.map((e) => {
              const divId = resolveEntryDivision(e);
              const khrVal = convertToKhrAmount(e.amount, e.currency, exchangeRate);
              const qrKhr =
                e.type === 'income' ? Math.max(0, Math.round(Number(e.qr_amount) || 0)) : 0;
              const hasBreakdown =
                e.type === 'income' && (e.actual_cash_amount != null || qrKhr > 0);
              const cashVal = hasBreakdown ? Math.max(0, Number(e.actual_cash_amount) || 0) : 0;
              const cashKhr = hasBreakdown
                ? convertToKhrAmount(cashVal, e.currency, exchangeRate)
                : 0;
              const rowVer =
                e.type === 'income'
                  ? evaluateIncomeVerification({
                      totalIncomeKhr: khrVal,
                      actualCashKhr: cashKhr,
                      qrKhr,
                      hasBreakdown,
                    })
                  : null;

              return (
                <div key={e.id} className="p-4 space-y-2.5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
                        <span className="font-mono font-bold text-indigo-700">{e.entry_id}</span>
                        <span className="font-bold text-slate-900">{divisionLabels[divId]}</span>
                        <span
                          className={`font-bold ${
                            e.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {e.type === 'income' ? '+ ចំណូល' : '- ចំណាយ'}
                        </span>
                      </div>
                      <div className="text-[12.5px] font-mono tabular-nums text-slate-600 mt-0.5">
                        {e.date}
                        {e.status !== 'Active' && (
                          <>
                            {' · '}
                            <span className="text-rose-600 line-through font-semibold">
                              {e.status}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono tabular-nums text-[15px] font-bold ${
                          e.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {e.type === 'income' ? '+' : '-'}
                        {formatMoney(e.amount, e.currency)}
                      </div>
                      {e.currency === 'USD' && (
                        <div className="text-[12.5px] font-mono tabular-nums text-slate-600">
                          ≈ {formatMoney(khrVal)}
                        </div>
                      )}
                    </div>
                  </div>

                  {hasBreakdown && rowVer && (
                    <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[12.5px] tabular-nums">
                      <div>
                        <div className="text-slate-600 font-semibold">ប្រាក់ជាក់ស្តែង</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {formatMoney(cashKhr)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-600 font-semibold">បាញ់ QR (KHR)</div>
                        <div className="font-mono font-bold text-sky-700 mt-0.5">
                          {formatMoney(qrKhr)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-600 font-semibold">ផ្ទៀងផ្ទាត់</div>
                        <div
                          className={`font-bold mt-0.5 ${
                            rowVer.status === 'matched' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {rowVer.label}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-end justify-between gap-2 pt-1">
                    <div className="min-w-0 text-[13.5px]">
                      <div className="font-bold text-slate-900 break-words">{e.category}</div>
                      {e.description && (
                        <div className="text-[13px] text-slate-600 break-words mt-0.5">
                          {e.description}
                        </div>
                      )}
                    </div>

                    {canWrite && e.status === 'Active' && (
                      <div className="shrink-0 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditEntry(e)}
                          className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center cursor-pointer transition-colors"
                          title="កែប្រែកំណត់ត្រា (Edit)"
                          aria-label={`កែប្រែ ${e.entry_id}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onVoidEntry(e)}
                          className="min-h-[38px] min-w-[38px] p-2 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                          title="បោះបង់កំណត់ត្រា (Void)"
                          aria-label={`Void ${e.entry_id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-14 text-center text-sm text-slate-600">
              គ្មានទិន្នន័យចំណូល-ចំណាយសម្រាប់តម្រងនេះទេ
            </div>
          )}
        </div>

        {/* Desktop Fixed-Fit Table (>= md, Zero Horizontal Scroll) */}
        <table className="hidden md:table w-full text-left text-[13.5px] border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200">
              <th className="py-3.5 px-2.5 lg:px-3 whitespace-nowrap">កូដ / ថ្ងៃ</th>
              <th className="py-3.5 px-2.5 lg:px-3 whitespace-nowrap">ផ្នែក</th>
              <th className="py-3.5 px-2.5 lg:px-3">ប្រភេទចំណូល / ចំណាយ</th>
              <th className="py-3.5 px-2.5 lg:px-3 text-right whitespace-nowrap">
                {typeFilter === 'expense'
                  ? 'ចំណាយសរុប'
                  : typeFilter === 'income'
                    ? 'ចំណូលសរុប'
                    : 'ចំណូល / ចំណាយសរុប'}
              </th>
              {typeFilter !== 'expense' && (
                <>
                  <th className="py-3 px-2 lg:px-2.5 text-right whitespace-nowrap">
                    ប្រាក់ជាក់ស្តែង
                  </th>
                  <th className="py-3 px-2 lg:px-2.5 text-right whitespace-nowrap">
                    បាញ់ QR (KHR)
                  </th>
                  <th className="py-3 px-2 lg:px-2.5 whitespace-nowrap">ផ្ទៀងផ្ទាត់</th>
                </>
              )}
              {canWrite && (
                <th className="py-3 px-2 lg:px-2.5 text-center whitespace-nowrap">សកម្មភាព</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredEntries.length > 0 ? (
              filteredEntries.map((e) => {
                const divId = resolveEntryDivision(e);
                const khrVal = convertToKhrAmount(e.amount, e.currency, exchangeRate);
                const qrKhr =
                  e.type === 'income' ? Math.max(0, Math.round(Number(e.qr_amount) || 0)) : 0;
                const hasBreakdown =
                  e.type === 'income' && (e.actual_cash_amount != null || qrKhr > 0);
                const cashVal = hasBreakdown ? Math.max(0, Number(e.actual_cash_amount) || 0) : 0;
                const cashKhr = hasBreakdown
                  ? convertToKhrAmount(cashVal, e.currency, exchangeRate)
                  : 0;
                const rowVer =
                  e.type === 'income'
                    ? evaluateIncomeVerification({
                        totalIncomeKhr: khrVal,
                        actualCashKhr: cashKhr,
                        qrKhr,
                        hasBreakdown,
                      })
                    : null;

                return (
                  <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-2.5 lg:px-3 whitespace-nowrap">
                      <div className="font-mono font-bold text-indigo-700">{e.entry_id}</div>
                      <div className="text-[12.5px] font-mono tabular-nums text-slate-600">
                        {e.date}
                      </div>
                    </td>
                    <td className="py-3 px-2.5 lg:px-3 whitespace-nowrap">
                      <span className="font-bold text-slate-900">{divisionLabels[divId]}</span>
                    </td>
                    <td className="py-3 px-2.5 lg:px-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[12.5px] font-bold ${
                            e.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {e.type === 'income' ? '+ ចំណូល' : '- ចំណាយ'}
                        </span>
                        <span className="font-bold text-slate-900 break-words">{e.category}</span>
                      </div>
                      {e.description && (
                        <div
                          className="text-[12.5px] text-slate-600 break-words mt-0.5"
                          title={e.description}
                        >
                          {e.description}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2.5 lg:px-3 text-right whitespace-nowrap">
                      <div
                        className={`font-mono tabular-nums font-bold ${
                          e.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {e.type === 'income' ? '+' : '-'}
                        {formatMoney(e.amount, e.currency)}
                      </div>
                      {e.currency === 'USD' && (
                        <div className="text-[12.5px] font-mono tabular-nums text-slate-600">
                          ≈ {formatMoney(khrVal)}
                        </div>
                      )}
                    </td>
                    {typeFilter !== 'expense' && (
                      <>
                        <td className="py-3 px-2.5 lg:px-3 text-right whitespace-nowrap font-mono tabular-nums">
                          {hasBreakdown ? (
                            <div>
                              <div className="font-bold text-slate-900">
                                {formatMoney(cashVal, e.currency)}
                              </div>
                              {e.currency === 'USD' && (
                                <div className="text-[12.5px] text-slate-600">
                                  ≈ {formatMoney(cashKhr)}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-2.5 lg:px-3 text-right whitespace-nowrap font-mono tabular-nums">
                          {hasBreakdown ? (
                            <span className="font-bold text-sky-700">{formatMoney(qrKhr)}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-2.5 lg:px-3">
                          <div className="space-y-0.5">
                            {rowVer ? (
                              rowVer.status === 'matched' ? (
                                <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-emerald-700">
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  <span>{rowVer.label}</span>
                                </span>
                              ) : rowVer.status === 'none' ? (
                                <span className="text-[12.5px] text-slate-600">{rowVer.label}</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-rose-700">
                                  <AlertCircle className="w-4 h-4 shrink-0" />
                                  <span>{rowVer.label}</span>
                                </span>
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                            {e.status !== 'Active' && (
                              <div className="text-[12px] font-bold text-rose-600 line-through">
                                {e.status}
                              </div>
                            )}
                          </div>
                        </td>
                      </>
                    )}
                    {canWrite && (
                      <td className="py-3 px-2.5 lg:px-3 text-center whitespace-nowrap">
                        {e.status === 'Active' && (
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditEntry(e)}
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="កែប្រែកំណត់ត្រា (Edit)"
                              aria-label={`កែប្រែ ${e.entry_id}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onVoidEntry(e)}
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="បោះបង់កំណត់ត្រា (Void)"
                              aria-label={`Void ${e.entry_id}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={4 + (typeFilter !== 'expense' ? 3 : 0) + (canWrite ? 1 : 0)}
                  className="py-14 text-center text-sm text-slate-600"
                >
                  គ្មានទិន្នន័យចំណូល-ចំណាយសម្រាប់តម្រងនេះទេ
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
