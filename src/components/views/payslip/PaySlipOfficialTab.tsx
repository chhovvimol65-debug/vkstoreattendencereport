import React from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Send,
  User,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { SystemSettings } from '../../../types';
import type { UnifiedPaySlipRecord } from '../../../utils/payrollFormula';
import { formatMoney } from '../../../utils/helpers';
import { formatDateTime12h } from '../../../services/shifts';
import { FormFieldError, getInputValidationClass } from '../../ui/FeedbackSystem';
import { PaySlipStatusBadge } from './PaySlipStatusBadge';
import type { PaySlipTab } from './payslip.logic';

interface PaySlipOfficialTabProps {
  myPaySlips: UnifiedPaySlipRecord[];
  selectedSlip: UnifiedPaySlipRecord | null;
  empId: string;
  empPosition: string;
  settings: SystemSettings;
  exchangeRate: number;
  slipDaysInMonth: number;
  slipDailyRate: number;
  grossEarnings: number;
  totalDeductions: number;
  comment: string;
  commentError: string;
  reviewFormRef: React.RefObject<HTMLFormElement | null>;
  onSelectSlip: (slipId: string) => void;
  onChangeComment: (v: string) => void;
  onClearCommentError: () => void;
  onApprove: () => void;
  onReject: () => void;
  onSwitchTab: (tab: PaySlipTab) => void;
  onInspectDailyMonth: (monthYear: string) => void;
}

export const PaySlipOfficialTab: React.FC<PaySlipOfficialTabProps> = ({
  myPaySlips,
  selectedSlip,
  empId,
  empPosition,
  settings,
  exchangeRate,
  slipDaysInMonth,
  slipDailyRate,
  grossEarnings,
  totalDeductions,
  comment,
  commentError,
  reviewFormRef,
  onSelectSlip,
  onChangeComment,
  onClearCommentError,
  onApprove,
  onReject,
  onSwitchTab,
  onInspectDailyMonth,
}) => {
  if (myPaySlips.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-4 no-print">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Send className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h3 className="font-sans text-base font-bold text-slate-900">
            មិនទាន់មាន Pay Slip ផ្លូវការនៅឡើយទេ
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            នៅពេលគណនេយ្យ ឬ Admin គណនាប្រាក់ខែប្រចាំខែរួច និងផ្ញើ Pay Slip មកឱ្យអ្នក (
            <span className="font-mono text-slate-700">{empId}</span>) នោះប័ណ្ណផ្លូវការនឹងបង្ហាញនៅទីនេះ។
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onSwitchTab('daily')}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>តាមដានប្រាក់ខែប្រចាំថ្ងៃ</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('history')}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <History className="w-4 h-4 shrink-0" />
            <span>មើលប្រវត្តិប្រាក់ខែ</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start print:block">
      {/* Left Column: Pay Slip Selector List */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden no-print">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">បញ្ជី Pay Slip របស់ខ្ញុំ</h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {myPaySlips.length} ខែ
          </span>
        </div>

        <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
          {myPaySlips.map((slip) => {
            const isSelected = selectedSlip?.id === slip.id;
            return (
              <button
                key={slip.id}
                type="button"
                onClick={() => onSelectSlip(slip.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                  isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    ខែ {slip.month_year}
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                    {formatMoney(slip.net_salary)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 mt-1.5">
                  <span className="text-xs text-slate-500 font-mono truncate">
                    {slip.payroll_id}
                  </span>
                  <PaySlipStatusBadge status={slip.review_status} payrollStatus={slip.status} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Column: Detailed Official Pay Slip & Approval Actions */}
      {selectedSlip && (
        <div className="lg:col-span-8 space-y-5 print:w-full print:space-y-0">
          <style media="print">{`@page { size: A4 portrait; margin: 10mm; }`}</style>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 print:border-slate-300 print:rounded-xl print:p-5 print:space-y-4 print:shadow-none print:break-inside-avoid">
            {/* Store & Document Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5 print:flex-row print:items-start print:justify-between print:pb-3 print:gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {settings.Store_Name || 'VK Store Phnom Penh'}
                </h3>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{settings.Store_Address}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{settings.Store_Phone}</span>
                </div>
              </div>
              <div className="sm:text-right shrink-0">
                <div className="text-xs font-semibold text-indigo-700">
                  ប័ណ្ណបើកប្រាក់បៀវត្សរ៍ (PAY SLIP)
                </div>
                <div className="text-xs font-mono text-slate-600 mt-1 tabular-nums">
                  {selectedSlip.payroll_id}
                </div>
                <div className="mt-1.5">
                  <PaySlipStatusBadge
                    status={selectedSlip.review_status}
                    payrollStatus={selectedSlip.status}
                  />
                </div>
              </div>
            </div>

            {/* Employee & Pay Period Details */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-1 text-xs border-b border-slate-100 pb-5 print:grid-cols-4 print:gap-3 print:py-0 print:pb-3">
              <div>
                <div className="text-slate-500 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>ឈ្មោះបុគ្គលិក</span>
                </div>
                <div className="text-sm font-bold text-slate-900 mt-1">
                  {selectedSlip.emp_name}
                </div>
                <div className="text-xs font-mono text-slate-500">
                  {selectedSlip.emp_id} · {empPosition}
                </div>
              </div>

              <div>
                <div className="text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>នាយកដ្ឋាន</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-1">
                  {selectedSlip.department}
                </div>
              </div>

              <div>
                <div className="text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>រយៈពេលបើកប្រាក់ខែ</span>
                </div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1 tabular-nums">
                  {selectedSlip.month_year}
                </div>
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  {selectedSlip.from_date} ដល់ {selectedSlip.to_date}
                </div>
              </div>

              <div>
                <div className="text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>វត្តមានសរុប</span>
                </div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1 tabular-nums">
                  {selectedSlip.days_worked} / {slipDaysInMonth} ថ្ងៃ
                </div>
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  {selectedSlip.total_hours} ម៉ោងធ្វើការ
                </div>
                {'paid_day_off_days' in selectedSlip &&
                  (selectedSlip.paid_day_off_days ?? 0) > 0 && (
                    <div className="text-xs font-mono text-sky-700 tabular-nums mt-0.5">
                      ស្កេន {selectedSlip.scan_days ?? 0} · Day Off មានប្រាក់{' '}
                      {selectedSlip.paid_day_off_days} ថ្ងៃ
                    </div>
                  )}
              </div>
            </div>

            {/* Detailed Breakdown: Earnings vs Deductions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 print:grid-cols-2 print:gap-4">
              {/* Earnings Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden print:border-slate-300">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between print:px-3 print:py-2">
                  <span className="text-xs font-bold text-slate-800">
                    ១. ប្រាក់ចំណូល (Earnings)
                  </span>
                  <span className="text-xs font-mono text-slate-500">KHR</span>
                </div>
                <table className="w-full text-xs print:text-[11.5px]">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-600">
                        ប្រាក់បៀវត្សរ៍គោល (Base Salary)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(selectedSlip.base_salary)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700 font-medium">
                        ប្រាក់ខែគណនាតាមថ្ងៃធ្វើការ ({selectedSlip.days_worked}/{slipDaysInMonth} ថ្ងៃ ·{' '}
                        {formatMoney(slipDailyRate)}/ថ្ងៃ)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(selectedSlip.calculated_salary)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        ប្រាក់ឧបត្ថម្ភផ្សេងៗ (Allowances)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        + {formatMoney(selectedSlip.allowances)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        ប្រាក់ថែមម៉ោង (Overtime Pay)
                        <span className="block text-[11px] text-slate-400">
                          ចេញក្រោយម៉ោងមិនគិត OT ស្វ័យប្រវត្តិ
                        </span>
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        + {formatMoney(selectedSlip.ot_pay)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-bold">
                      <td className="py-3 px-4 print:py-2 print:px-3 text-slate-900">
                        សរុបប្រាក់ចំណូលដុល (Gross Earnings)
                      </td>
                      <td className="py-3 px-4 print:py-2 print:px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatMoney(grossEarnings)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Deductions Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden print:border-slate-300">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between print:px-3 print:py-2">
                  <span className="text-xs font-bold text-slate-800">
                    ២. ការកាត់ទុក (Deductions)
                  </span>
                  <span className="text-xs font-mono text-slate-500">KHR</span>
                </div>
                <table className="w-full text-xs print:text-[11.5px]">
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        កាត់ប្រាក់មកយឺត (Late Deduction)
                        {Number(selectedSlip.late_minutes_total) > 0 && (
                          <span className="block text-[11px] font-mono text-amber-800">
                            មកយឺតសរុប {selectedSlip.late_minutes_total} នាទី (បង្គត់ឡើង 100៛)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-amber-800 font-semibold whitespace-nowrap">
                        - {formatMoney(Number(selectedSlip.late_deduction) || 0)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        វិភាគទាន ប.ស.ស (NSSF 2%)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        - {formatMoney(selectedSlip.nssf_deduction)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        ពន្ធលើប្រាក់បៀវត្សរ៍ (Tax Deduction)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        - {formatMoney(selectedSlip.tax_deduction)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        កាត់ប្រាក់កម្ចី / បុរេប្រទាន (Loan)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        - {formatMoney(selectedSlip.loan_deduction)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-slate-700">
                        ការកាត់ទុកផ្សេងៗ (Other Deductions)
                      </td>
                      <td className="py-2.5 px-4 print:py-1.5 print:px-3 text-right font-mono tabular-nums text-rose-600 whitespace-nowrap">
                        - {formatMoney(selectedSlip.other_deductions)}
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-bold">
                      <td className="py-3 px-4 print:py-2 print:px-3 text-slate-900">
                        សរុបការកាត់ទុក (Total Deductions)
                      </td>
                      <td className="py-3 px-4 print:py-2 print:px-3 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                        - {formatMoney(totalDeductions)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Net Take-Home Pay Summary */}
            <div className="border-t border-slate-200 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:flex-row print:items-center print:justify-between print:border print:border-emerald-200 print:bg-emerald-50/50 print:rounded-xl print:px-4 print:py-3">
              <div className="text-xs text-slate-500 space-y-1">
                <div>ប្រាក់ខែសុទ្ធត្រូវទទួល (Net Take-Home Pay)</div>
                {selectedSlip.sent_at && (
                  <div>
                    {selectedSlip.source === 'archive' ? 'បិទបញ្ជីនៅ៖ ' : 'ផ្ញើមកពិនិត្យនៅ៖ '}
                    <span className="font-mono text-slate-700 tabular-nums">
                      {formatDateTime12h(selectedSlip.sent_at)}
                    </span>
                  </div>
                )}
              </div>
              <div className="sm:text-right">
                <div className="text-2xl font-bold font-mono text-emerald-700 tabular-nums">
                  {formatMoney(selectedSlip.net_salary)}
                </div>
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  ≈ {formatMoney(selectedSlip.net_salary, 'USD', exchangeRate)} (អត្រា{' '}
                  {exchangeRate.toLocaleString('en-US')} ៛/$)
                </div>
              </div>
            </div>

            {/* Employee Confirmation / Review Section */}
            <div className="border-t border-slate-200 pt-5 space-y-4 no-print">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-[15px] font-bold text-slate-900">
                  ការផ្ទៀងផ្ទាត់ និងបញ្ជាក់របស់បុគ្គលិក (Employee Review)
                </h4>
                {selectedSlip.reviewed_at && (
                  <span className="text-[13px] text-slate-600 font-mono tabular-nums">
                    បានឆ្លើយតប៖ {formatDateTime12h(selectedSlip.reviewed_at)}
                  </span>
                )}
              </div>

              {selectedSlip.status === 'Finalized' || selectedSlip.source === 'archive' ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[13.5px] text-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      ប័ណ្ណបើកប្រាក់ខែនេះត្រូវបានបិទបញ្ជី និងចាក់សោរួចរាល់ (Finalized &amp; Locked)។
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectDailyMonth(selectedSlip.month_year)}
                    className="text-[13px] font-semibold text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    ផ្ទៀងផ្ទាត់ថ្ងៃ Scan →
                  </button>
                </div>
              ) : (() => {
                const isAlreadyReviewed =
                  selectedSlip.review_status === 'Approved' ||
                  selectedSlip.review_status === 'Rejected';
                return (
                  <form
                    ref={reviewFormRef}
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isAlreadyReviewed) return;
                      onApprove();
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="payslip-review-comment"
                        className="block text-sm font-semibold text-slate-800 mb-1.5"
                      >
                        មតិយោបល់ ឬកំណត់សម្គាល់ (ទាមទារបញ្ជាក់មូលហេតុប្រសិនបើបដិសេធ)
                      </label>
                      <textarea
                        id="payslip-review-comment"
                        rows={2}
                        value={comment}
                        disabled={isAlreadyReviewed}
                        aria-invalid={Boolean(commentError)}
                        onChange={(e) => {
                          onChangeComment(e.target.value);
                          if (commentError && e.target.value.trim()) {
                            onClearCommentError();
                          }
                        }}
                        placeholder={
                          isAlreadyReviewed
                            ? 'មិនមានមតិយោបល់បន្ថែម'
                            : 'ឧទាហរណ៍៖ ថ្ងៃធ្វើការ និងប្រាក់ឧបត្ថម្ភត្រឹមត្រូវ ឬ ខ្វះម៉ោងថែមម៉ោង ២ ម៉ោង...'
                        }
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed ${getInputValidationClass(
                          Boolean(commentError)
                        )}`}
                      />
                      <FormFieldError message={commentError} />
                    </div>

                    <div className="space-y-3">
                      <div className="text-[13px] text-slate-700 font-medium">
                        {selectedSlip.review_status === 'Pending'
                          ? 'សូមពិនិត្យតួលេខខាងលើឱ្យបានច្បាស់ មុនពេលចុចយល់ព្រម ឬបដិសេធ។'
                          : selectedSlip.review_status === 'Approved'
                            ? 'អ្នកបានចុចយល់ព្រមរួចរាល់ហើយ — មិនអាចកែប្រែ ឬចុចម្តងទៀតបានទេ (រង់ចាំ Admin បិទបញ្ជី)។'
                            : 'អ្នកបានចុចបដិសេធរួចរាល់ហើយ — មិនអាចចុចម្តងទៀតបានទេ (រង់ចាំគណនេយ្យ/Admin កែតម្រូវ និងផ្ញើមកម្តងទៀត)។'}
                      </div>

                      <div className="flex flex-nowrap items-center justify-start gap-2.5">
                        <button
                          type="button"
                          disabled={isAlreadyReviewed}
                          onClick={onReject}
                          className={`min-h-[42px] px-5 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                            isAlreadyReviewed
                              ? selectedSlip.review_status === 'Rejected'
                                ? 'bg-rose-700/80 text-white cursor-not-allowed opacity-85'
                                : 'bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer'
                          }`}
                        >
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>បដិសេធ</span>
                        </button>

                        <button
                          type="submit"
                          disabled={isAlreadyReviewed}
                          className={`min-h-[42px] px-5 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                            isAlreadyReviewed
                              ? selectedSlip.review_status === 'Approved'
                                ? 'bg-emerald-700/80 text-white cursor-not-allowed opacity-85'
                                : 'bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>យល់ព្រម</span>
                        </button>
                      </div>
                    </div>
                  </form>
                );
              })()}
            </div>

            {/* Printable Signature Footer */}
            <div className="hidden print:grid grid-cols-2 gap-8 pt-5 text-center text-xs text-slate-700">
              <div>
                <div className="h-10" />
                <div className="border-t border-slate-400 pt-1.5 font-semibold">
                  ហត្ថលេខាបុគ្គលិក ({selectedSlip.emp_name})
                </div>
              </div>
              <div>
                <div className="h-10" />
                <div className="border-t border-slate-400 pt-1.5 font-semibold">
                  ប្រធានគណនេយ្យ / អ្នកគ្រប់គ្រង
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
