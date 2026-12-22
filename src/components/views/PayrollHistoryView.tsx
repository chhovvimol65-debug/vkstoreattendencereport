import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import { Employee, PayrollArchive, PayrollItem } from '../../types';
import { formatMoney } from '../../utils/helpers';
import {
  buildHistoricalMonthBuckets,
  HistoricalMonthBucket,
} from '../../utils/payrollReportBuilder';
import { downloadAccountingPayrollPdf } from '../../services/payrollAccountingPdf';
import { exportAccountingPayrollExcel } from '../../services/payrollAccountingExcel';
import { useFeedback } from '../ui/FeedbackSystem';

interface PayrollHistoryViewProps {
  payrollHistory: PayrollArchive[];
  payroll: PayrollItem[];
  employees: Employee[];
  storeName: string;
  generatedBy: string;
  canExport: boolean;
  suppressPrintSheet?: boolean;
  onSelectPayslip: (item: PayrollItem | PayrollArchive) => void;
}

const KHMER_MONTHS: Array<{ value: string; label: string }> = [
  { value: '01', label: '01 - មករា' },
  { value: '02', label: '02 - កុម្ភៈ' },
  { value: '03', label: '03 - មីនា' },
  { value: '04', label: '04 - មេសា' },
  { value: '05', label: '05 - ឧសភា' },
  { value: '06', label: '06 - មិថុនា' },
  { value: '07', label: '07 - កក្កដា' },
  { value: '08', label: '08 - សីហា' },
  { value: '09', label: '09 - កញ្ញា' },
  { value: '10', label: '10 - តុលា' },
  { value: '11', label: '11 - វិច្ឆិកា' },
  { value: '12', label: '12 - ធ្នូ' },
];

export const PayrollHistoryView: React.FC<PayrollHistoryViewProps> = ({
  payrollHistory,
  payroll,
  employees,
  storeName,
  generatedBy,
  canExport,
  suppressPrintSheet = false,
  onSelectPayslip,
}) => {
  const { toast } = useFeedback();

  const buckets = useMemo(
    () => buildHistoricalMonthBuckets({ payrollHistory, payroll, employees }),
    [payrollHistory, payroll, employees]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    buckets.forEach((b) => {
      if (b.year) years.add(b.year);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [buckets]);

  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [exportingMonth, setExportingMonth] = useState<string | null>(null);

  const filteredBuckets = useMemo(() => {
    return buckets.filter((b) => {
      if (selectedYear !== 'ALL' && b.year !== selectedYear) return false;
      if (selectedMonth !== 'ALL' && b.month !== selectedMonth) return false;
      return true;
    });
  }, [buckets, selectedYear, selectedMonth]);

  const activeBucket: HistoricalMonthBucket | null = useMemo(() => {
    if (!selectedMonthKey) return null;
    return buckets.find((b) => b.monthYear === selectedMonthKey) || null;
  }, [buckets, selectedMonthKey]);

  const filteredDetailRows = useMemo(() => {
    if (!activeBucket) return [];
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return activeBucket.summary.rows;
    return activeBucket.summary.rows.filter((r) => {
      const hay = `${r.emp_id} ${r.emp_name} ${r.position} ${r.department}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeBucket, employeeSearch]);

  const totalsAcrossFiltered = useMemo(() => {
    return filteredBuckets.reduce(
      (acc, b) => {
        acc.months += 1;
        acc.gross += b.summary.totalGross;
        acc.deductions += b.summary.totalDeductions;
        acc.net += b.summary.totalNet;
        return acc;
      },
      { months: 0, gross: 0, deductions: 0, net: 0 }
    );
  }, [filteredBuckets]);

  const handleExportPdfForBucket = async (bucket: HistoricalMonthBucket) => {
    try {
      setExportingMonth(`${bucket.monthYear}-pdf`);
      const res = await downloadAccountingPayrollPdf({
        storeName,
        monthYear: bucket.monthYear,
        isPeriodClosed: true,
        generatedBy,
        rows: bucket.summary.rows,
        totalBase: bucket.summary.totalBase,
        totalAllowancesOt: bucket.summary.totalAllowancesOt,
        totalGross: bucket.summary.totalGross,
        totalDeductions: bucket.summary.totalDeductions,
        totalNet: bucket.summary.totalNet,
        orientation: 'landscape',
      });
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'ទាញយក PDF ប្រវត្តិប្រាក់ខែរួចរាល់',
        message:
          res.method === 'picker'
            ? `បានរក្សាទុកឯកសារ ${res.filename} (${res.orientation === 'landscape' ? 'ផ្តេក' : 'បញ្ឈរ'})។`
            : `ឯកសារ ${res.filename} (${res.orientation === 'landscape' ? 'ផ្តេក' : 'បញ្ឈរ'}) ត្រូវបានទាញយក។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចបង្កើត PDF បានទេ',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    } finally {
      setExportingMonth(null);
    }
  };

  const handleExportExcelForBucket = async (bucket: HistoricalMonthBucket) => {
    try {
      setExportingMonth(`${bucket.monthYear}-xlsx`);
      const res = await exportAccountingPayrollExcel({
        storeName,
        monthYear: bucket.monthYear,
        isPeriodClosed: true,
        generatedBy,
        rows: bucket.summary.rows,
        totalBase: bucket.summary.totalBase,
        totalAllowancesOt: bucket.summary.totalAllowancesOt,
        totalLateDeductions: bucket.summary.totalLateDeductions,
        totalGross: bucket.summary.totalGross,
        totalDeductions: bucket.summary.totalDeductions,
        totalNet: bucket.summary.totalNet,
      });
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'នាំចេញ Excel ប្រវត្តិប្រាក់ខែរួចរាល់',
        message:
          res.method === 'picker'
            ? `បានរក្សាទុកឯកសារ ${res.filename} ដោយជោគជ័យ។`
            : `ឯកសារ ${res.filename} ត្រូវបានទាញយក។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចនាំចេញ Excel បានទេ',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    } finally {
      setExportingMonth(null);
    }
  };

  // ==================== DETAIL VIEW FOR A SPECIFIC HISTORICAL MONTH ====================
  if (activeBucket) {
    const isPdfBusy = exportingMonth === `${activeBucket.monthYear}-pdf`;
    const isExcelBusy = exportingMonth === `${activeBucket.monthYear}-xlsx`;

    return (
      <>
      <div className="space-y-5 font-siemreap no-print">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
          {/* Top Navigation + Title + Print & Export Actions */}
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonthKey(null);
                  setEmployeeSearch('');
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[14.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>ត្រឡប់ទៅបញ្ជីខែប្រវត្តិ</span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={activeBucket.summary.rows.length === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>ព្រីន (Print)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdfForBucket(activeBucket)}
                  disabled={activeBucket.summary.rows.length === 0 || isPdfBusy}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isPdfBusy ? 'កំពុងរៀបចំ PDF...' : 'ទាញយក PDF'}</span>
                </button>

                {canExport && (
                  <button
                    type="button"
                    onClick={() => void handleExportExcelForBucket(activeBucket)}
                    disabled={activeBucket.summary.rows.length === 0 || isExcelBusy}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-[14.5px] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>{isExcelBusy ? 'កំពុងរៀបចំ...' : 'Export Excel'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[14.5px] font-bold text-indigo-700 uppercase tracking-wide">
                {storeName}
              </div>
              <h3 className="font-muol text-slate-900 text-2xl sm:text-[26px] leading-snug">
                របាយការណ៍ប្រាក់បៀវត្សរ៍ {activeBucket.monthYear}
              </h3>
              <div className="flex flex-wrap items-center gap-2.5 text-[15px] text-slate-600">
                <span>ខែ-ឆ្នាំ៖ {activeBucket.monthYear}</span>
                <span aria-hidden="true">·</span>
                <span>ទិន្នន័យប្រវត្តិដែលបានរក្សាទុកជាអចិន្ត្រៃយ៍</span>
                {activeBucket.finalizedDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      បិទបញ្ជីថ្ងៃទី {activeBucket.finalizedDate}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 4-Card Historical Month KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[14.5px] text-slate-600 font-semibold block">
                ចំនួនបុគ្គលិក
              </span>
              <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
                {activeBucket.summary.rows.length} នាក់
              </span>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[14.5px] text-slate-600 font-semibold block">
                ប្រាក់ខែសរុប (Gross Salary)
              </span>
              <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
                {formatMoney(activeBucket.summary.totalGross)}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-[14.5px] text-slate-600 font-semibold block">
                ការកាត់ប្រាក់សរុប
              </span>
              <span className="font-mono tabular-nums font-bold text-2xl text-rose-700 mt-1 block">
                - {formatMoney(activeBucket.summary.totalDeductions)}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-[14.5px] text-emerald-800 font-semibold block">
                ប្រាក់ខែសុទ្ធត្រូវបើក (Net Salary)
              </span>
              <span className="font-mono tabular-nums font-bold text-2xl text-emerald-700 mt-1 block">
                {formatMoney(activeBucket.summary.totalNet)}
              </span>
            </div>
          </div>

          {/* Employee Search within Historical Month */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={employeeSearch}
                onChange={(e) => setEmployeeSearch(e.target.value)}
                placeholder="ស្វែងរកតាមកូដ ឈ្មោះ ឬតួនាទីបុគ្គលិក..."
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-[15px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <div className="text-[14.5px] text-slate-600 font-medium">
              បង្ហាញ {filteredDetailRows.length} / {activeBucket.summary.rows.length} នាក់
            </div>
          </div>

          {/* HR & Accounting Standard Historical Table */}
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
                    <th className="py-4 px-3.5 text-right">បន្ថែម / OT</th>
                    <th className="py-4 px-3.5 text-right">កាត់មកយឺត</th>
                    <th className="py-4 px-3.5 text-right">ការកាត់ប្រាក់សរុប</th>
                    <th className="py-4 px-3.5 text-right">ប្រាក់ខែសរុប (Gross)</th>
                    <th className="py-4 px-3.5 text-right">ប្រាក់ខែសុទ្ធ (Net)</th>
                    <th className="py-4 px-3 text-center">Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDetailRows.length > 0 ? (
                    filteredDetailRows.map((r, idx) => (
                      <tr key={`${r.emp_id}-${idx}`} className="hover:bg-slate-50/70 transition-colors">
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
                          {r.allowances_ot > 0 ? `+${formatMoney(r.allowances_ot)}` : formatMoney(0)}
                        </td>
                        <td className="py-3.5 px-3.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">
                          {r.late_deduction > 0 ? `-${formatMoney(r.late_deduction)}` : formatMoney(0)}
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
                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          {r.rawItem && (
                            <button
                              type="button"
                              onClick={() => onSelectPayslip(r.rawItem!)}
                              className="min-h-[36px] px-3 py-1 rounded-lg text-slate-700 hover:text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-1.5 text-[13.5px] font-bold cursor-pointer"
                            >
                              <Eye className="w-4 h-4 shrink-0" />
                              <span>មើល</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={12} className="py-12 px-6 text-center text-[15px] text-slate-500">
                        រកមិនឃើញបុគ្គលិកដែលត្រូវនឹងពាក្យស្វែងរក "{employeeSearch}" ទេ
                      </td>
                    </tr>
                  )}
                </tbody>
                {activeBucket.summary.rows.length > 0 && (
                  <tfoot>
                    <tr className="bg-emerald-50/75 border-t-2 border-emerald-200 font-bold text-slate-900 text-[15.5px] whitespace-nowrap">
                      <td colSpan={5} className="py-4 px-3.5">
                        សរុបប្រាក់ខែត្រូវបើកប្រចាំខែ ({activeBucket.summary.rows.length} នាក់)
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums">
                        {formatMoney(activeBucket.summary.totalBase)}
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums text-emerald-700">
                        +{formatMoney(activeBucket.summary.totalAllowancesOt)}
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums text-amber-800">
                        -{formatMoney(activeBucket.summary.totalLateDeductions)}
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums text-rose-700">
                        -{formatMoney(activeBucket.summary.totalDeductions)}
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums text-slate-900">
                        {formatMoney(activeBucket.summary.totalGross)}
                      </td>
                      <td className="py-4 px-3.5 text-right font-mono tabular-nums text-emerald-700 text-base sm:text-lg">
                        {formatMoney(activeBucket.summary.totalNet)}
                      </td>
                      <td className="py-4 px-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Print-Only Standard A4 Landscape Official Historical Payroll Report */}
      {!suppressPrintSheet && activeBucket.summary.rows.length > 0 && (
        <div className="hidden print-only pdf-print-sheet text-slate-900 font-siemreap">
          <div className="border-b-2 border-slate-900 pb-2.5 mb-3.5 flex items-start justify-between gap-4">
            <div>
              <div className="font-muol text-sm text-slate-700">{storeName}</div>
              <h1 className="font-muol text-slate-900 mt-0.5">
                របាយការណ៍ប្រាក់បៀវត្សរ៍ប្រចាំខែ {activeBucket.monthYear}
              </h1>
              <div className="text-xs text-slate-700 mt-1">
                ស្ថានភាព៖ <strong>បិទបញ្ជីប្រចាំខែផ្លូវការ</strong>
                {activeBucket.finalizedDate && (
                  <>
                    <span className="mx-2 text-slate-400">|</span>
                    <span>
                      ថ្ងៃបិទបញ្ជី៖ <strong className="font-mono">{activeBucket.finalizedDate}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="text-right text-xs text-slate-700 space-y-0.5">
              <div>
                បុគ្គលិកសរុប៖ <strong className="font-mono">{activeBucket.summary.rows.length} នាក់</strong>
                <span className="mx-1.5 text-slate-400">·</span>
                សរុបសុទ្ធ៖ <strong className="font-mono text-emerald-800">{formatMoney(activeBucket.summary.totalNet)}</strong>
              </div>
              <div>
                រៀបចំដោយ៖ <strong>{generatedBy}</strong>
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
              {activeBucket.summary.rows.map((r, idx) => (
                <tr key={`print-hist-${r.emp_id}-${idx}`}>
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
                  សរុបរួម ({activeBucket.summary.rows.length} នាក់)
                </td>
                <td className="text-right font-mono">
                  {formatMoney(activeBucket.summary.totalBase)}
                </td>
                <td className="text-right font-mono">
                  +{formatMoney(activeBucket.summary.totalAllowancesOt)}
                </td>
                <td className="text-right font-mono text-amber-800">
                  -{formatMoney(activeBucket.summary.totalLateDeductions)}
                </td>
                <td className="text-right font-mono text-rose-700">
                  -{formatMoney(activeBucket.summary.totalDeductions)}
                </td>
                <td className="text-right font-mono">
                  {formatMoney(activeBucket.summary.totalGross)}
                </td>
                <td className="text-right font-mono">
                  {formatMoney(activeBucket.summary.totalNet)}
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
  }

  // ==================== HISTORICAL MONTHS OVERVIEW ====================
  return (
    <div className="space-y-5 font-siemreap">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
        {/* Header & Month/Year Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h3 className="font-muol text-slate-900 text-xl sm:text-2xl flex items-center gap-2.5">
              <History className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>ប្រវត្តិរបាយការណ៍ប្រាក់បៀវត្សរ៍</span>
            </h3>
            <p className="text-[15px] text-slate-600 mt-1">
              ពិនិត្យរបាយការណ៍ប្រាក់ខែចាស់ៗតាមខែ-ឆ្នាំ ដោយផ្អែកលើទិន្នន័យប្រាក់ខែដែលបានរក្សាទុកពិតប្រាកដ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2">
              <Calendar className="w-4 h-4 text-slate-600 shrink-0" />
              <label htmlFor="history-year-select" className="text-[14px] font-bold text-slate-700">
                ឆ្នាំ៖
              </label>
              <select
                id="history-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-transparent text-[14.5px] font-mono font-bold text-slate-900 focus:outline-none cursor-pointer"
              >
                <option value="ALL">ទាំងអស់</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2">
              <label htmlFor="history-month-select" className="text-[14px] font-bold text-slate-700">
                ខែ៖
              </label>
              <select
                id="history-month-select"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-[14.5px] font-bold text-slate-900 focus:outline-none cursor-pointer"
              >
                <option value="ALL">គ្រប់ខែ</option>
                {KHMER_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip Across Filtered Months */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[14.5px] text-slate-600 font-semibold block">
              ចំនួនខែដែលបានបិទបញ្ជី
            </span>
            <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
              {totalsAcrossFiltered.months} ខែ
            </span>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[14.5px] text-slate-600 font-semibold block">
              ប្រាក់ខែសរុប (Gross Total)
            </span>
            <span className="font-mono tabular-nums font-bold text-2xl text-slate-900 mt-1 block">
              {formatMoney(totalsAcrossFiltered.gross)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[14.5px] text-slate-600 font-semibold block">
              ការកាត់ប្រាក់សរុប
            </span>
            <span className="font-mono tabular-nums font-bold text-2xl text-rose-700 mt-1 block">
              - {formatMoney(totalsAcrossFiltered.deductions)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span className="text-[14.5px] text-emerald-800 font-semibold block">
              សរុបប្រាក់ខែសុទ្ធបានបើក
            </span>
            <span className="font-mono tabular-nums font-bold text-2xl text-emerald-700 mt-1 block">
              {formatMoney(totalsAcrossFiltered.net)}
            </span>
          </div>
        </div>

        {/* Historical Months Table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[15px] border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 text-[14.5px] font-bold border-b border-slate-200 whitespace-nowrap">
                  <th className="py-4 px-4">ខែ-ឆ្នាំប្រាក់ខែ</th>
                  <th className="py-4 px-4 text-center">បុគ្គលិក</th>
                  <th className="py-4 px-4">ថ្ងៃបិទបញ្ជី</th>
                  <th className="py-4 px-4 text-right">ប្រាក់គោលសរុប</th>
                  <th className="py-4 px-4 text-right">ប្រាក់ខែសរុប (Gross)</th>
                  <th className="py-4 px-4 text-right">ការកាត់ប្រាក់</th>
                  <th className="py-4 px-4 text-right">សុទ្ធប្រចាំខែ (Net)</th>
                  <th className="py-4 px-4 text-right">សកម្មភាព &amp; Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBuckets.length > 0 ? (
                  filteredBuckets.map((b) => {
                    const pdfBusy = exportingMonth === `${b.monthYear}-pdf`;
                    const xlsxBusy = exportingMonth === `${b.monthYear}-xlsx`;
                    return (
                      <tr key={b.monthYear} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {b.monthYear}
                        </td>
                        <td className="py-4 px-4 text-center font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-slate-500" />
                            {b.summary.rows.length} នាក់
                          </span>
                        </td>
                        <td className="py-4 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {b.finalizedDate || '—'}
                        </td>
                        <td className="py-4 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatMoney(b.summary.totalBase)}
                        </td>
                        <td className="py-4 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(b.summary.totalGross)}
                        </td>
                        <td className="py-4 px-4 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                          -{formatMoney(b.summary.totalDeductions)}
                        </td>
                        <td className="py-4 px-4 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                          {formatMoney(b.summary.totalNet)}
                        </td>
                        <td className="py-4 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedMonthKey(b.monthYear)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Eye className="w-4 h-4 shrink-0" />
                              <span>មើលលម្អិត</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleExportPdfForBucket(b)}
                              disabled={pdfBusy}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span>{pdfBusy ? '...' : 'PDF'}</span>
                            </button>
                            {canExport && (
                              <button
                                type="button"
                                onClick={() => void handleExportExcelForBucket(b)}
                                disabled={xlsxBusy}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 text-white text-[13.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                                <span>{xlsxBusy ? '...' : 'Excel'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8} className="py-14 px-6 text-center text-[15px] text-slate-500">
                      {buckets.length === 0
                        ? 'មិនទាន់មានប្រវត្តិរបាយការណ៍ប្រាក់បៀវត្សរ៍ដែលបានបិទបញ្ជីនៅឡើយទេ — សូមបិទបញ្ជីប្រចាំខែនៅជំហានទី ៣ ជាមុន។'
                        : 'គ្មានទិន្នន័យប្រវត្តិប្រាក់ខែសម្រាប់ឆ្នាំ ឬខែដែលបានជ្រើសរើសទេ។'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
