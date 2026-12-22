import React, { useMemo, useState } from 'react';
import {
  History,
  Search,
  Filter,
  FileSpreadsheet,
  ArrowRight,
  Send,
  X,
  MessageSquareText,
  UserCheck,
} from 'lucide-react';
import { PayrollModification } from '../../types';
import { formatMoney, exportToExcel } from '../../utils/helpers';
import { formatDateTime12h } from '../../services/shifts';
import { useFeedback } from '../ui/FeedbackSystem';

interface PayrollModificationHistoryViewProps {
  modifications: PayrollModification[];
  selectedPayrollId: string;
  onClearPayrollFilter: () => void;
}

export const PayrollModificationHistoryView: React.FC<PayrollModificationHistoryViewProps> = ({
  modifications,
  selectedPayrollId,
  onClearPayrollFilter,
}) => {
  const { toast } = useFeedback();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  // Available months sorted descending
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    modifications.forEach((m) => {
      if (m.month_year) set.add(m.month_year);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [modifications]);

  // Filtered modifications
  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modifications.filter((m) => {
      if (selectedPayrollId && m.payroll_id !== selectedPayrollId) {
        return false;
      }
      if (monthFilter !== 'ALL' && m.month_year !== monthFilter) {
        return false;
      }
      if (q) {
        const hay = [
          m.payroll_id,
          m.emp_id,
          m.emp_name,
          m.department,
          m.modified_by_name,
          m.reason || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modifications, selectedPayrollId, monthFilter, searchQuery]);

  // Summary metrics
  const uniqueEmployeesCount = useMemo(() => {
    return new Set(filtered.map((m) => m.emp_id)).size;
  }, [filtered]);

  const latestModifiedAt = filtered.length > 0 ? filtered[0].modified_at : null;

  const formatTimestamp = (iso: string) =>
    formatDateTime12h(iso, { includeSeconds: true });

  const formatFieldVal = (val: number, unit?: 'KHR' | 'days') => {
    if (unit === 'days') {
      return `${val} ថ្ងៃ`;
    }
    return formatMoney(val);
  };

  const formatDelta = (oldVal: number, newVal: number, unit?: 'KHR' | 'days') => {
    const diff = newVal - oldVal;
    if (diff === 0) return '0';
    const sign = diff > 0 ? '+' : '-';
    const abs = Math.abs(diff);
    if (unit === 'days') {
      return `${sign}${abs} ថ្ងៃ`;
    }
    return `${sign}${formatMoney(abs)}`;
  };

  const handleExport = () => {
    const rows: Record<string, unknown>[] = [];
    filtered.forEach((m) => {
      if (m.changes.length === 0) {
        rows.push({
          'កាលបរិច្ឆេទកែប្រែ': formatTimestamp(m.modified_at),
          'កូដ Payroll': m.payroll_id,
          'កូដបុគ្គលិក': m.emp_id,
          'ឈ្មោះបុគ្គលិក': m.emp_name,
          'នាយកដ្ឋាន': m.department,
          'ខែ': m.month_year,
          'អ្នកកែតម្រូវ': `${m.modified_by_name} (${m.modified_by_role})`,
          'មូលហេតុ/កំណត់សម្គាល់': m.reason || '',
          'ផ្នែកដែលកែប្រែ': 'ផ្ញើ Pay Slip ម្តងទៀត',
          'តម្លៃដើម': '-',
          'តម្លៃថ្មី': '-',
          'ប្រាក់ខែសុទ្ធមុន (៛)': m.net_before,
          'ប្រាក់ខែសុទ្ធក្រោយ (៛)': m.net_after,
          'ផ្ញើម្តងទៀត': m.resent_to_employee ? 'បាទ/ចាស' : 'ទេ',
        });
      } else {
        m.changes.forEach((c) => {
          rows.push({
            'កាលបរិច្ឆេទកែប្រែ': formatTimestamp(m.modified_at),
            'កូដ Payroll': m.payroll_id,
            'កូដបុគ្គលិក': m.emp_id,
            'ឈ្មោះបុគ្គលិក': m.emp_name,
            'នាយកដ្ឋាន': m.department,
            'ខែ': m.month_year,
            'អ្នកកែតម្រូវ': `${m.modified_by_name} (${m.modified_by_role})`,
            'មូលហេតុ/កំណត់សម្គាល់': m.reason || '',
            'ផ្នែកដែលកែប្រែ': c.label,
            'តម្លៃដើម': c.old_value,
            'តម្លៃថ្មី': c.new_value,
            'ប្រាក់ខែសុទ្ធមុន (៛)': m.net_before,
            'ប្រាក់ខែសុទ្ធក្រោយ (៛)': m.net_after,
            'ផ្ញើម្តងទៀត': m.resent_to_employee ? 'បាទ/ចាស' : 'ទេ',
          });
        });
      }
    });
    const filename = selectedPayrollId
      ? `payroll_mod_history_${selectedPayrollId}`
      : `payroll_mod_history_${monthFilter}`;
    exportToExcel(rows, filename);
    toast({
      type: 'success',
      title: 'នាំចេញប្រវត្តិកែតម្រូវរួចរាល់',
      message: `បានទាញយក ${filename}.xlsx (${rows.length} ជួរ) ដោយជោគជ័យ។`,
    });
  };

  return (
    <div className="space-y-4">
      {/* Filter & Control Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>ប្រវត្តិនៃការកែតម្រូវទិន្នន័យប្រាក់ខែ (Payroll Modification History)</span>
            </h4>
            <p className="text-[13px] text-slate-600 mt-1">
              បង្ហាញកំណត់ត្រាកែតម្រូវទាំងអស់ដោយ Admin រួមមានពេលវេលា តម្លៃដើម និងតម្លៃក្រោយកែតម្រូវ
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[13px] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Search + Month Filter + Active Payroll Filter */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ស្វែងរកតាមឈ្មោះបុគ្គលិក កូដ Payroll មូលហេតុ ឬអ្នកកែប្រែ..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Filter className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="min-h-[40px] pl-9 pr-8 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:border-indigo-500"
              >
                <option value="ALL">ខែទាំងអស់</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    ខែ {m}
                  </option>
                ))}
              </select>
            </div>

            {selectedPayrollId && (
              <button
                type="button"
                onClick={onClearPayrollFilter}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="សម្អាតតម្រង Payroll ID"
              >
                <span className="font-mono">{selectedPayrollId}</span>
                <X className="w-4 h-4" />
                <span>បង្ហាញទាំងអស់</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-[13px]">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-slate-600 font-semibold block">ចំនួនការកែតម្រូវសរុប</span>
            <span className="font-mono tabular-nums font-bold text-slate-900 text-lg mt-0.5 block">
              {filtered.length} ដង
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-slate-600 font-semibold block">បុគ្គលិកដែលមានការកែតម្រូវ</span>
            <span className="font-mono tabular-nums font-bold text-indigo-700 text-lg mt-0.5 block">
              {uniqueEmployeesCount} នាក់
            </span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-slate-600 font-semibold block">ការកែតម្រូវចុងក្រោយ</span>
            <span className="font-mono tabular-nums font-bold text-slate-900 text-[15px] mt-1 block">
              {latestModifiedAt ? formatTimestamp(latestModifiedAt) : 'មិនទាន់មាន'}
            </span>
          </div>
        </div>
      </div>

      {/* Modification Timeline */}
      {filtered.length > 0 ? (
        <div className="space-y-4">
          {filtered.map((mod) => {
            const netDelta = mod.net_after - mod.net_before;
            return (
              <div
                key={mod.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
              >
                {/* Card Header */}
                <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-slate-900">{mod.emp_name}</span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono font-bold text-indigo-700">{mod.emp_id}</span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono text-[13px] text-slate-700">{mod.payroll_id}</span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono text-[13px] text-slate-700">ខែ {mod.month_year}</span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="text-[13px] text-slate-600">{mod.department}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
                      <span className="inline-flex items-center gap-1 text-slate-800 font-semibold">
                        <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span>កែតម្រូវដោយ៖ {mod.modified_by_name}</span>
                      </span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700">{mod.modified_by_role}</span>
                      {mod.resent_to_employee && (
                        <>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
                            <Send className="w-3.5 h-3.5 shrink-0" />
                            <span>បានផ្ញើ Pay Slip ម្តងទៀត</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-[12.5px] font-semibold text-slate-600">កាលបរិច្ឆេទកែតម្រូវ</div>
                    <div className="font-mono tabular-nums text-[13.5px] font-bold text-slate-800">
                      {formatTimestamp(mod.modified_at)}
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 space-y-3">
                  {/* Optional Admin Adjustment Note */}
                  {mod.reason && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[13.5px] text-slate-800 flex items-start gap-2">
                      <MessageSquareText className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-900">មូលហេតុ / កំណត់សម្គាល់៖ </span>
                        <span>{mod.reason}</span>
                      </div>
                    </div>
                  )}

                  {/* Field-Level Diff Table */}
                  {mod.changes.length > 0 ? (
                    <div className="border border-slate-200 rounded-xl overflow-x-auto">
                      <table className="w-full text-left text-[13.5px] border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-700 text-[13px] font-bold border-b border-slate-200">
                            <th className="py-2.5 px-3">ផ្នែកដែលកែតម្រូវ (Field)</th>
                            <th className="py-2.5 px-3 text-right">តម្លៃដើម (Original)</th>
                            <th className="py-2.5 px-3 text-center w-8"></th>
                            <th className="py-2.5 px-3 text-right">តម្លៃថ្មី (Updated)</th>
                            <th className="py-2.5 px-3 text-right">ភាពខុសគ្នា (Delta)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {mod.changes.map((c) => {
                            const delta = c.new_value - c.old_value;
                            const isDeductionField = c.field.includes('deduction');
                            const deltaColor = isDeductionField
                              ? delta > 0
                                ? 'text-rose-600'
                                : 'text-emerald-600'
                              : delta > 0
                                ? 'text-emerald-600'
                                : 'text-rose-600';

                            return (
                              <tr key={c.field} className="hover:bg-slate-50/50">
                                <td className="py-2 px-3 font-medium text-slate-800">{c.label}</td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 line-through decoration-slate-300">
                                  {formatFieldVal(c.old_value, c.unit)}
                                </td>
                                <td className="py-2 px-1 text-center text-slate-400">
                                  <ArrowRight className="w-3.5 h-3.5 inline-block" />
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                  {formatFieldVal(c.new_value, c.unit)}
                                </td>
                                <td
                                  className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${deltaColor}`}
                                >
                                  {formatDelta(c.old_value, c.new_value, c.unit)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 italic">
                      មិនមានការផ្លាស់ប្តូរចំនួនទឹកប្រាក់ទេ (បានផ្ញើ Pay Slip ម្តងទៀតប៉ុណ្ណោះ)
                    </div>
                  )}

                  {/* Net Salary Before -> After Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <span className="font-semibold text-slate-600">ប្រាក់ខែសុទ្ធសរុប (Net Salary)</span>
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                      <span className="text-slate-500">{formatMoney(mod.net_before)}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-bold text-emerald-700 text-sm">
                        {formatMoney(mod.net_after)}
                      </span>
                      {netDelta !== 0 && (
                        <span
                          className={`text-xs font-semibold ${
                            netDelta > 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          ({netDelta > 0 ? '+' : '-'}
                          {formatMoney(Math.abs(netDelta))})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 py-14 px-6 text-center space-y-2">
          <History className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">
            មិនទាន់មានប្រវត្តិកែតម្រូវទិន្នន័យប្រាក់ខែនៅឡើយទេ
          </div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            រាល់ការកែតម្រូវប្រាក់ខែរបស់បុគ្គលិកដោយ Admin នឹងត្រូវបានកត់ត្រាទុកដោយស្វ័យប្រវត្តិនៅទីនេះ រួមទាំងតម្លៃដើម តម្លៃថ្មី និងពេលវេលា។
          </p>
          {selectedPayrollId && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onClearPayrollFilter}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold cursor-pointer"
              >
                បង្ហាញប្រវត្តិកែតម្រូវទាំងអស់
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
