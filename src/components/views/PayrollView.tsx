import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AttendanceRecord,
  CurrentUser,
  Employee,
  EmployeeLoan,
  LoanRepayment,
  PayrollArchive,
  PayrollItem,
  PayrollModification,
  SystemSettings,
} from '../../types';
import { canUserDo, formatMoney } from '../../utils/helpers';
import { PayrollModificationHistoryView } from './PayrollModificationHistoryView';
import { EmployeeLoansPanel } from './EmployeeLoansPanel';
import { PayrollHistoryView } from './PayrollHistoryView';
import { TelegramPayslipAlertModal } from '../TelegramPayslipAlertModal';
import { exportAccountingPayrollExcel } from '../../services/payrollAccountingExcel';
import {
  buildAccountingReportForMonth,
  buildHistoricalMonthBuckets,
} from '../../utils/payrollReportBuilder';
import { getDaysInMonth, roundUpSalaryKHR } from '../../utils/payrollFormula';
import { focusFirstInvalidField, useFeedback } from '../ui/FeedbackSystem';
import {
  AdjustErrors,
  PayrollAdjustPayload,
  PayrollStep,
  PeriodErrors,
  ReviewFilter,
  StagedDraftEditableField,
  StepDefinition,
  computeAdjustTotals,
  computeMissedShiftDates,
  computeMonthDateRange,
  computePeriodTotals,
  computeQuickMonthStr,
  filterStep2Rows,
  updateStagedDraftField,
  validateAdjustPayload,
  validatePeriodInputs,
} from './payroll/payroll.logic';
import { PayrollStep1Generate } from './payroll/PayrollStep1Generate';
import { PayrollStep2Review } from './payroll/PayrollStep2Review';
import { PayrollStep3Close } from './payroll/PayrollStep3Close';
import { PayrollStep4AccountingReport } from './payroll/PayrollStep4AccountingReport';
import { CloseMonthModal } from './payroll/CloseMonthModal';
import { PayslipPreviewModal } from './payroll/PayslipPreviewModal';
import { PayrollAdjustModal } from './payroll/PayrollAdjustModal';
import { PayrollToolbar } from './payroll/PayrollToolbar';
import { PayrollStepper } from './payroll/PayrollStepper';

export type { PayrollAdjustPayload };

interface PayrollViewProps {
  payroll: PayrollItem[];
  payrollHistory: PayrollArchive[];
  payrollModifications: PayrollModification[];
  employees: Employee[];
  attendance?: AttendanceRecord[];
  loans: EmployeeLoan[];
  loanRepayments: LoanRepayment[];
  loansSchemaMissing?: boolean;
  currentUser: CurrentUser | null;
  settings?: SystemSettings;
  onGenerate: (monthYear: string, fromDate: string, toDate: string) => void;
  onPreviewGenerate?: (monthYear: string, fromDate: string, toDate: string) => PayrollItem[];
  onSaveGeneratedDrafts?: (monthYear: string, drafts: PayrollItem[]) => PayrollItem[];
  onSendToEmployee: (id: string) => void;
  onSendAllToEmployees: (monthYear?: string) => number;
  onSendTelegramAlert?: (message: string) => Promise<{ success: boolean; message: string }>;
  onAdjustPayrollItem: (
    id: string,
    updates: PayrollAdjustPayload,
    resend?: boolean,
    reason?: string
  ) => void;
  onFinalize: (id: string) => void;
  onFinalizeMonth?: (
    monthYear: string,
    options?: { postToAccounting?: boolean; note?: string }
  ) => { finalizedCount: number; totalNet: number; accountingPosted: boolean };
  onSyncAttendanceRange?: (fromDate: string, toDate: string) => Promise<unknown>;
  onCreateLoan: (input: {
    emp_id: string;
    principal_amount: number;
    loan_date: string;
    start_month: string;
    monthly_deduction?: number;
    repayment_months?: number;
    note?: string;
  }) => void;
  onUpdateLoan: (
    loanId: string,
    updates: {
      monthly_deduction?: number;
      repayment_months?: number;
      start_month?: string;
      note?: string;
    }
  ) => void;
  onSetLoanStatus: (loanId: string, nextStatus: 'Active' | 'Paused') => void;
  onRecordManualRepayment: (input: {
    loan_id: string;
    amount: number;
    note?: string;
  }) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  payroll,
  payrollHistory,
  payrollModifications,
  employees,
  attendance = [],
  loans,
  loanRepayments,
  loansSchemaMissing = false,
  currentUser,
  settings,
  onGenerate,
  onPreviewGenerate,
  onSaveGeneratedDrafts,
  onSendToEmployee,
  onSendAllToEmployees,
  onSendTelegramAlert,
  onAdjustPayrollItem,
  onFinalize,
  onFinalizeMonth,
  onSyncAttendanceRange,
  onCreateLoan,
  onUpdateLoan,
  onSetLoanStatus,
  onRecordManualRepayment,
}) => {
  const actor = currentUser?.employee || 'Staff';
  const canGenerate = canUserDo(actor, 'payroll_generate');
  const canSend = canUserDo(actor, 'payroll_send');
  const canAdjust = canUserDo(actor, 'payroll_adjust');
  const canViewModHistory = canUserDo(actor, 'payroll_mod_history');
  const canFinalize = canUserDo(actor, 'payroll_finalize');
  const canManageLoans = canUserDo(actor, 'loans_manage');
  const canWriteAccounting = canUserDo(actor, 'accounting_write');
  const canExport = canUserDo(actor, 'export');

  const { confirm, toast } = useFeedback();

  // Default Finance directly to Accounting Report; HR/Admin/Manager start at Step 1
  const [activeStep, setActiveStep] = useState<PayrollStep>(canGenerate ? 'step1' : 'step4');
  const [showModHistory, setShowModHistory] = useState<boolean>(false);
  const [showLoansPanel, setShowLoansPanel] = useState<boolean>(false);
  const [showPayrollHistory, setShowPayrollHistory] = useState<boolean>(false);
  const [historyPayrollFilter, setHistoryPayrollFilter] = useState<string>('');

  // Shared Active Period (drives Steps 1-4 consistently)
  const now = new Date();
  const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [monthVal, setMonthVal] = useState<string>(currentMonthStr);
  const [fromDate, setFromDate] = useState<string>(`${currentMonthStr}-01`);
  const [toDate, setToDate] = useState<string>(
    new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10)
  );
  const periodFormRef = useRef<HTMLFormElement>(null);
  const [periodErrors, setPeriodErrors] = useState<PeriodErrors>({});

  useEffect(() => {
    if (!onSyncAttendanceRange || !fromDate || !toDate || fromDate > toDate) return;
    void onSyncAttendanceRange(fromDate, toDate);
  }, [fromDate, toDate, onSyncAttendanceRange]);

  // Step 2 filters
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Step 3 archive view scope & close modal
  const [showAllArchiveMonths, setShowAllArchiveMonths] = useState<boolean>(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState<boolean>(false);
  const [postExpenseOnClose, setPostExpenseOnClose] = useState<boolean>(true);
  const [closingNote, setClosingNote] = useState<string>('');
  const [closeNoteError, setCloseNoteError] = useState<string>('');
  const closeFormRef = useRef<HTMLFormElement>(null);

  // Step 4 report options & Preview Modals
  const [reportScope, setReportScope] = useState<'finalized' | 'all'>('finalized');
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [isTelegramAlertOpen, setIsTelegramAlertOpen] = useState<boolean>(false);

  // Payslip Modal State
  const [selectedPayslip, setSelectedPayslip] = useState<PayrollItem | PayrollArchive | null>(null);

  // Staging Preview Drafts (Admin edits inline before saving)
  const [stagedDrafts, setStagedDrafts] = useState<PayrollItem[] | null>(null);
  const [stagedMonth, setStagedMonth] = useState<string | null>(null);

  // Admin Adjustment Modal State
  const [adjustingItem, setAdjustingItem] = useState<PayrollItem | null>(null);
  const [adjustReason, setAdjustReason] = useState<string>('');
  const [adjustForm, setAdjustForm] = useState<PayrollAdjustPayload>({
    days_worked: 0,
    calculated_salary: 0,
    allowances: 0,
    ot_pay: 0,
    late_deduction: 0,
    nssf_deduction: 0,
    tax_deduction: 0,
    loan_deduction: 0,
    other_deductions: 0,
  });
  const adjustInitialRef = useRef<{ form: PayrollAdjustPayload; reason: string } | null>(null);
  const adjustFormRef = useRef<HTMLFormElement>(null);
  const [adjustErrors, setAdjustErrors] = useState<AdjustErrors>({});

  const storeName = settings?.Store_Name || 'VK STORE PHNOM PENH';
  const daysInMonth = useMemo(() => getDaysInMonth(monthVal), [monthVal]);

  const getModCount = (payrollId: string) =>
    payrollModifications.filter((m) => m.payroll_id === payrollId).length;

  const openModHistoryFor = (payrollId: string) => {
    setHistoryPayrollFilter(payrollId);
    setShowModHistory(true);
  };

  const handleMonthChange = (newMonth: string) => {
    setMonthVal(newMonth);
    setPeriodErrors({});
    if (stagedMonth && newMonth !== stagedMonth) {
      setStagedDrafts(null);
      setStagedMonth(null);
    }
    const range = computeMonthDateRange(newMonth);
    if (range) {
      setFromDate(range.fromDate);
      setToDate(range.toDate);
    }
  };

  const handleQuickMonth = (which: 'this' | 'last') => {
    handleMonthChange(computeQuickMonthStr(which));
  };

  // Period-scoped data
  const monthPayroll = useMemo(
    () => payroll.filter((p) => p.month_year === monthVal),
    [payroll, monthVal]
  );

  const monthDrafts = useMemo(
    () => monthPayroll.filter((p) => p.status === 'Draft'),
    [monthPayroll]
  );

  const monthFinalizedItems = useMemo(
    () => monthPayroll.filter((p) => p.status === 'Finalized'),
    [monthPayroll]
  );

  const monthArchives = useMemo(
    () => payrollHistory.filter((h) => h.month_year === monthVal),
    [payrollHistory, monthVal]
  );

  const displayedArchives = useMemo(
    () => (showAllArchiveMonths ? payrollHistory : monthArchives),
    [showAllArchiveMonths, payrollHistory, monthArchives]
  );

  const unsentDraftCount = useMemo(
    () =>
      monthDrafts.filter((p) => !p.sent_to_employee || p.review_status === 'Rejected').length,
    [monthDrafts]
  );

  const approvedCount = useMemo(
    () =>
      monthPayroll.filter(
        (p) => p.status === 'Finalized' || p.review_status === 'Approved'
      ).length,
    [monthPayroll]
  );

  const pendingReviewCount = useMemo(
    () =>
      monthDrafts.filter((p) => p.sent_to_employee && p.review_status === 'Pending').length,
    [monthDrafts]
  );

  const rejectedCount = useMemo(
    () => monthDrafts.filter((p) => p.review_status === 'Rejected').length,
    [monthDrafts]
  );

  const isMonthClosed =
    (monthPayroll.length > 0 && monthDrafts.length === 0) ||
    (monthPayroll.length === 0 && monthArchives.length > 0);

  const activeStagedDrafts = useMemo(
    () => (stagedDrafts && stagedMonth === monthVal ? stagedDrafts : null),
    [stagedDrafts, stagedMonth, monthVal]
  );

  const periodTotals = useMemo(
    () =>
      computePeriodTotals(
        activeStagedDrafts
          ? [...monthFinalizedItems, ...activeStagedDrafts]
          : monthPayroll
      ),
    [activeStagedDrafts, monthFinalizedItems, monthPayroll]
  );

  const step2Rows = useMemo(
    () => filterStep2Rows(monthPayroll, reviewFilter, searchQuery),
    [monthPayroll, reviewFilter, searchQuery]
  );

  const accountingReportData = useMemo(
    () =>
      buildAccountingReportForMonth({
        monthYear: monthVal,
        reportScope,
        monthPayroll,
        monthArchives,
        employees,
      }),
    [monthVal, reportScope, monthPayroll, monthArchives, employees]
  );

  const historicalMonthCount = useMemo(
    () =>
      buildHistoricalMonthBuckets({
        payrollHistory,
        payroll,
        employees,
      }).length,
    [payrollHistory, payroll, employees]
  );

  const handleGeneratePeriod = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isMonthClosed) {
      toast({
        type: 'info',
        title: `ខែ ${monthVal} បានគណនា និងបិទបញ្ជីរួចហើយ`,
        message: 'មិនអាចគណនាឡើងវិញលើខែដែលបានបិទបញ្ជី (Finalized) បានទេ។ សូមមើលរបាយការណ៍នៅជំហានទី ៤ ឬប្រវត្តិប្រាក់បៀវត្សរ៍។',
      });
      return;
    }
    const errs = validatePeriodInputs(monthVal, fromDate, toDate);
    if (Object.keys(errs).length > 0) {
      setPeriodErrors(errs);
      toast({
        type: 'error',
        title: 'ព័ត៌មានកាលបរិច្ឆេទមិនត្រឹមត្រូវ',
        message: 'សូមពិនិត្យ និងកែប្រែវាលដែលមានសញ្ញាក្រហមជាមុនសិន។',
      });
      focusFirstInvalidField(periodFormRef.current);
      return;
    }
    setPeriodErrors({});

    const hasDrafts = monthDrafts.length > 0;
    const choice = await confirm({
      tone: hasDrafts ? 'warning' : 'primary',
      title: hasDrafts
        ? `គណនាប្រាក់ខែឡើងវិញ (${monthVal})`
        : `បញ្ជាក់ការគណនាប្រាក់ខែ (${monthVal})`,
      message: hasDrafts
        ? `ខែ ${monthVal} មានទិន្នន័យ Draft ចំនួន ${monthDrafts.length} នាក់រួចហើយ។ ការគណនាថ្មីនឹងធ្វើបច្ចុប្បន្នភាពតួលេខតាមវត្តមានចុងក្រោយ។ តើអ្នកពិតជាចង់បន្តមែនទេ?`
        : `តើអ្នកពិតជាចង់គណនាប្រាក់បៀវត្សរ៍សម្រាប់ខែ ${monthVal} ឥឡូវនេះមែនទេ?`,
      details: [
        `ខែគណនា៖ ${monthVal} (${daysInMonth} ថ្ងៃ)`,
        `ចន្លោះកាលបរិច្ឆេទ៖ ${fromDate} ដល់ ${toDate}`,
        `បុគ្គលិកសកម្ម៖ ${employees.filter((emp) => emp.status === 'Active').length} នាក់`,
      ],
      confirmText: 'គណនាប្រាក់ខែឥឡូវ',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    try {
      if (onSyncAttendanceRange) {
        await onSyncAttendanceRange(fromDate, toDate);
      }
      if (onPreviewGenerate && onSaveGeneratedDrafts) {
        const preview = onPreviewGenerate(monthVal, fromDate, toDate);
        if (preview.length === 0) {
          toast({
            type: 'info',
            title: `គ្មានបុគ្គលិកថ្មីសម្រាប់គណនា (${monthVal})`,
            message: 'បុគ្គលិកសកម្មទាំងអស់ត្រូវបានបិទបញ្ជី (Finalized) រួចរាល់ ឬមិនមានបុគ្គលិកសកម្មទេ។',
          });
          return;
        }
        setStagedDrafts(preview);
        setStagedMonth(monthVal);
        toast({
          type: 'success',
          title: `បានគណនាទិន្នន័យបណ្តោះអាសន្ន (${monthVal})`,
          message: 'អ្នកអាចកែប្រែតួលេខប្រាក់ខែផ្ទាល់ក្នុងតារាង រួចចុច «រក្សាទុកប្រាក់ខែ» ដើម្បីរក្សាទុក។',
        });
      } else {
        onGenerate(monthVal, fromDate, toDate);
        toast({
          type: 'success',
          title: `គណនាប្រាក់ខែខែ ${monthVal} រួចរាល់`,
          message: 'សូមពិនិត្យតួលេខ ឬបន្តទៅជំហានទី ២ ដើម្បីផ្ញើ Payslip ទៅបុគ្គលិក។',
        });
      }
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចគណនាប្រាក់ខែបានទេ',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    }
  };

  const handleUpdateStagedField = useCallback(
    (empId: string, field: StagedDraftEditableField, value: number) => {
      setStagedDrafts((prev) => {
        if (!prev) return prev;
        return prev.map((item) =>
          item.emp_id === empId ? updateStagedDraftField(item, field, value) : item
        );
      });
    },
    []
  );

  const handleDiscardStagedDrafts = useCallback(async () => {
    if (!activeStagedDrafts || activeStagedDrafts.length === 0) return;
    const choice = await confirm({
      tone: 'warning',
      title: `បោះបង់ទិន្នន័យបណ្តោះអាសន្ន (${monthVal})?`,
      message: 'ការកែប្រែប្រាក់ខែក្នុងតារាងបណ្តោះអាសន្ននឹងមិនត្រូវបានរក្សាទុកទេ។',
      confirmText: 'បោះបង់',
      cancelText: 'បន្តកែប្រែ',
    });
    if (choice !== 'confirm') return;
    setStagedDrafts(null);
    setStagedMonth(null);
  }, [activeStagedDrafts, confirm, monthVal]);

  const handleSaveStagedDrafts = useCallback(async () => {
    if (!activeStagedDrafts || !onSaveGeneratedDrafts) return;
    const stagedTotals = computePeriodTotals(activeStagedDrafts);
    const choice = await confirm({
      tone: 'primary',
      title: `បញ្ជាក់ការរក្សាទុកប្រាក់ខែ (${monthVal})`,
      message: `តើអ្នកចង់រក្សាទុកបញ្ជីប្រាក់ខែចំនួន ${activeStagedDrafts.length} នាក់ទៅក្នុងប្រព័ន្ធឥឡូវនេះមែនទេ?`,
      details: [
        `ចំនួនបុគ្គលិក៖ ${activeStagedDrafts.length} នាក់`,
        `ចំណូលដុលសរុប (Gross)៖ ${formatMoney(stagedTotals.gross)}`,
        `កាត់មកយឺតសរុប៖ -${formatMoney(stagedTotals.lateDeduction)}`,
        `ប្រាក់ខែសុទ្ធសរុប (Net)៖ ${formatMoney(stagedTotals.net)}`,
      ],
      confirmText: 'រក្សាទុកប្រាក់ខែឥឡូវ',
      cancelText: 'ត្រឡប់កែប្រែ',
    });
    if (choice !== 'confirm') return;

    onSaveGeneratedDrafts(monthVal, activeStagedDrafts);
    setStagedDrafts(null);
    setStagedMonth(null);
    toast({
      type: 'success',
      title: `បានរក្សាទុកប្រាក់ខែខែ ${monthVal} រួចរាល់`,
      message: 'សូមពិនិត្យ ឬបន្តទៅជំហានទី ២ ដើម្បីផ្ញើ Payslip ទៅបុគ្គលិក។',
    });
  }, [activeStagedDrafts, onSaveGeneratedDrafts, confirm, monthVal, toast]);

  const handleSendOne = async (p: PayrollItem) => {
    const choice = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការផ្ញើ Pay Slip',
      message: `តើអ្នកពិតជាចង់ផ្ញើ Pay Slip ខែ ${p.month_year} ទៅឱ្យ ${p.emp_name} ពិនិត្យមែនទេ?`,
      details: [
        `បុគ្គលិក៖ ${p.emp_name} (${p.emp_id})`,
        `ប្រាក់ខែសុទ្ធ (Net)៖ ${formatMoney(p.net_salary)}`,
        `ថ្ងៃធ្វើការ៖ ${p.days_worked} ថ្ងៃ`,
      ],
      confirmText: 'ផ្ញើ Pay Slip',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    onSendToEmployee(p.id);
    toast({
      type: 'success',
      title: 'បានផ្ញើ Pay Slip រួចរាល់',
      message: `Pay Slip (${p.month_year}) ត្រូវបានផ្ញើទៅឱ្យ ${p.emp_name}។`,
    });
  };

  const handleSendAll = async () => {
    const choice = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការផ្ញើ Pay Slip ទាំងអស់',
      message: `តើអ្នកពិតជាចង់ផ្ញើ Pay Slip ទៅបុគ្គលិកទាំង ${unsentDraftCount} នាក់សម្រាប់ខែ ${monthVal} មែនទេ?`,
      details: [
        `ខែគណនា៖ ${monthVal}`,
        `ចំនួនត្រូវផ្ញើ៖ ${unsentDraftCount} នាក់`,
      ],
      confirmText: 'ផ្ញើទាំងអស់ឥឡូវ',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    const sentCount = onSendAllToEmployees(monthVal);
    if (sentCount > 0) {
      toast({
        type: 'success',
        title: `បានផ្ញើ Pay Slip ចំនួន ${sentCount} នាក់`,
        message: `បុគ្គលិកអាចចូលពិនិត្យ និងយល់ព្រមលើ Pay Slip ខែ ${monthVal} បានហើយ។`,
      });
    } else {
      toast({
        type: 'info',
        title: 'គ្មាន Pay Slip ថ្មីត្រូវផ្ញើទេ',
        message: `Pay Slip ខែ ${monthVal} ទាំងអស់ត្រូវបានផ្ញើរួចរាល់ហើយ។`,
      });
    }
  };

  const handleFinalizeOne = async (p: PayrollItem) => {
    const choice = await confirm({
      tone: 'warning',
      title: 'បញ្ជាក់ការបិទ & ចាក់សោ Pay Slip',
      message: `បន្ទាប់ពីបិទ និងចាក់សោ ទិន្នន័យ Pay Slip របស់ ${p.emp_name} នឹងត្រូវរក្សាទុកជា Finalized ហើយមិនអាចកែប្រែបានទេ។`,
      details: [
        `បុគ្គលិក៖ ${p.emp_name} (${p.emp_id})`,
        `ខែ៖ ${p.month_year}`,
        `ប្រាក់ខែសុទ្ធ (Net)៖ ${formatMoney(p.net_salary)}`,
      ],
      confirmText: 'Finalize & Lock',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    onFinalize(p.id);
    toast({
      type: 'success',
      title: 'បានបិទ និងចាក់សោ Pay Slip រួចរាល់',
      message: `${p.emp_name} (${p.month_year}) ត្រូវបានចាក់សោជា Finalized។`,
    });
  };

  const isCloseModalDirty = useMemo(
    () => isCloseModalOpen && (postExpenseOnClose !== true || closingNote.trim() !== ''),
    [isCloseModalOpen, postExpenseOnClose, closingNote]
  );

  const handleConfirmCloseMonth = useCallback(async () => {
    if (closingNote.trim().length > 300) {
      setCloseNoteError('កំណត់សម្គាល់មិនត្រូវលើស ៣០០ តួអក្សរទេ');
      toast({
        type: 'error',
        title: 'កំណត់សម្គាល់វែងពេក',
        message: 'សូមកែប្រែកំណត់សម្គាល់ឱ្យខ្លីជាង ៣០០ តួអក្សរ។',
      });
      focusFirstInvalidField(closeFormRef.current);
      return;
    }
    setCloseNoteError('');

    const totalNet = monthDrafts.reduce((sum, d) => sum + (Number(d.net_salary) || 0), 0);
    const choice = await confirm({
      tone: 'danger',
      title: `បញ្ជាក់ចុងក្រោយ៖ បិទបញ្ជីប្រាក់ខែ (${monthVal})`,
      message:
        'បន្ទាប់ពីបិទបញ្ជី ទិន្នន័យ Draft ទាំងអស់នឹងត្រូវចាក់សោជា Finalized ជាអចិន្ត្រៃយ៍។ តើអ្នកប្រាកដជាចង់បិទបញ្ជីមែនទេ?',
      details: [
        `ចំនួនបុគ្គលិក៖ ${monthDrafts.length} នាក់`,
        `សរុបប្រាក់ខែសុទ្ធ៖ ${formatMoney(totalNet)}`,
        canWriteAccounting
          ? postExpenseOnClose
            ? 'កត់ត្រាចូលបញ្ជីគណនេយ្យ៖ បាទ/ចាស (ស្វ័យប្រវត្តិ)'
            : 'កត់ត្រាចូលបញ្ជីគណនេយ្យ៖ ទេ'
          : 'របាយការណ៍៖ បិទបញ្ជីប្រចាំខែ',
      ],
      confirmText: 'បញ្ជាក់ការបិទបញ្ជី',
      cancelText: 'ត្រឡប់ក្រោយ',
    });
    if (choice !== 'confirm') return;

    try {
      if (onFinalizeMonth) {
        const res = onFinalizeMonth(monthVal, {
          postToAccounting: postExpenseOnClose && canWriteAccounting,
          note: closingNote,
        });
        setIsCloseModalOpen(false);
        setClosingNote('');
        setCloseNoteError('');
        setPostExpenseOnClose(true);
        setReportScope('finalized');
        setActiveStep('step4');
        toast({
          type: 'success',
          title: `បិទបញ្ជីប្រាក់ខែខែ ${monthVal} រួចរាល់`,
          message: `បានបិទ ${res.finalizedCount} នាក់ (សរុប ${formatMoney(res.totalNet)})${
            res.accountingPosted ? ' និងបានកត់ត្រាចូលគណនេយ្យដោយស្វ័យប្រវត្តិ' : ''
          }។`,
        });
      } else {
        monthDrafts.forEach((d) => onFinalize(d.id));
        setIsCloseModalOpen(false);
        setClosingNote('');
        setCloseNoteError('');
        setPostExpenseOnClose(true);
        setReportScope('finalized');
        setActiveStep('step4');
        toast({
          type: 'success',
          title: `បិទបញ្ជីប្រាក់ខែខែ ${monthVal} រួចរាល់`,
          message: 'ទិន្នន័យត្រូវបានចាក់សោជា Finalized រួចរាល់ហើយ។',
        });
      }
    } catch (err: unknown) {
      setIsCloseModalOpen(false);
      toast({
        type: 'error',
        title: 'មិនអាចបិទបញ្ជីប្រាក់ខែបានទេ',
        message: (err as Error)?.message || 'សូមពិនិត្យទិន្នន័យ ហើយព្យាយាមម្តងទៀត។',
      });
    }
  }, [
    closingNote,
    monthDrafts,
    confirm,
    monthVal,
    canWriteAccounting,
    postExpenseOnClose,
    onFinalizeMonth,
    onFinalize,
    toast,
  ]);

  const handleAttemptClosePeriodModal = useCallback(async () => {
    if (isCloseModalDirty) {
      const choice = await confirm({
        tone: 'warning',
        title: 'បិទផ្ទាំងបិទបញ្ជីប្រាក់ខែ?',
        message: 'អ្នកបានកែប្រែកំណត់សម្គាល់ ឬជម្រើសគណនេយ្យនៅក្នុងផ្ទាំងនេះ។ តើអ្នកចង់បោះបង់ និងបិទមែនទេ?',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'បិទបញ្ជីឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (choice === 'confirm') {
        setIsCloseModalOpen(false);
        setClosingNote('');
        setCloseNoteError('');
        setPostExpenseOnClose(true);
      } else if (choice === 'secondary') {
        void handleConfirmCloseMonth();
      }
      return;
    }

    const choice = await confirm({
      tone: 'primary',
      title: 'បិទផ្ទាំងបញ្ជាក់ការបិទបញ្ជី?',
      message: 'តើអ្នកចង់បិទផ្ទាំងនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (choice === 'confirm') {
      setIsCloseModalOpen(false);
      setCloseNoteError('');
    }
  }, [isCloseModalDirty, confirm, handleConfirmCloseMonth]);

  const handleExportAccountingExcel = async () => {
    if (accountingReportData.rows.length === 0) return;
    try {
      setIsExportingExcel(true);
      const res = await exportAccountingPayrollExcel({
        storeName,
        monthYear: monthVal,
        isPeriodClosed: isMonthClosed || monthArchives.length > 0,
        generatedBy: currentUser?.employee?.name || 'Admin',
        rows: accountingReportData.rows,
        totalBase: accountingReportData.totalBase,
        totalAllowancesOt: accountingReportData.totalAllowancesOt,
        totalLateDeductions: accountingReportData.totalLateDeductions,
        totalGross: accountingReportData.totalGross,
        totalDeductions: accountingReportData.totalDeductions,
        totalNet: accountingReportData.totalNet,
      });
      if (res.cancelled) return;
      toast({
        type: 'success',
        title: 'នាំចេញរបាយការណ៍ Excel រួចរាល់',
        message:
          res.method === 'picker'
            ? `បានរក្សាទុកឯកសារ ${res.filename} ដោយជោគជ័យ។`
            : `ឯកសារ ${res.filename} ត្រូវបានទាញយក។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'បរាជ័យក្នុងការនាំចេញ Excel',
        message: (err as Error)?.message || 'សូមព្យាយាមម្តងទៀត។',
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const openAdjustModal = (item: PayrollItem) => {
    const initialForm: PayrollAdjustPayload = {
      days_worked: Number(item.days_worked) || 0,
      calculated_salary: Number(item.calculated_salary) || 0,
      allowances: Number(item.allowances) || 0,
      ot_pay: Number(item.ot_pay) || 0,
      late_deduction: Number(item.late_deduction) || 0,
      nssf_deduction: Number(item.nssf_deduction) || 0,
      tax_deduction: Number(item.tax_deduction) || 0,
      loan_deduction: Number(item.loan_deduction) || 0,
      other_deductions: Number(item.other_deductions) || 0,
    };
    adjustInitialRef.current = { form: { ...initialForm }, reason: '' };
    setAdjustingItem(item);
    setAdjustReason('');
    setAdjustForm(initialForm);
    setAdjustErrors({});
  };

  const isAdjustDirty = useMemo(() => {
    if (!adjustingItem || !adjustInitialRef.current) return false;
    const init = adjustInitialRef.current;
    if (adjustReason.trim() !== init.reason.trim()) return true;
    return (Object.keys(init.form) as Array<keyof PayrollAdjustPayload>).some(
      (key) => Number(adjustForm[key]) !== Number(init.form[key])
    );
  }, [adjustingItem, adjustForm, adjustReason]);

  const handleRecalculateFromDays = () => {
    if (!adjustingItem) return;
    const base = Number(adjustingItem.base_salary) || 0;
    const monthDays = getDaysInMonth(adjustingItem.month_year);
    const days = Math.max(0, Math.min(Number(adjustForm.days_worked) || 0, monthDays));
    const recalculated = monthDays > 0 ? roundUpSalaryKHR((base / monthDays) * days) : 0;
    setAdjustForm((prev) => ({
      ...prev,
      days_worked: days,
      calculated_salary: recalculated,
    }));
    setAdjustErrors((prev) => ({ ...prev, days_worked: undefined, calculated_salary: undefined }));
  };

  const handleNudgeDaysWorked = (delta: number) => {
    if (!adjustingItem) return;
    const base = Number(adjustingItem.base_salary) || 0;
    const monthDays = getDaysInMonth(adjustingItem.month_year);
    const nextDays = Math.max(
      0,
      Math.min(monthDays, Math.round(((Number(adjustForm.days_worked) || 0) + delta) * 4) / 4)
    );
    const recalculated = monthDays > 0 ? roundUpSalaryKHR((base / monthDays) * nextDays) : 0;
    setAdjustForm((prev) => ({
      ...prev,
      days_worked: nextDays,
      calculated_salary: recalculated,
    }));
    setAdjustErrors((prev) => ({ ...prev, days_worked: undefined, calculated_salary: undefined }));
  };

  const adjustingMissedShiftDates = useMemo(
    () => computeMissedShiftDates(adjustingItem, attendance, employees, settings),
    [adjustingItem, attendance, employees, settings]
  );

  const validateAdjustForm = useCallback((): boolean => {
    if (!adjustingItem) return false;
    const errs = validateAdjustPayload(adjustingItem, adjustForm, adjustReason);
    if (Object.keys(errs).length > 0) {
      setAdjustErrors(errs);
      toast({
        type: 'error',
        title: 'ទិន្នន័យកែតម្រូវមិនត្រឹមត្រូវ',
        message: 'សូមពិនិត្យវាលដែលមានសញ្ញាក្រហមមុនពេលរក្សាទុក។',
      });
      focusFirstInvalidField(adjustFormRef.current);
      return false;
    }
    setAdjustErrors({});
    return true;
  }, [adjustingItem, adjustForm, adjustReason, toast]);

  const { adjustGross, adjustDeductions, adjustNet } = computeAdjustTotals(adjustForm);

  const handleSaveAdjustment = useCallback(
    async (resend: boolean) => {
      if (!adjustingItem) return;
      if (!validateAdjustForm()) return;

      const choice = await confirm({
        tone: resend ? 'primary' : 'warning',
        title: resend ? 'រក្សាទុក និងផ្ញើ Pay Slip ឡើងវិញ?' : 'បញ្ជាក់ការរក្សាទុកការកែតម្រូវ?',
        message: resend
          ? `តួលេខថ្មីរបស់ ${adjustingItem.emp_name} នឹងត្រូវរក្សាទុក ហើយផ្ញើទៅបុគ្គលិកពិនិត្យម្តងទៀត។`
          : `តើអ្នកពិតជាចង់រក្សាទុកការកែតម្រូវ Pay Slip របស់ ${adjustingItem.emp_name} មែនទេ?`,
        details: [
          `បុគ្គលិក៖ ${adjustingItem.emp_name} (${adjustingItem.emp_id})`,
          `ថ្ងៃធ្វើការ៖ ${adjustForm.days_worked} ថ្ងៃ`,
          `ចំណូលដុល (Gross)៖ ${formatMoney(adjustGross)}`,
          `កាត់ទុកសរុប៖ -${formatMoney(adjustDeductions)}`,
          `ប្រាក់ខែសុទ្ធថ្មី (Net)៖ ${formatMoney(adjustNet)}`,
        ],
        confirmText: resend ? 'រក្សាទុក & ផ្ញើឡើងវិញ' : 'រក្សាទុកការកែតម្រូវ',
        cancelText: 'ត្រឡប់ក្រោយ',
      });
      if (choice !== 'confirm') return;

      onAdjustPayrollItem(adjustingItem.id, adjustForm, resend, adjustReason);
      toast({
        type: 'success',
        title: resend ? 'បានកែតម្រូវ និងផ្ញើ Pay Slip ឡើងវិញ' : 'បានរក្សាទុកការកែតម្រូវ',
        message: resend
          ? `Pay Slip (${adjustingItem.month_year}) ត្រូវបានផ្ញើទៅឱ្យ ${adjustingItem.emp_name} ពិនិត្យម្តងទៀត។`
          : `ទិន្នន័យ Pay Slip របស់ ${adjustingItem.emp_name} ត្រូវបានធ្វើបច្ចុប្បន្នភាពរួចរាល់។`,
      });
      setAdjustingItem(null);
      setAdjustReason('');
      setAdjustErrors({});
      adjustInitialRef.current = null;
    },
    [
      adjustingItem,
      validateAdjustForm,
      confirm,
      adjustForm,
      adjustGross,
      adjustDeductions,
      adjustNet,
      onAdjustPayrollItem,
      adjustReason,
      toast,
    ]
  );

  const handleAttemptCloseAdjustModal = useCallback(async () => {
    if (!adjustingItem) return;
    if (isAdjustDirty) {
      const choice = await confirm({
        tone: 'warning',
        title: 'រក្សាទុកការកែតម្រូវ ឬបោះបង់?',
        message: 'អ្នកបានកែប្រែតួលេខ Pay Slip នៅក្នុងផ្ទាំងនេះ។ ប្រសិនបើបិទឥឡូវនេះ ការកែប្រែនឹងមិនត្រូវបានរក្សាទុកទេ។',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (choice === 'confirm') {
        setAdjustingItem(null);
        setAdjustReason('');
        setAdjustErrors({});
        adjustInitialRef.current = null;
      } else if (choice === 'secondary') {
        void handleSaveAdjustment(false);
      }
      return;
    }

    const choice = await confirm({
      tone: 'primary',
      title: 'បិទផ្ទាំងកែតម្រូវ Pay Slip?',
      message: 'តើអ្នកចង់បិទផ្ទាំងកែតម្រូវនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (choice === 'confirm') {
      setAdjustingItem(null);
      setAdjustReason('');
      setAdjustErrors({});
      adjustInitialRef.current = null;
    }
  }, [adjustingItem, isAdjustDirty, confirm, handleSaveAdjustment]);

  // Global Escape handler for PayrollView modals (respects open alertdialog)
  useEffect(() => {
    if (!adjustingItem && !isCloseModalOpen && !selectedPayslip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"]')) return;
      e.preventDefault();
      if (adjustingItem) {
        void handleAttemptCloseAdjustModal();
      } else if (isCloseModalOpen) {
        void handleAttemptClosePeriodModal();
      } else if (selectedPayslip) {
        setSelectedPayslip(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    adjustingItem,
    isCloseModalOpen,
    selectedPayslip,
    handleAttemptCloseAdjustModal,
    handleAttemptClosePeriodModal,
  ]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('payslip-modal-printing', Boolean(selectedPayslip));
    return () => {
      document.body.classList.remove('payslip-modal-printing');
    };
  }, [selectedPayslip]);

  const stepDefinitions: StepDefinition[] = [
    {
      id: 'step1',
      num: '01',
      label: 'គណនាប្រាក់ខែ',
      sub: monthPayroll.length > 0 ? `${monthPayroll.length} នាក់` : 'កំណត់ខែ',
      visible: canGenerate,
      done: monthPayroll.length > 0,
    },
    {
      id: 'step2',
      num: '02',
      label: 'ពិនិត្យ & ផ្ញើ Payslip',
      sub:
        monthPayroll.length > 0
          ? `${approvedCount}/${monthPayroll.length} យល់ព្រម`
          : 'ផ្ទៀងផ្ទាត់',
      visible: true,
      done: monthPayroll.length > 0 && unsentDraftCount === 0 && pendingReviewCount === 0 && rejectedCount === 0,
    },
    {
      id: 'step3',
      num: '03',
      label: 'បិទបញ្ជីប្រចាំខែ',
      sub: isMonthClosed
        ? 'បិទរួចរាល់'
        : monthDrafts.length > 0
          ? `រង់ចាំបិទ ${monthDrafts.length}`
          : 'ចាក់សោខែ',
      visible: true,
      done: isMonthClosed,
    },
    {
      id: 'step4',
      num: '04',
      label: 'របាយការណ៍គណនេយ្យ',
      sub: 'PDF / Excel',
      visible: true,
      done: isMonthClosed && accountingReportData.rows.length > 0,
    },
  ];

  const visibleSteps = stepDefinitions.filter((s) => s.visible);
  const activeLoanCount = loans.filter((l) => l.status === 'Active').length;

  return (
    <div className="space-y-5">
      <PayrollToolbar
        monthVal={monthVal}
        isMonthClosed={isMonthClosed}
        monthDraftsCount={monthDrafts.length}
        historicalMonthCount={historicalMonthCount}
        activeLoanCount={activeLoanCount}
        modificationsCount={payrollModifications.length}
        canManageLoans={canManageLoans}
        canViewModHistory={canViewModHistory}
        showPayrollHistory={showPayrollHistory}
        showLoansPanel={showLoansPanel}
        showModHistory={showModHistory}
        onSelectGenerateTab={() => {
          setShowLoansPanel(false);
          setShowModHistory(false);
          setShowPayrollHistory(false);
        }}
        onSelectHistoryTab={() => {
          setShowPayrollHistory(true);
          setShowLoansPanel(false);
          setShowModHistory(false);
        }}
        onSelectLoansTab={() => {
          setShowLoansPanel(true);
          setShowPayrollHistory(false);
          setShowModHistory(false);
        }}
        onToggleModHistory={() => {
          setHistoryPayrollFilter('');
          setShowLoansPanel(false);
          setShowPayrollHistory(false);
          setShowModHistory(!showModHistory);
        }}
        onMonthChange={handleMonthChange}
      />

      {/* Payroll History Tab OR Loans Management Panel OR Modification History OR 4-Step Pipeline */}
      {showPayrollHistory ? (
        <PayrollHistoryView
          payrollHistory={payrollHistory}
          payroll={payroll}
          employees={employees}
          storeName={storeName}
          generatedBy={currentUser?.employee?.name || 'Admin'}
          canExport={canExport}
          suppressPrintSheet={Boolean(selectedPayslip)}
          onSelectPayslip={(item) => setSelectedPayslip(item)}
        />
      ) : showLoansPanel && canManageLoans ? (
        <EmployeeLoansPanel
          loans={loans}
          repayments={loanRepayments}
          employees={employees}
          canManageLoans={canManageLoans}
          loansSchemaMissing={loansSchemaMissing}
          onCreateLoan={onCreateLoan}
          onUpdateLoan={onUpdateLoan}
          onSetLoanStatus={onSetLoanStatus}
          onRecordManualRepayment={onRecordManualRepayment}
        />
      ) : showModHistory && canViewModHistory ? (
        <PayrollModificationHistoryView
          modifications={payrollModifications}
          selectedPayrollId={historyPayrollFilter}
          onClearPayrollFilter={() => setHistoryPayrollFilter('')}
        />
      ) : (
        <>
          <PayrollStepper
            visibleSteps={visibleSteps}
            activeStep={activeStep}
            onSelectStep={setActiveStep}
          />

          {activeStep === 'step1' && canGenerate && (
            <PayrollStep1Generate
              monthVal={monthVal}
              daysInMonth={daysInMonth}
              fromDate={fromDate}
              toDate={toDate}
              isMonthClosed={isMonthClosed}
              monthPayroll={monthPayroll}
              monthDrafts={monthDrafts}
              monthFinalizedItems={monthFinalizedItems}
              monthArchivesCount={monthArchives.length}
              stagedDrafts={activeStagedDrafts}
              periodTotals={periodTotals}
              periodFormRef={periodFormRef}
              periodErrors={periodErrors}
              onMonthChange={handleMonthChange}
              onQuickMonth={handleQuickMonth}
              onFromDateChange={(val) => {
                setFromDate(val);
                setPeriodErrors((prev) => ({
                  ...prev,
                  fromDate: undefined,
                  toDate: undefined,
                }));
              }}
              onToDateChange={(val) => {
                setToDate(val);
                setPeriodErrors((prev) => ({ ...prev, toDate: undefined }));
              }}
              onGeneratePeriod={(e) => void handleGeneratePeriod(e)}
              onUpdateStagedField={handleUpdateStagedField}
              onSaveStagedDrafts={() => void handleSaveStagedDrafts()}
              onDiscardStagedDrafts={() => void handleDiscardStagedDrafts()}
              onSetActiveStep={setActiveStep}
              onOpenPayrollHistory={() => setShowPayrollHistory(true)}
              onSelectPayslip={(p) => setSelectedPayslip(p)}
            />
          )}

          {activeStep === 'step2' && (
            <PayrollStep2Review
              monthVal={monthVal}
              monthPayrollCount={monthPayroll.length}
              step2Rows={step2Rows}
              approvedCount={approvedCount}
              pendingReviewCount={pendingReviewCount}
              unsentDraftCount={unsentDraftCount}
              rejectedCount={rejectedCount}
              canSend={canSend}
              canAdjust={canAdjust}
              canViewModHistory={canViewModHistory}
              hasTelegramAlertHandler={Boolean(onSendTelegramAlert)}
              reviewFilter={reviewFilter}
              searchQuery={searchQuery}
              onSetReviewFilter={setReviewFilter}
              onSetSearchQuery={setSearchQuery}
              onOpenTelegramAlert={() => setIsTelegramAlertOpen(true)}
              onSendAll={() => void handleSendAll()}
              onSelectPayslip={(p) => setSelectedPayslip(p)}
              onOpenModHistoryFor={openModHistoryFor}
              getModCount={getModCount}
              onOpenAdjustModal={openAdjustModal}
              onSendOne={(p) => void handleSendOne(p)}
              onSetActiveStep={setActiveStep}
            />
          )}

          {activeStep === 'step3' && (
            <PayrollStep3Close
              monthVal={monthVal}
              isMonthClosed={isMonthClosed}
              canGenerate={canGenerate}
              canFinalize={canFinalize}
              canViewModHistory={canViewModHistory}
              monthPayroll={monthPayroll}
              monthDrafts={monthDrafts}
              monthFinalizedCount={monthFinalizedItems.length}
              approvedCount={approvedCount}
              pendingReviewCount={pendingReviewCount}
              unsentDraftCount={unsentDraftCount}
              rejectedCount={rejectedCount}
              periodTotals={periodTotals}
              displayedArchives={displayedArchives}
              totalArchiveCount={payrollHistory.length}
              showAllArchiveMonths={showAllArchiveMonths}
              onToggleShowAllArchiveMonths={() => setShowAllArchiveMonths(!showAllArchiveMonths)}
              onOpenStep4Finalized={() => {
                setReportScope('finalized');
                setActiveStep('step4');
              }}
              onOpenCloseModal={() => setIsCloseModalOpen(true)}
              onSetActiveStep={setActiveStep}
              onFinalizeOne={(p) => void handleFinalizeOne(p)}
              onSelectPayslip={(h) => setSelectedPayslip(h)}
              onOpenModHistoryFor={openModHistoryFor}
            />
          )}

          {activeStep === 'step4' && (
            <PayrollStep4AccountingReport
              storeName={storeName}
              monthVal={monthVal}
              isMonthClosed={isMonthClosed}
              monthArchivesCount={monthArchives.length}
              monthDraftsCount={monthDrafts.length}
              canFinalize={canFinalize}
              canExport={canExport}
              reportScope={reportScope}
              isExportingExcel={isExportingExcel}
              hasSelectedPayslip={Boolean(selectedPayslip)}
              preparedBy={currentUser?.employee?.name || currentUser?.employee?.emp_id || 'Admin'}
              accountingReportData={accountingReportData}
              onSetReportScope={setReportScope}
              onExportExcel={() => void handleExportAccountingExcel()}
              onGoToStep3={() => setActiveStep('step3')}
            />
          )}
        </>
      )}

      {isCloseModalOpen && (
        <CloseMonthModal
          monthVal={monthVal}
          monthDrafts={monthDrafts}
          canWriteAccounting={canWriteAccounting}
          postExpenseOnClose={postExpenseOnClose}
          closingNote={closingNote}
          closeNoteError={closeNoteError}
          closeFormRef={closeFormRef}
          onSetPostExpenseOnClose={setPostExpenseOnClose}
          onChangeClosingNote={(val) => {
            setClosingNote(val);
            if (closeNoteError) setCloseNoteError('');
          }}
          onAttemptClose={() => void handleAttemptClosePeriodModal()}
          onConfirmClose={() => void handleConfirmCloseMonth()}
        />
      )}

      {selectedPayslip && (
        <PayslipPreviewModal
          payslip={selectedPayslip}
          storeName={storeName}
          onClose={() => setSelectedPayslip(null)}
        />
      )}

      {adjustingItem && canAdjust && (
        <PayrollAdjustModal
          adjustingItem={adjustingItem}
          adjustForm={adjustForm}
          adjustReason={adjustReason}
          adjustErrors={adjustErrors}
          adjustGross={adjustGross}
          adjustDeductions={adjustDeductions}
          adjustNet={adjustNet}
          adjustingMissedShiftDates={adjustingMissedShiftDates}
          loans={loans}
          adjustFormRef={adjustFormRef}
          onUpdateField={(key, val) => {
            setAdjustForm((prev) => ({ ...prev, [key]: val }));
            setAdjustErrors((prev) => ({ ...prev, [key]: undefined }));
          }}
          onChangeReason={(val) => {
            setAdjustReason(val);
            if (adjustErrors.reason) setAdjustErrors((prev) => ({ ...prev, reason: undefined }));
          }}
          onRecalculateFromDays={handleRecalculateFromDays}
          onNudgeDaysWorked={handleNudgeDaysWorked}
          onAttemptClose={() => void handleAttemptCloseAdjustModal()}
          onSaveAdjustment={(resend) => void handleSaveAdjustment(resend)}
        />
      )}

      {onSendTelegramAlert && (
        <TelegramPayslipAlertModal
          isOpen={isTelegramAlertOpen}
          onClose={() => setIsTelegramAlertOpen(false)}
          storeName={storeName}
          monthYear={monthVal}
          totalEmployees={monthPayroll.length}
          sentCount={monthPayroll.filter((p) => p.sent_to_employee).length}
          pendingCount={pendingReviewCount}
          senderName={currentUser?.employee?.name || currentUser?.employee?.emp_id || 'Admin'}
          telegramToken={settings?.Telegram_Bot_Token || ''}
          telegramChatId={settings?.Telegram_Chat_ID || ''}
          onSendAlert={async (message) => {
            const res = await onSendTelegramAlert(message);
            toast({
              type: res.success ? 'success' : 'error',
              title: res.success
                ? 'បានផ្ញើសារ Alert ទៅ Telegram រួចរាល់'
                : 'បរាជ័យក្នុងការផ្ញើទៅ Telegram',
              message: res.message,
            });
            return res;
          }}
        />
      )}
    </div>
  );
};
