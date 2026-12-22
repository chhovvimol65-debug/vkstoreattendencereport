import React from 'react';
import { createPortal } from 'react-dom';
import { FileText, Printer, X } from 'lucide-react';
import { PayrollArchive, PayrollItem } from '../../../types';
import { formatMoney } from '../../../utils/helpers';
import { getDaysInMonth, roundUpSalaryKHR } from '../../../utils/payrollFormula';

interface PayslipPreviewModalProps {
  payslip: PayrollItem | PayrollArchive;
  storeName: string;
  onClose: () => void;
}

export const PayslipPreviewModal: React.FC<PayslipPreviewModalProps> = ({
  payslip,
  storeName,
  onClose,
}) => {
  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
      >
        <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
          {/* Modal Controls */}
          <div className="flex items-center justify-between border-b border-slate-200 pb-3.5 mb-6 no-print">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-600" />
              <h3 className="font-bold text-slate-900 text-lg">
                ប័ណ្ណបើកប្រាក់បៀវត្សរ៍ (Official Payslip)
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[13.5px] flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>ព្រីនប័ណ្ណ (Print)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="បិទផ្ទាំង"
                className="min-h-[40px] min-w-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Printable Payslip Body */}
          <div className="border border-slate-200 rounded-2xl p-6 sm:p-8 bg-white space-y-6">
            <div className="text-center border-b border-slate-200 pb-4">
              <div className="font-extrabold text-xl text-slate-900 tracking-tight">
                {storeName}
              </div>
              <div className="text-[13px] text-slate-600 font-semibold mt-0.5">
                ប័ណ្ណបើកប្រាក់បៀវត្សរ៍បុគ្គលិក / SALARY PAYSLIP
              </div>
              <div className="text-sm font-mono font-bold text-indigo-700 mt-1">
                ខែ: {payslip.month_year}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-[13.5px]">
              <div>
                <span className="text-slate-600 block">ឈ្មោះបុគ្គលិក:</span>
                <strong className="text-[15px] text-slate-900">
                  {'emp_name' in payslip ? payslip.emp_name : payslip.name}
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block">កូដសម្គាល់:</span>
                <strong className="text-[15px] font-mono text-slate-900">
                  {payslip.emp_id}
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block">នាយកដ្ឋាន:</span>
                <strong className="text-slate-900">{payslip.department}</strong>
              </div>
              <div>
                <span className="text-slate-600 block">ថ្ងៃធ្វើការសរុប:</span>
                <strong className="text-slate-900 font-mono">
                  {payslip.days_worked} / {getDaysInMonth(payslip.month_year)} ថ្ងៃ
                </strong>
                {'paid_day_off_days' in payslip &&
                  (payslip.paid_day_off_days ?? 0) > 0 && (
                    <span className="block text-[12.5px] font-mono text-sky-700 mt-0.5">
                      ស្កេន {payslip.scan_days ?? 0} · Day Off មានប្រាក់{' '}
                      {payslip.paid_day_off_days}
                    </span>
                  )}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-[13.5px]">
                <thead className="bg-slate-50 font-bold text-slate-800 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3.5 text-left">ការគណនាប្រាក់ចំណូល</th>
                    <th className="py-2.5 px-3.5 text-right">ចំនួនទឹកប្រាក់</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់បៀវត្សរ៍មូលដ្ឋាន (Base Salary)</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatMoney(payslip.base_salary)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">
                      {(() => {
                        const mDays = getDaysInMonth(payslip.month_year);
                        const dRate =
                          mDays > 0
                            ? roundUpSalaryKHR((Number(payslip.base_salary) || 0) / mDays)
                            : 0;
                        return `ប្រាក់ខែគណនាតាមថ្ងៃធ្វើការ (${payslip.days_worked}/${mDays} ថ្ងៃ · ${formatMoney(dRate)}/ថ្ងៃ)`;
                      })()}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-900">
                      {formatMoney(payslip.calculated_salary)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់ឧបត្ថម្ភផ្សេងៗ (Allowances)</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      + {formatMoney(payslip.allowances || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់ថែមម៉ោង (OT Pay)</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                      + {formatMoney(payslip.ot_pay || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">
                      កាត់ប្រាក់មកយឺត (Late Deduction)
                      {Number(payslip.late_minutes_total) > 0 && (
                        <span className="ml-1.5 font-mono text-xs text-slate-500">
                          ({payslip.late_minutes_total} នាទី)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-amber-800 font-semibold">
                      - {formatMoney(Number(payslip.late_deduction) || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់កាត់វិភាគទាន ប.ស.ស (NSSF)</td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                      -{' '}
                      {formatMoney(
                        'nssf_deduction' in payslip
                          ? payslip.nssf_deduction
                          : Math.round(payslip.base_salary * 0.02)
                      )}
                    </td>
                  </tr>
                  {'tax_deduction' in payslip &&
                    Number(payslip.tax_deduction) > 0 && (
                      <tr>
                        <td className="py-2.5 px-3.5 text-slate-800">ពន្ធលើប្រាក់បៀវត្សរ៍ (Tax)</td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                          - {formatMoney(payslip.tax_deduction)}
                        </td>
                      </tr>
                    )}
                  {Number(payslip.loan_deduction) > 0 && (
                    <tr>
                      <td className="py-2.5 px-3.5 text-slate-800">កាត់ប្រាក់កម្ចី (Loan)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                        - {formatMoney(payslip.loan_deduction)}
                      </td>
                    </tr>
                  )}
                  {Number(payslip.other_deductions) > 0 && (
                    <tr>
                      <td className="py-2.5 px-3.5 text-slate-800">ការកាត់ទុកផ្សេងៗ (Other)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                        - {formatMoney(payslip.other_deductions)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-slate-50 font-bold text-[15px]">
                    <td className="py-3 px-3.5 text-slate-900">ប្រាក់ខែសុទ្ធត្រូវបើក (Net Salary)</td>
                    <td className="py-3 px-3.5 text-right font-mono tabular-nums text-emerald-700 text-base">
                      {formatMoney(payslip.net_salary)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-8 text-center text-[13px] text-slate-700">
              <div>
                <div className="h-14" />
                <div className="border-t border-slate-300 pt-1.5 font-bold">
                  ហត្ថលេខាបុគ្គលិក
                </div>
              </div>
              <div>
                <div className="h-14" />
                <div className="border-t border-slate-300 pt-1.5 font-bold">
                  ប្រធានគណនេយ្យ / អ្នកគ្រប់គ្រង
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <PayslipModalPrintPortal payslip={payslip} storeName={storeName} />,
          document.body
        )}
    </>
  );
};

interface PayslipModalPrintPortalProps {
  payslip: PayrollItem | PayrollArchive;
  storeName: string;
}

const PayslipModalPrintPortal: React.FC<PayslipModalPrintPortalProps> = ({
  payslip,
  storeName,
}) => {
  const empName = 'emp_name' in payslip ? payslip.emp_name : payslip.name;
  const daysInMonth = getDaysInMonth(payslip.month_year);
  const dailyRate =
    daysInMonth > 0 ? roundUpSalaryKHR((Number(payslip.base_salary) || 0) / daysInMonth) : 0;
  const nssf =
    'nssf_deduction' in payslip
      ? payslip.nssf_deduction
      : Math.round((Number(payslip.base_salary) || 0) * 0.02);

  return (
    <div className="payslip-print-portal bg-white text-slate-900 font-siemreap p-6 border border-slate-300 rounded-xl space-y-5 max-w-[190mm] mx-auto">
      <style media="print">{`@page { size: A4 portrait; margin: 10mm; }`}</style>

      <div className="text-center border-b border-slate-300 pb-4">
        <div className="font-extrabold text-xl text-slate-900 tracking-tight">{storeName}</div>
        <div className="text-[13px] text-slate-700 font-semibold mt-1">
          ប័ណ្ណបើកប្រាក់បៀវត្សរ៍បុគ្គលិក / SALARY PAYSLIP
        </div>
        <div className="text-sm font-mono font-bold text-indigo-700 mt-1">
          ខែ: {payslip.month_year}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] border-b border-slate-200 pb-4">
        <div>
          <span className="text-slate-600 block text-[12px]">ឈ្មោះបុគ្គលិក:</span>
          <strong className="text-[15px] text-slate-900">{empName}</strong>
        </div>
        <div>
          <span className="text-slate-600 block text-[12px]">កូដសម្គាល់:</span>
          <strong className="text-[15px] font-mono text-slate-900">{payslip.emp_id}</strong>
        </div>
        <div>
          <span className="text-slate-600 block text-[12px]">នាយកដ្ឋាន:</span>
          <strong className="text-slate-900">{payslip.department}</strong>
        </div>
        <div>
          <span className="text-slate-600 block text-[12px]">ថ្ងៃធ្វើការសរុប:</span>
          <strong className="text-slate-900 font-mono">
            {payslip.days_worked} / {daysInMonth} ថ្ងៃ
          </strong>
          {'paid_day_off_days' in payslip && (payslip.paid_day_off_days ?? 0) > 0 && (
            <span className="block text-[12px] font-mono text-sky-700 mt-0.5">
              ស្កេន {payslip.scan_days ?? 0} · Day Off មានប្រាក់ {payslip.paid_day_off_days}
            </span>
          )}
        </div>
      </div>

      <div className="border border-slate-300 rounded-xl overflow-hidden">
        <table className="w-full text-[13px] border-collapse">
          <thead className="bg-slate-50 font-bold text-slate-800 border-b border-slate-300">
            <tr>
              <th className="py-2.5 px-3.5 text-left">ការគណនាប្រាក់ចំណូល</th>
              <th className="py-2.5 px-3.5 text-right">ចំនួនទឹកប្រាក់</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់បៀវត្សរ៍មូលដ្ឋាន (Base Salary)</td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                {formatMoney(payslip.base_salary)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">
                ប្រាក់ខែគណនាតាមថ្ងៃធ្វើការ ({payslip.days_worked}/{daysInMonth} ថ្ងៃ ·{' '}
                {formatMoney(dailyRate)}/ថ្ងៃ)
              </td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-900">
                {formatMoney(payslip.calculated_salary)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់ឧបត្ថម្ភផ្សេងៗ (Allowances)</td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                + {formatMoney(payslip.allowances || 0)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់ថែមម៉ោង (OT Pay)</td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                + {formatMoney(payslip.ot_pay || 0)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">
                កាត់ប្រាក់មកយឺត (Late Deduction)
                {Number(payslip.late_minutes_total) > 0 && (
                  <span className="ml-1.5 font-mono text-[11.5px] text-slate-500">
                    ({payslip.late_minutes_total} នាទី)
                  </span>
                )}
              </td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-amber-800 font-semibold">
                - {formatMoney(Number(payslip.late_deduction) || 0)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-3.5 text-slate-800">ប្រាក់កាត់វិភាគទាន ប.ស.ស (NSSF)</td>
              <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                - {formatMoney(nssf)}
              </td>
            </tr>
            {'tax_deduction' in payslip && Number(payslip.tax_deduction) > 0 && (
              <tr>
                <td className="py-2.5 px-3.5 text-slate-800">ពន្ធលើប្រាក់បៀវត្សរ៍ (Tax)</td>
                <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                  - {formatMoney(payslip.tax_deduction)}
                </td>
              </tr>
            )}
            {Number(payslip.loan_deduction) > 0 && (
              <tr>
                <td className="py-2.5 px-3.5 text-slate-800">កាត់ប្រាក់កម្ចី (Loan)</td>
                <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                  - {formatMoney(payslip.loan_deduction)}
                </td>
              </tr>
            )}
            {Number(payslip.other_deductions) > 0 && (
              <tr>
                <td className="py-2.5 px-3.5 text-slate-800">ការកាត់ទុកផ្សេងៗ (Other)</td>
                <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-rose-700 font-semibold">
                  - {formatMoney(payslip.other_deductions)}
                </td>
              </tr>
            )}
            <tr className="bg-slate-50 font-bold text-[14.5px] border-t border-slate-300">
              <td className="py-3 px-3.5 text-slate-900">ប្រាក់ខែសុទ្ធត្រូវបើក (Net Salary)</td>
              <td className="py-3 px-3.5 text-right font-mono tabular-nums text-emerald-700 text-base">
                {formatMoney(payslip.net_salary)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-2 gap-10 pt-8 text-center text-[13px] text-slate-700">
        <div>
          <div className="h-14" />
          <div className="border-t border-slate-400 pt-1.5 font-bold">ហត្ថលេខាបុគ្គលិក</div>
        </div>
        <div>
          <div className="h-14" />
          <div className="border-t border-slate-400 pt-1.5 font-bold">
            ប្រធានគណនេយ្យ / អ្នកគ្រប់គ្រង
          </div>
        </div>
      </div>
    </div>
  );
};
