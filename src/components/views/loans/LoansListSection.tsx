import React from 'react';
import {
  AlertTriangle,
  Banknote,
  History,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { EmployeeLoan } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getLoanStatusMeta, LoanKpiStats, StatusFilter } from './loans.logic';

interface LoansListSectionProps {
  loans: EmployeeLoan[];
  filteredLoans: EmployeeLoan[];
  stats: LoanKpiStats;
  loansSchemaMissing: boolean;
  canManageLoans: boolean;
  statusFilter: StatusFilter;
  searchQuery: string;
  onStatusFilterChange: (next: StatusFilter) => void;
  onSearchQueryChange: (next: string) => void;
  onOpenAdd: () => void;
  onOpenHistory: (loan: EmployeeLoan) => void;
  onOpenRepay: (loan: EmployeeLoan) => void;
  onOpenEdit: (loan: EmployeeLoan) => void;
  onToggleStatus: (loan: EmployeeLoan) => void;
}

export const LoansListSection: React.FC<LoansListSectionProps> = ({
  loans,
  filteredLoans,
  stats,
  loansSchemaMissing,
  canManageLoans,
  statusFilter,
  searchQuery,
  onStatusFilterChange,
  onSearchQueryChange,
  onOpenAdd,
  onOpenHistory,
  onOpenRepay,
  onOpenEdit,
  onToggleStatus,
}) => {
  return (
    <>
      {loansSchemaMissing && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">
              ត្រូវដំឡើងតារាង Supabase សម្រាប់ប្រព័ន្ធខ្ចីប្រាក់ (Schema Setup Required)
            </div>
            <p className="text-xs leading-relaxed">
              ទិន្នន័យកំពុងរក្សាទុកបណ្តោះអាសន្នក្នុង Browser ព្រោះមិនទាន់មានតារាង{' '}
              <code className="font-mono font-semibold">employee_loans</code> និង{' '}
              <code className="font-mono font-semibold">loan_repayments</code> ក្នុង Supabase។ សូម Run Script{' '}
              <code className="font-mono font-semibold">supabase/MASTER_MIGRATION.sql</code> ក្នុង Supabase SQL Editor ដើម្បី Sync ទិន្នន័យរវាងគ្រប់ឧបករណ៍។
            </p>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-semibold block">កិច្ចសន្យាកម្ចីកំពុងសង</span>
          <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
            {stats.activeCount}{' '}
            <span className="text-[13px] font-sans font-medium text-slate-600">កំណត់ត្រា</span>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-semibold block">ប្រាក់បានខ្ចីសកម្មសរុប</span>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatMoney(stats.totalPrincipalActive)}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-semibold block">ប្រាក់នៅសល់ត្រូវសងសរុប</span>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            {formatMoney(stats.totalRemaining)}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <span className="text-[13px] text-slate-600 font-semibold block">គ្រោងកាត់ក្នុង ១ ខែ</span>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatMoney(stats.scheduledMonthly)}
          </div>
        </div>
      </div>

      {/* Toolbar: Filter + Search + Create Button */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-full lg:w-auto">
            {(
              [
                { id: 'ALL', label: `ទាំងអស់ (${loans.length})` },
                {
                  id: 'Active',
                  label: `កំពុងសង (${loans.filter((l) => l.status === 'Active').length})`,
                },
                {
                  id: 'Paused',
                  label: `ផ្អាក (${loans.filter((l) => l.status === 'Paused').length})`,
                },
                {
                  id: 'Paid',
                  label: `បានសងរួច (${loans.filter((l) => l.status === 'Paid').length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onStatusFilterChange(tab.id)}
                className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="ស្វែងរកឈ្មោះ កូដបុគ្គលិក ឬកូដកម្ចី..."
                className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-600"
              />
            </div>

            {canManageLoans && (
              <button
                type="button"
                onClick={onOpenAdd}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>កត់ត្រាការខ្ចីប្រាក់</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredLoans.length > 0 ? (
            filteredLoans.map((loan) => {
              const statusMeta = getLoanStatusMeta(loan.status);
              const pct =
                loan.principal_amount > 0
                  ? Math.min(100, Math.round((loan.paid_amount / loan.principal_amount) * 100))
                  : 0;
              return (
                <div key={loan.loan_id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-slate-900 truncate">
                        {loan.emp_name}
                      </div>
                      <div className="text-[13px] text-slate-600 font-mono flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-indigo-700 font-bold">{loan.loan_id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{loan.emp_id}</span>
                        <span aria-hidden="true">·</span>
                        <span>ខ្ចីថ្ងៃ {loan.loan_date}</span>
                      </div>
                    </div>
                    <span className={`text-[13px] font-bold whitespace-nowrap ${statusMeta.textColor}`}>
                      {statusMeta.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[13px] bg-slate-50 rounded-xl p-3">
                    <div>
                      <span className="text-slate-600 block">ប្រាក់ខ្ចីសរុប</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {formatMoney(loan.principal_amount)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-600 block">កាត់ក្នុង ១ ខែ</span>
                      <span className="font-mono tabular-nums font-bold text-indigo-700">
                        {formatMoney(loan.monthly_deduction)} ({loan.repayment_months} ខែ)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-600 block">បានសងរួច</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-700">
                        {formatMoney(loan.paid_amount)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-600 block">នៅសល់ត្រូវសង</span>
                      <span className="font-mono tabular-nums font-bold text-rose-700">
                        {formatMoney(loan.remaining_balance)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[13px] text-slate-600">
                      <span>វឌ្ឍនភាពសង ({pct}%)</span>
                      <span className="font-mono">ចាប់ផ្តើមកាត់៖ {loan.start_month}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenHistory(loan)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <History className="w-4 h-4" />
                      <span>ប្រវត្តិសង</span>
                    </button>

                    {canManageLoans && loan.status !== 'Paid' && loan.remaining_balance > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenRepay(loan)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Banknote className="w-4 h-4" />
                          <span>សងផ្ទាល់</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEdit(loan)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                          <span>កែលក្ខខណ្ឌ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleStatus(loan)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {loan.status === 'Paused' ? (
                            <>
                              <PlayCircle className="w-4 h-4 text-emerald-600" />
                              <span>បើកបន្ត</span>
                            </>
                          ) : (
                            <>
                              <PauseCircle className="w-4 h-4 text-amber-600" />
                              <span>ផ្អាក</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-12 px-4 text-center text-sm text-slate-600">
              មិនទាន់មានកំណត់ត្រាការខ្ចីប្រាក់របស់បុគ្គលិកនៅឡើយទេ
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200 whitespace-nowrap">
                <th className="py-3 px-4">កូដ / ថ្ងៃខ្ចី</th>
                <th className="py-3 px-4">បុគ្គលិក</th>
                <th className="py-3 px-4 text-right">ប្រាក់ខ្ចីសរុប</th>
                <th className="py-3 px-4 text-right">កាត់/ខែ · រយៈពេល</th>
                <th className="py-3 px-4 text-right">បានសងរួច</th>
                <th className="py-3 px-4 text-right">នៅសល់</th>
                <th className="py-3 px-4">ស្ថានភាព</th>
                <th className="py-3 px-4 text-right">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLoans.length > 0 ? (
                filteredLoans.map((loan) => {
                  const statusMeta = getLoanStatusMeta(loan.status);
                  const pct =
                    loan.principal_amount > 0
                      ? Math.min(100, Math.round((loan.paid_amount / loan.principal_amount) * 100))
                      : 0;
                  return (
                    <tr key={loan.loan_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-indigo-700">{loan.loan_id}</div>
                        <div className="text-[13px] font-mono text-slate-600">
                          ខ្ចី {loan.loan_date} · កាត់ពី {loan.start_month}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{loan.emp_name}</div>
                        <div className="text-[13px] text-slate-600 font-mono">
                          {loan.emp_id} · {loan.department}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatMoney(loan.principal_amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums font-semibold text-indigo-700">
                          {formatMoney(loan.monthly_deduction)} / ខែ
                        </div>
                        <div className="text-[13px] text-slate-600">
                          រយៈពេល {loan.repayment_months} ខែ
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums font-semibold text-emerald-700">
                          {formatMoney(loan.paid_amount)}
                        </div>
                        <div className="w-24 ml-auto h-1.5 rounded-full bg-slate-200 mt-1 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap">
                        {formatMoney(loan.remaining_balance)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-[13px] font-bold ${statusMeta.textColor}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenHistory(loan)}
                            title="មើលប្រវត្តិសងប្រាក់"
                            className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-100 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>ប្រវត្តិ</span>
                          </button>

                          {canManageLoans && loan.status !== 'Paid' && loan.remaining_balance > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenRepay(loan)}
                                title="កត់ត្រាការសងប្រាក់ផ្ទាល់"
                                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Banknote className="w-3.5 h-3.5" />
                                <span>សងផ្ទាល់</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenEdit(loan)}
                                title="កែប្រែប្រាក់កាត់ប្រចាំខែ"
                                className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-100 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>កែ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleStatus(loan)}
                                title={loan.status === 'Paused' ? 'បើកបន្ត' : 'ផ្អាកកាត់ប្រាក់'}
                                className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-100 text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {loan.status === 'Paused' ? (
                                  <>
                                    <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>បន្ត</span>
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                                    <span>ផ្អាក</span>
                                  </>
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="py-14 text-center text-sm text-slate-600">
                    មិនទាន់មានកំណត់ត្រាការខ្ចីប្រាក់របស់បុគ្គលិកនៅឡើយទេ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};
