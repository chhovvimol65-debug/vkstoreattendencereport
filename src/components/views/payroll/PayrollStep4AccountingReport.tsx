import React from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { formatMoney } from '../../../utils/helpers';
import { buildAccountingReportForMonth } from '../../../utils/payrollReportBuilder';

type AccountingReportResult = ReturnType<typeof buildAccountingReportForMonth>;

interface PayrollStep4AccountingReportProps {
  storeName: string;
  monthVal: string;
  isMonthClosed: boolean;
  monthArchivesCount: number;
  monthDraftsCount: number;
  canFinalize: boolean;
  canExport: boolean;
  reportScope: 'finalized' | 'all';
  isExportingExcel: boolean;
  hasSelectedPayslip: boolean;
  preparedBy: string;
  accountingReportData: AccountingReportResult;
  onSetReportScope: (scope: 'finalized' | 'all') => void;
  onExportExcel: () => void;
  onGoToStep3: () => void;
}

export const PayrollStep4AccountingReport: React.FC<PayrollStep4AccountingReportProps> = ({
  storeName,
  monthVal,
  isMonthClosed,
  monthArchivesCount,
  monthDraftsCount,
  canFinalize,
  canExport,
  reportScope,
  isExportingExcel,
  hasSelectedPayslip,
  preparedBy,
  accountingReportData,
  onSetReportScope,
  onExportExcel,
  onGoToStep3,
}) => {
  return (
    <>
      <div className="space-y-5 font-siemreap no-print">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {/* Executive Masthead Header Band */}
          <div className="px-5 sm:px-6 py-5 bg-slate-50/75 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/90 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] leading-none">
                  <span className="font-bold text-slate-900 uppercase tracking-wide">
                    {storeName}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                    {monthVal}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  {isMonthClosed || monthArchivesCount > 0 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>បិទបញ្ជីផ្លូវការរួចរាល់</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>ទិដ្ឋភាពបណ្តោះអាសន្ន</span>
                    </span>
                  )}
                </div>
                <h3 className="font-muol text-slate-900 text-xl sm:text-2xl leading-snug text-balance">
                  របាយការណ៍ប្រាក់បៀវត្សរ៍ {monthVal}
                </h3>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={accountingReportData.rows.length === 0}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14px] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>ព្រីន (Print)</span>
              </button>

              {canExport && (
                <button
                  type="button"
                  onClick={onExportExcel}
                  disabled={accountingReportData.rows.length === 0 || isExportingExcel}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14px] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>{isExportingExcel ? 'កំពុងនាំចេញ...' : 'Export Excel'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Scope Filter & Tabular Summary Sub-bar */}
          <div className="px-5 sm:px-6 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="វិសាលភាពរបាយការណ៍"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl"
            >
              <button
                type="button"
                onClick={() => onSetReportScope('finalized')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-[13.5px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  reportScope === 'finalized'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                បានបិទរួច (Finalized)
              </button>
              <button
                type="button"
                onClick={() => onSetReportScope('all')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-[13.5px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  reportScope === 'all'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ទាំងអស់ (រួមទាំង Draft)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[14px] text-slate-600 tabular-nums">
              <span>
                បុគ្គលិក{' '}
                <strong className="font-mono text-slate-900">
                  {accountingReportData.rows.length}
                </strong>{' '}
                នាក់
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                សរុបសុទ្ធ{' '}
                <strong className="font-mono text-emerald-700">
                  {formatMoney(accountingReportData.totalNet)}
                </strong>
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Unclosed Warning Notice if drafts remain */}
            {monthDraftsCount > 0 && canFinalize && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[14.5px] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    បញ្ជីខែ <strong className="font-mono">{monthVal}</strong> នៅមាន {monthDraftsCount} នាក់មិនទាន់បានបិទ (Draft)។ សូមចុចបិទបញ្ជីជាមុនដើម្បីចេញរបាយការណ៍ផ្លូវការជូនគណនេយ្យ។
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoToStep3}
                  className="px-4 py-2 rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-bold text-[13.5px] whitespace-nowrap cursor-pointer"
                >
                  ទៅបិទបញ្ជីខែ {monthVal} →
                </button>
              </div>
            )}

            {/* 4-Card Accounting Financial Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[14.5px] text-slate-600 font-semibold block">
                  ចំនួនបុគ្គលិកក្នុងរបាយការណ៍
                </span>
                <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
                  {accountingReportData.rows.length} នាក់
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[14.5px] text-slate-600 font-semibold block">
                  ប្រាក់ខែសរុប (Gross Salary)
                </span>
                <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
                  {formatMoney(accountingReportData.totalGross)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[14.5px] text-slate-600 font-semibold block">
                  ការកាត់ប្រាក់សរុប
                </span>
                <span className="font-mono tabular-nums font-bold text-2xl text-rose-700 mt-1 block">
                  - {formatMoney(accountingReportData.totalDeductions)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span className="text-[14.5px] text-emerald-800 font-semibold block">
                  ប្រាក់ខែសុទ្ធត្រូវបើក (Net Salary)
                </span>
                <span className="font-mono tabular-nums font-bold text-2xl text-emerald-700 mt-1 block">
                  {formatMoney(accountingReportData.totalNet)}
                </span>
              </div>
            </div>

            {/* Department Cost Breakdown */}
            {accountingReportData.byDepartment.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-2 text-[15px] font-bold text-slate-800">
                  <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>សង្ខេបចំណាយប្រាក់ខែតាមនាយកដ្ឋាន (Cost Center Breakdown)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {accountingReportData.byDepartment.map((d) => (
                    <div
                      key={d.department}
                      className="p-4 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[15px] text-slate-900 truncate">
                          {d.department}
                        </div>
                        <div className="text-[13.5px] text-slate-600 mt-0.5 font-mono tabular-nums">
                          {d.count} នាក់ · Gross {formatMoney(d.gross)}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums font-bold text-base text-emerald-700 shrink-0">
                        {formatMoney(d.net)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* HR & Accounting Standard 11-Column Detail Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[15px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 text-[14.5px] font-bold border-b border-slate-200 whitespace-nowrap">
                      <th className="py-4 px-3 text-center">ល.រ</th>
                      <th className="py-4 px-3.5">កូដ</th>
                      <th className="py-4 px-3.5">ឈ្មោះបុគ្គលិក</th>
                      <th className="py-4 px-3.5">តួនាទី / មុខតំណែង</th>
                      <th className="py-4 px-3 text-center">ថ្ងៃធ្វើការ</th>
                      <th className="py-4 px-3.5 text-right">ប្រាក់បៀវត្សរ៍គោល</th>
                      <th className="py-4 px-3.5 text-right">ប្រាក់បន្ថែម / OT</th>
                      <th className="py-4 px-3.5 text-right">កាត់មកយឺត</th>
                      <th className="py-4 px-3.5 text-right">ការកាត់ប្រាក់សរុប</th>
                      <th className="py-4 px-3.5 text-right">ប្រាក់ខែសរុប (Gross)</th>
                      <th className="py-4 px-3.5 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {accountingReportData.rows.length > 0 ? (
                      accountingReportData.rows.map((r, idx) => (
                        <tr
                          key={`${r.emp_id}-${r.statusLabel}-${idx}`}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-3.5 px-3 text-center font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-3.5 font-mono font-bold text-indigo-700 whitespace-nowrap">
                            {r.emp_id}
                          </td>
                          <td className="py-3.5 px-3.5 font-semibold text-slate-900 whitespace-nowrap">
                            {r.emp_name}
                          </td>
                          <td className="py-3.5 px-3.5 text-slate-700 whitespace-nowrap">
                            {r.position}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                            {r.days_worked}/{r.days_in_month}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                            {formatMoney(r.base_salary)}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {r.allowances_ot > 0
                              ? `+${formatMoney(r.allowances_ot)}`
                              : formatMoney(0)}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                            {r.late_deduction > 0
                              ? `-${formatMoney(r.late_deduction)}`
                              : formatMoney(0)}
                            {r.late_minutes_total > 0 && (
                              <span className="block text-[12px] text-slate-500">
                                {r.late_minutes_total} នាទី
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                            {r.deductions_total > 0
                              ? `-${formatMoney(r.deductions_total)}`
                              : formatMoney(0)}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {formatMoney(r.gross_salary)}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                            {formatMoney(r.net_salary)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={11} className="py-12 px-6 text-center text-[15px] text-slate-500">
                          {reportScope === 'finalized'
                            ? `មិនទាន់មានទិន្នន័យដែលបានបិទបញ្ជី (Finalized) សម្រាប់ខែ ${monthVal} ទេ — សូមបិទបញ្ជីនៅជំហានទី ៣ ឬប្តូរទៅ "ទាំងអស់ (រួមទាំង Draft)" ខាងលើ`
                            : `មិនទាន់មានទិន្នន័យប្រាក់ខែសម្រាប់ខែ ${monthVal} ទេ`}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {accountingReportData.rows.length > 0 && (
                    <tfoot>
                      <tr className="bg-emerald-50/75 border-t-2 border-emerald-200 font-bold text-slate-900 text-[15.5px] whitespace-nowrap">
                        <td colSpan={5} className="py-4 px-3.5">
                          សរុបរួម (GRAND TOTAL · {accountingReportData.rows.length} នាក់)
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums">
                          {formatMoney(accountingReportData.totalBase)}
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums text-emerald-700">
                          +{formatMoney(accountingReportData.totalAllowancesOt)}
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums text-amber-800">
                          -{formatMoney(accountingReportData.totalLateDeductions)}
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums text-rose-700">
                          -{formatMoney(accountingReportData.totalDeductions)}
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums text-slate-900">
                          {formatMoney(accountingReportData.totalGross)}
                        </td>
                        <td className="py-4 px-3.5 text-right font-mono tabular-nums text-emerald-700 text-base sm:text-lg">
                          {formatMoney(accountingReportData.totalNet)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {!hasSelectedPayslip && accountingReportData.rows.length > 0 && (
        <div className="hidden print-only pdf-print-sheet text-slate-900 font-siemreap">
          <div className="border-b-2 border-slate-900 pb-2.5 mb-3.5 flex items-start justify-between gap-4">
            <div>
              <div className="font-muol text-sm text-slate-700">{storeName}</div>
              <h1 className="font-muol text-slate-900 mt-0.5">
                របាយការណ៍ប្រាក់បៀវត្សរ៍ប្រចាំខែ {monthVal}
              </h1>
              <div className="text-xs text-slate-700 mt-1">
                ស្ថានភាព៖{' '}
                <strong>
                  {isMonthClosed || monthArchivesCount > 0
                    ? 'បិទបញ្ជីផ្លូវការរួចរាល់'
                    : 'ទិដ្ឋភាពបណ្តោះអាសន្ន (Draft)'}
                </strong>
                <span className="mx-2 text-slate-400">|</span>
                <span>
                  វិសាលភាព៖{' '}
                  <strong>
                    {reportScope === 'finalized' ? 'បានបិទរួច (Finalized)' : 'ទាំងអស់'}
                  </strong>
                </span>
              </div>
            </div>
            <div className="text-right text-xs text-slate-700 space-y-0.5">
              <div>
                បុគ្គលិកសរុប៖ <strong className="font-mono">{accountingReportData.rows.length} នាក់</strong>
                <span className="mx-1.5 text-slate-400">·</span>
                សរុបសុទ្ធ៖{' '}
                <strong className="font-mono text-emerald-800">
                  {formatMoney(accountingReportData.totalNet)}
                </strong>
              </div>
              <div>
                រៀបចំដោយ៖ <strong>{preparedBy}</strong>
              </div>
              <div>
                កាលបរិច្ឆេទបោះពុម្ព៖{' '}
                <span className="font-mono">
                  {new Date().toLocaleDateString('km-KH')} {new Date().toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th className="text-center">ល.រ</th>
                <th className="text-left">កូដ</th>
                <th className="text-left">ឈ្មោះបុគ្គលិក</th>
                <th className="text-left">តួនាទី</th>
                <th className="text-center">ថ្ងៃធ្វើការ</th>
                <th className="text-right">ប្រាក់គោល</th>
                <th className="text-right">បន្ថែម / OT</th>
                <th className="text-right">កាត់មកយឺត</th>
                <th className="text-right">កាត់ប្រាក់សរុប</th>
                <th className="text-right">សរុប (Gross)</th>
                <th className="text-right">សុទ្ធ (Net)</th>
              </tr>
            </thead>
            <tbody>
              {accountingReportData.rows.map((r, idx) => (
                <tr key={`print-step4-${r.emp_id}-${idx}`}>
                  <td className="text-center font-mono">{idx + 1}</td>
                  <td className="font-mono font-bold text-indigo-800">{r.emp_id}</td>
                  <td className="font-semibold text-slate-900">{r.emp_name}</td>
                  <td className="text-slate-700">{r.position}</td>
                  <td className="text-center font-mono">
                    {r.days_worked}/{r.days_in_month}
                  </td>
                  <td className="text-right font-mono">
                    {formatMoney(r.base_salary)}
                  </td>
                  <td className="text-right font-mono text-emerald-700">
                    {r.allowances_ot > 0 ? `+${formatMoney(r.allowances_ot)}` : formatMoney(0)}
                  </td>
                  <td className="text-right font-mono text-amber-800">
                    {r.late_deduction > 0 ? `-${formatMoney(r.late_deduction)}` : formatMoney(0)}
                  </td>
                  <td className="text-right font-mono text-rose-700">
                    {r.deductions_total > 0 ? `-${formatMoney(r.deductions_total)}` : formatMoney(0)}
                  </td>
                  <td className="text-right font-mono font-semibold text-slate-900">
                    {formatMoney(r.gross_salary)}
                  </td>
                  <td className="text-right font-mono font-bold text-emerald-800">
                    {formatMoney(r.net_salary)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>
                  សរុបរួម ({accountingReportData.rows.length} នាក់)
                </td>
                <td className="text-right font-mono">
                  {formatMoney(accountingReportData.totalBase)}
                </td>
                <td className="text-right font-mono">
                  +{formatMoney(accountingReportData.totalAllowancesOt)}
                </td>
                <td className="text-right font-mono text-amber-800">
                  -{formatMoney(accountingReportData.totalLateDeductions)}
                </td>
                <td className="text-right font-mono text-rose-700">
                  -{formatMoney(accountingReportData.totalDeductions)}
                </td>
                <td className="text-right font-mono">
                  {formatMoney(accountingReportData.totalGross)}
                </td>
                <td className="text-right font-mono">
                  {formatMoney(accountingReportData.totalNet)}
                </td>
              </tr>
            </tfoot>
          </table>

          <div className="grid grid-cols-3 gap-8 pt-8 text-center text-xs text-slate-800">
            <div>
              <div className="h-10" />
              <div className="border-t border-slate-400 pt-1 font-bold">អ្នករៀបចំបញ្ជី</div>
            </div>
            <div>
              <div className="h-10" />
              <div className="border-t border-slate-400 pt-1 font-bold">ប្រធានគណនេយ្យ</div>
            </div>
            <div>
              <div className="h-10" />
              <div className="border-t border-slate-400 pt-1 font-bold">ប្រធានគ្រប់គ្រង / អនុម័ត</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
