import React, { useState, useMemo, useEffect, useRef } from 'react';
import { FileText, Printer, Wallet, History, Banknote } from 'lucide-react';
import {
  AttendanceRecord,
  CurrentUser,
  DayOffScheduleConfig,
  EmployeeLoan,
  LeaveRequest,
  LoanRepayment,
  PayrollArchive,
  PayrollItem,
  SystemSettings,
} from '../../types';
import { formatMoney, getTodayDateString } from '../../utils/helpers';
import {
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveEmployeeShiftMode,
} from '../../services/shifts';
import { summarizeEmployeeLoans } from '../../services/employeeLoans';
import {
  buildEmployeeDailySalaryLedger,
  buildUnifiedEmployeePaySlips,
  getDaysInMonth,
  roundUpSalaryKHR,
  UnifiedPaySlipRecord,
} from '../../utils/payrollFormula';
import { focusFirstInvalidField, useFeedback } from '../ui/FeedbackSystem';
import { DailyFilter, PaySlipTab } from './payslip/payslip.logic';
import { PaySlipDailyTab } from './payslip/PaySlipDailyTab';
import { PaySlipOfficialTab } from './payslip/PaySlipOfficialTab';
import { PaySlipHistoryTab } from './payslip/PaySlipHistoryTab';
import { PaySlipLoansTab } from './payslip/PaySlipLoansTab';

interface PaySlipViewProps {
  payroll: PayrollItem[];
  payrollHistory: PayrollArchive[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  dayOffConfig: DayOffScheduleConfig;
  loans?: EmployeeLoan[];
  loanRepayments?: LoanRepayment[];
  currentUser: CurrentUser | null;
  settings: SystemSettings;
  onApprove: (id: string, comment?: string) => void;
  onReject: (id: string, comment?: string) => void;
}

export const PaySlipView: React.FC<PaySlipViewProps> = ({
  payroll,
  payrollHistory,
  attendance,
  leaves,
  dayOffConfig,
  loans = [],
  loanRepayments = [],
  currentUser,
  settings,
  onApprove,
  onReject,
}) => {
  const employee = currentUser?.employee;
  const empId = employee?.emp_id || '';
  const empPosition = employee?.position || 'បុគ្គលិក';
  const baseSalary = Number(employee?.base_salary) || 0;
  const exchangeRate = Number(settings.Exchange_Rate) || 4000;
  const todayStr = getTodayDateString();
  const currentMonthStr = todayStr.slice(0, 7);

  // Unified Pay Slips (Payroll + Archives deduplicated by month_year)
  const myPaySlips = useMemo(
    () => buildUnifiedEmployeePaySlips(empId, employee, payroll, payrollHistory),
    [empId, employee, payroll, payrollHistory]
  );

  const pendingReviewSlips = useMemo(
    () => myPaySlips.filter((p) => p.status !== 'Finalized' && p.review_status === 'Pending'),
    [myPaySlips]
  );

  const [activeTab, setActiveTab] = useState<PaySlipTab>('payslip');

  // Strictly scoped to logged-in employee's own emp_id
  const myLoanSummary = useMemo(
    () => summarizeEmployeeLoans(loans, loanRepayments, empId, currentMonthStr),
    [loans, loanRepayments, empId, currentMonthStr]
  );
  const [selectedDailyMonth, setSelectedDailyMonth] = useState<string>(currentMonthStr);
  const [selectedDayDate, setSelectedDayDate] = useState<string>(todayStr);
  const [dailyFilter, setDailyFilter] = useState<DailyFilter>('all');

  const { confirm, toast } = useFeedback();
  const [selectedId, setSelectedId] = useState<string>('');
  const [historyYearFilter, setHistoryYearFilter] = useState<string>('ALL');
  const [comment, setComment] = useState<string>('');
  const [commentError, setCommentError] = useState<string>('');
  const reviewFormRef = useRef<HTMLFormElement | null>(null);

  // Keep selectedId valid when slips update
  useEffect(() => {
    if (myPaySlips.length > 0) {
      const stillExists = myPaySlips.some((p) => p.id === selectedId);
      if (!stillExists) {
        setSelectedId(myPaySlips[0].id);
      }
    } else {
      setSelectedId('');
    }
  }, [myPaySlips, selectedId]);

  const selectedSlip: UnifiedPaySlipRecord | null =
    myPaySlips.find((p) => p.id === selectedId) || myPaySlips[0] || null;

  useEffect(() => {
    setCommentError('');
    if (selectedSlip) {
      setComment(selectedSlip.employee_comment || '');
    } else {
      setComment('');
    }
  }, [selectedSlip?.id]);

  const empShiftMode = useMemo(
    () => resolveEmployeeShiftMode(employee, settings),
    [employee, settings]
  );
  const shiftConfig = useMemo(() => parseCompanyShiftConfig(settings), [settings]);
  const weeklySchedule = useMemo(
    () => (empId ? parseEmployeeWeeklySchedulesMap(settings)[empId] || null : null),
    [empId, settings]
  );

  // Daily Salary Ledger for selectedDailyMonth
  const dailyLedger = useMemo(
    () =>
      buildEmployeeDailySalaryLedger({
        empId,
        baseSalary,
        monthYear: selectedDailyMonth,
        todayStr,
        attendance,
        leaves,
        dayOffConfig,
        shiftMode: empShiftMode,
        weeklySchedule,
        shiftConfig,
      }),
    [
      empId,
      baseSalary,
      selectedDailyMonth,
      todayStr,
      attendance,
      leaves,
      dayOffConfig,
      empShiftMode,
      weeklySchedule,
      shiftConfig,
    ]
  );

  // Sync selected calendar day when month changes
  useEffect(() => {
    if (!selectedDayDate.startsWith(`${selectedDailyMonth}-`)) {
      if (selectedDailyMonth === currentMonthStr) {
        setSelectedDayDate(todayStr);
      } else {
        setSelectedDayDate(`${selectedDailyMonth}-01`);
      }
    }
  }, [selectedDailyMonth, currentMonthStr, todayStr, selectedDayDate]);

  const selectedDayEntry = useMemo(
    () =>
      dailyLedger.entries.find((e) => e.date === selectedDayDate) ||
      dailyLedger.entries[0] ||
      null,
    [dailyLedger.entries, selectedDayDate]
  );

  const filteredLedgerEntries = useMemo(() => {
    return dailyLedger.entries.filter((entry) => {
      if (dailyFilter === 'scanned') {
        return entry.category === 'scanned_full' || entry.category === 'scanned_half';
      }
      if (dailyFilter === 'leave_off') {
        return (
          entry.category === 'paid_day_off' ||
          entry.category === 'unpaid_day_off' ||
          entry.category === 'paid_leave' ||
          entry.category === 'unpaid_leave'
        );
      }
      if (dailyFilter === 'absent') {
        return entry.category === 'absent';
      }
      return entry.category !== 'upcoming' || entry.date === todayStr;
    });
  }, [dailyLedger.entries, dailyFilter, todayStr]);

  // Leading empty cells for Monday-start calendar grid
  const leadingEmptyDays = useMemo(() => {
    const firstEntry = dailyLedger.entries[0];
    if (!firstEntry) return 0;
    return (firstEntry.weekday + 6) % 7;
  }, [dailyLedger.entries]);

  // History Year options & filtered list
  const historyYears = useMemo(() => {
    const set = new Set<string>();
    for (const s of myPaySlips) {
      if (s.month_year && s.month_year.length >= 4) {
        set.add(s.month_year.slice(0, 4));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [myPaySlips]);

  const filteredHistorySlips = useMemo(() => {
    if (historyYearFilter === 'ALL') return myPaySlips;
    return myPaySlips.filter((s) => s.month_year.startsWith(historyYearFilter));
  }, [myPaySlips, historyYearFilter]);

  const historyTotals = useMemo(() => {
    const count = filteredHistorySlips.length;
    const totalNet = filteredHistorySlips.reduce((sum, s) => sum + (Number(s.net_salary) || 0), 0);
    const totalDays = filteredHistorySlips.reduce(
      (sum, s) => sum + (Number(s.days_worked) || 0),
      0
    );
    const avgNet = count > 0 ? Math.round(totalNet / count) : 0;
    return { count, totalNet, totalDays, avgNet };
  }, [filteredHistorySlips]);

  const handleApprove = async () => {
    if (
      !selectedSlip ||
      selectedSlip.source === 'archive' ||
      selectedSlip.status === 'Finalized' ||
      selectedSlip.review_status !== 'Pending'
    ) {
      return;
    }
    setCommentError('');
    const decision = await confirm({
      tone: 'success',
      title: `បញ្ជាក់ការយល់ព្រមលើ Pay Slip (${selectedSlip.month_year})`,
      message: 'តើអ្នកបានផ្ទៀងផ្ទាត់តួលេខប្រាក់ខែ ថ្ងៃធ្វើការ និងការកាត់ទុកត្រឹមត្រូវរួចរាល់ហើយមែនទេ?',
      details: [
        `កូដប័ណ្ណ៖ ${selectedSlip.payroll_id}`,
        `ថ្ងៃធ្វើការ៖ ${selectedSlip.days_worked} ថ្ងៃ`,
        `ប្រាក់ខែសុទ្ធត្រូវទទួល៖ ${formatMoney(selectedSlip.net_salary)}`,
      ],
      confirmText: 'បញ្ជាក់ & យល់ព្រម',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });
    if (decision !== 'confirm') return;

    try {
      onApprove(selectedSlip.id, comment.trim());
      toast({
        type: 'success',
        title: 'បានយល់ព្រមលើ Pay Slip ជោគជ័យ',
        message: `ប័ណ្ណបើកប្រាក់ខែ ${selectedSlip.month_year} (${formatMoney(selectedSlip.net_salary)})`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចបញ្ជាក់យល់ព្រមបានទេ',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    }
  };

  const handleReject = async () => {
    if (
      !selectedSlip ||
      selectedSlip.source === 'archive' ||
      selectedSlip.status === 'Finalized' ||
      selectedSlip.review_status !== 'Pending'
    ) {
      return;
    }
    if (!comment.trim()) {
      const errMsg =
        'សូមបញ្ជាក់មូលហេតុខ្លីៗនៅក្នុងប្រអប់មតិយោបល់ មុនពេលចុចបដិសេធ ដើម្បីឱ្យអ្នកគ្រប់គ្រងពិនិត្យកែតម្រូវ។';
      setCommentError(errMsg);
      toast({
        type: 'error',
        title: 'ត្រូវការមូលហេតុបដិសេធ',
        message: errMsg,
      });
      setTimeout(() => focusFirstInvalidField(reviewFormRef.current), 40);
      return;
    }

    const decision = await confirm({
      tone: 'danger',
      title: `បញ្ជាក់ការបដិសេធ Pay Slip (${selectedSlip.month_year})`,
      message: 'មូលហេតុរបស់អ្នកនឹងត្រូវបញ្ជូនទៅគណនេយ្យ/Admin ដើម្បីពិនិត្យ និងកែតម្រូវឡើងវិញ។',
      details: [
        `កូដប័ណ្ណ៖ ${selectedSlip.payroll_id}`,
        `មតិយោបល់៖ ${comment.trim()}`,
      ],
      confirmText: 'បញ្ជាក់ & បដិសេធ',
      cancelText: 'បន្តពិនិត្យ',
    });
    if (decision !== 'confirm') return;

    try {
      setCommentError('');
      onReject(selectedSlip.id, comment.trim());
      toast({
        type: 'success',
        title: `បានបញ្ជូនសំណើកែតម្រូវសម្រាប់ខែ ${selectedSlip.month_year}`,
        message: 'អ្នកគ្រប់គ្រងនឹងពិនិត្យមតិយោបល់របស់អ្នកឆាប់ៗនេះ។',
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចបដិសេធបានទេ',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    }
  };

  const handleOpenSlipFromHistory = (slipId: string, shouldPrint: boolean = false) => {
    setSelectedId(slipId);
    setCommentError('');
    setActiveTab('payslip');
    if (shouldPrint) {
      setTimeout(() => {
        window.print();
      }, 150);
    }
  };

  // Breakdown calculations for selected Official Pay Slip
  const grossEarnings = selectedSlip
    ? (Number(selectedSlip.calculated_salary) || 0) +
      (Number(selectedSlip.allowances) || 0) +
      (Number(selectedSlip.ot_pay) || 0)
    : 0;

  const totalDeductions = selectedSlip
    ? (Number(selectedSlip.late_deduction) || 0) +
      (Number(selectedSlip.nssf_deduction) || 0) +
      (Number(selectedSlip.tax_deduction) || 0) +
      (Number(selectedSlip.loan_deduction) || 0) +
      (Number(selectedSlip.other_deductions) || 0)
    : 0;

  const slipDaysInMonth = selectedSlip ? getDaysInMonth(selectedSlip.month_year) : 30;
  const slipDailyRate =
    selectedSlip && slipDaysInMonth > 0
      ? roundUpSalaryKHR((Number(selectedSlip.base_salary) || 0) / slipDaysInMonth)
      : 0;

  return (
    <div className="space-y-5 sm:space-y-6 min-w-0 print:space-y-0">
      {/* Page Header + 3-Tab Segmented Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 no-print">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600 shrink-0" />
            <span className="truncate">ប្រាក់ខែ និង Pay Slip របស់ខ្ញុំ</span>
          </h2>
          <p className="text-[13px] text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-800">{employee?.name || empId}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{empId}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">គោល {formatMoney(baseSalary)}</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('payslip')}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'payslip'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0 hidden sm:block" />
              <span className="truncate">
                Pay Slip{pendingReviewSlips.length > 0 ? ` (${pendingReviewSlips.length})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('daily')}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0 hidden sm:block" />
              <span className="sm:hidden truncate">ប្រាក់ប្រចាំថ្ងៃ</span>
              <span className="hidden sm:inline">ប្រាក់ខែប្រចាំថ្ងៃ</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4 shrink-0 hidden sm:block" />
              <span className="sm:hidden truncate">ប្រវត្តិ ({myPaySlips.length})</span>
              <span className="hidden sm:inline">ប្រវត្តិប្រាក់ខែ ({myPaySlips.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('loans')}
              className={`min-h-[40px] px-3 sm:px-4 py-1.5 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'loans'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Banknote className="w-4 h-4 shrink-0 hidden sm:block" />
              <span className="sm:hidden truncate">
                ប្រាក់កម្ចី{myLoanSummary.activeCount > 0 ? ` (${myLoanSummary.activeCount})` : ''}
              </span>
              <span className="hidden sm:inline">
                ប្រាក់កម្ចីរបស់ខ្ញុំ{myLoanSummary.activeCount > 0 ? ` (${myLoanSummary.activeCount})` : ''}
              </span>
            </button>
          </div>

          {activeTab === 'payslip' && selectedSlip && (
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>ព្រីនប័ណ្ណ (Print)</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'daily' && (
        <PaySlipDailyTab
          pendingReviewSlips={pendingReviewSlips}
          dailyLedger={dailyLedger}
          filteredLedgerEntries={filteredLedgerEntries}
          selectedDayEntry={selectedDayEntry}
          leadingEmptyDays={leadingEmptyDays}
          baseSalary={baseSalary}
          exchangeRate={exchangeRate}
          dayOffConfig={dayOffConfig}
          selectedDailyMonth={selectedDailyMonth}
          selectedDayDate={selectedDayDate}
          todayStr={todayStr}
          dailyFilter={dailyFilter}
          onChangeDailyMonth={setSelectedDailyMonth}
          onSelectDayDate={setSelectedDayDate}
          onChangeDailyFilter={setDailyFilter}
          onReviewPendingSlip={(slipId) => {
            setSelectedId(slipId);
            setActiveTab('payslip');
          }}
        />
      )}

      {activeTab === 'payslip' && (
        <PaySlipOfficialTab
          myPaySlips={myPaySlips}
          selectedSlip={selectedSlip}
          empId={empId}
          empPosition={empPosition}
          settings={settings}
          exchangeRate={exchangeRate}
          slipDaysInMonth={slipDaysInMonth}
          slipDailyRate={slipDailyRate}
          grossEarnings={grossEarnings}
          totalDeductions={totalDeductions}
          comment={comment}
          commentError={commentError}
          reviewFormRef={reviewFormRef}
          onSelectSlip={(slipId) => {
            setSelectedId(slipId);
            setCommentError('');
          }}
          onChangeComment={setComment}
          onClearCommentError={() => setCommentError('')}
          onApprove={() => void handleApprove()}
          onReject={() => void handleReject()}
          onSwitchTab={setActiveTab}
          onInspectDailyMonth={(monthYear) => {
            setSelectedDailyMonth(monthYear);
            setActiveTab('daily');
          }}
        />
      )}

      {activeTab === 'history' && (
        <PaySlipHistoryTab
          historyTotals={historyTotals}
          historyYears={historyYears}
          historyYearFilter={historyYearFilter}
          filteredHistorySlips={filteredHistorySlips}
          exchangeRate={exchangeRate}
          onChangeYearFilter={setHistoryYearFilter}
          onOpenSlipFromHistory={handleOpenSlipFromHistory}
          onSwitchTab={setActiveTab}
        />
      )}

      {activeTab === 'loans' && (
        <PaySlipLoansTab
          myLoanSummary={myLoanSummary}
          empName={employee?.name}
          empId={empId}
          exchangeRate={exchangeRate}
        />
      )}
    </div>
  );
};
