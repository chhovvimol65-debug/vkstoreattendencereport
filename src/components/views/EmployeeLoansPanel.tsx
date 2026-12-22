import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Employee,
  EmployeeLoan,
  LoanRepayment,
} from '../../types';
import { formatMoney, getTodayDateString } from '../../utils/helpers';
import {
  calculateMonthlyInstallmentKHR,
  calculateRepaymentMonths,
} from '../../services/employeeLoans';
import {
  useFeedback,
  focusFirstInvalidField,
} from '../ui/FeedbackSystem';
import {
  AddLoanFieldErrors,
  AddLoanFieldKey,
  computeEmployeeLoanStats,
  computeLoanStats,
  EditLoanFieldErrors,
  EditLoanFieldKey,
  filterLoans,
  RepayLoanFieldErrors,
  StatusFilter,
  validateAddLoanInput,
  validateEditLoanInput,
  validateRepayLoanInput,
} from './loans/loans.logic';
import { LoansListSection } from './loans/LoansListSection';
import { AddLoanModal } from './loans/AddLoanModal';
import { EditLoanModal } from './loans/EditLoanModal';
import { LoanHistoryModal, RepayLoanModal } from './loans/RepayLoanModals';

interface EmployeeLoansPanelProps {
  loans: EmployeeLoan[];
  repayments: LoanRepayment[];
  employees: Employee[];
  canManageLoans: boolean;
  loansSchemaMissing?: boolean;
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

export const EmployeeLoansPanel: React.FC<EmployeeLoansPanelProps> = ({
  loans,
  repayments,
  employees,
  canManageLoans,
  loansSchemaMissing = false,
  onCreateLoan,
  onUpdateLoan,
  onSetLoanStatus,
  onRecordManualRepayment,
}) => {
  const { confirm, toast } = useFeedback();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  // Add Loan Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addEmpId, setAddEmpId] = useState('');
  const [addPrincipalStr, setAddPrincipalStr] = useState('');
  const [addMonthsStr, setAddMonthsStr] = useState('4');
  const [addMonthlyStr, setAddMonthlyStr] = useState('');
  const [addLoanDate, setAddLoanDate] = useState(getTodayDateString());
  const [addStartMonth, setAddStartMonth] = useState(getTodayDateString().slice(0, 7));
  const [addNote, setAddNote] = useState('');
  const [addError, setAddError] = useState('');
  const [addFieldErrors, setAddFieldErrors] = useState<AddLoanFieldErrors>({});
  const addInitDateRef = useRef<string>(getTodayDateString());
  const addInitEmpIdRef = useRef<string>('');
  const addFormRef = useRef<HTMLFormElement | null>(null);

  // Edit Loan Modal State
  const [editingLoan, setEditingLoan] = useState<EmployeeLoan | null>(null);
  const [editMonthlyStr, setEditMonthlyStr] = useState('');
  const [editMonthsStr, setEditMonthsStr] = useState('');
  const [editStartMonth, setEditStartMonth] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<EditLoanFieldErrors>({});
  const editFormRef = useRef<HTMLFormElement | null>(null);

  // Manual Repayment Modal State
  const [repayingLoan, setRepayingLoan] = useState<EmployeeLoan | null>(null);
  const [repayAmountStr, setRepayAmountStr] = useState('');
  const [repayNote, setRepayNote] = useState('');
  const [repayFieldErrors, setRepayFieldErrors] = useState<RepayLoanFieldErrors>({});
  const repayInitAmountRef = useRef<string>('');
  const repayFormRef = useRef<HTMLFormElement | null>(null);

  // History Drawer / Modal State
  const [historyLoan, setHistoryLoan] = useState<EmployeeLoan | null>(null);

  const activeEmployees = useMemo(
    () =>
      [...employees]
        .filter((e) => e.status === 'Active')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [employees]
  );

  const stats = useMemo(() => computeLoanStats(loans), [loans]);

  const filteredLoans = useMemo(
    () => filterLoans(loans, statusFilter, searchQuery),
    [loans, statusFilter, searchQuery]
  );

  const historyLoanRepayments = useMemo(() => {
    if (!historyLoan) return [];
    return repayments
      .filter((r) => r.loan_id === historyLoan.loan_id)
      .sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));
  }, [repayments, historyLoan]);

  const isAddDirty = useMemo(() => {
    if (!isAddOpen) return false;
    return (
      addEmpId !== addInitEmpIdRef.current ||
      addPrincipalStr.trim() !== '' ||
      addMonthsStr !== '4' ||
      addMonthlyStr.trim() !== '' ||
      addLoanDate !== addInitDateRef.current ||
      addStartMonth !== addInitDateRef.current.slice(0, 7) ||
      addNote.trim() !== ''
    );
  }, [isAddOpen, addEmpId, addPrincipalStr, addMonthsStr, addMonthlyStr, addLoanDate, addStartMonth, addNote]);

  const isEditDirty = useMemo(() => {
    if (!editingLoan) return false;
    return (
      editMonthlyStr !== String(editingLoan.monthly_deduction) ||
      editMonthsStr !== String(editingLoan.repayment_months) ||
      editStartMonth !== editingLoan.start_month ||
      editNote !== (editingLoan.note || '')
    );
  }, [editingLoan, editMonthlyStr, editMonthsStr, editStartMonth, editNote]);

  const isRepayDirty = useMemo(() => {
    if (!repayingLoan) return false;
    return repayAmountStr !== repayInitAmountRef.current || repayNote.trim() !== '';
  }, [repayingLoan, repayAmountStr, repayNote]);

  // Lock body scroll & route Escape key through unified close confirmation
  useEffect(() => {
    if (!isAddOpen && !editingLoan && !repayingLoan && !historyLoan) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (document.querySelector('[role="alertdialog"]')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (isAddOpen) {
          void handleAttemptCloseAdd();
        } else if (editingLoan) {
          void handleAttemptCloseEdit();
        } else if (repayingLoan) {
          void handleAttemptCloseRepay();
        } else if (historyLoan) {
          setHistoryLoan(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  });

  const selectedAddEmployee = useMemo(
    () => activeEmployees.find((e) => e.emp_id === addEmpId) || null,
    [activeEmployees, addEmpId]
  );

  const selectedAddEmpLoanStats = useMemo(
    () => computeEmployeeLoanStats(loans, addEmpId),
    [loans, addEmpId]
  );

  const openAddModal = () => {
    const today = getTodayDateString();
    const defaultEmpId = activeEmployees[0]?.emp_id || '';
    addInitDateRef.current = today;
    addInitEmpIdRef.current = defaultEmpId;
    setAddEmpId(defaultEmpId);
    setAddPrincipalStr('');
    setAddMonthsStr('4');
    setAddMonthlyStr('');
    setAddLoanDate(today);
    setAddStartMonth(today.slice(0, 7));
    setAddNote('');
    setAddError('');
    setAddFieldErrors({});
    setIsAddOpen(true);
  };

  const closeAddModalExplicitly = () => {
    setIsAddOpen(false);
    setAddError('');
    setAddFieldErrors({});
  };

  const clearAddFieldError = (key: AddLoanFieldKey) => {
    setAddError('');
    setAddFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handlePrincipalOrMonthsChange = (nextPrincipal: string, nextMonths: string) => {
    setAddPrincipalStr(nextPrincipal);
    setAddMonthsStr(nextMonths);
    clearAddFieldError('principal');
    clearAddFieldError('months');
    clearAddFieldError('monthly');

    const rawP = Number(nextPrincipal);
    const rawM = Number(nextMonths);
    const p = Number.isFinite(rawP) ? Math.round(rawP) : 0;
    const m = Number.isFinite(rawM) ? Math.floor(rawM) : 0;

    if (nextPrincipal.trim() !== '' && p > 0 && nextMonths.trim() !== '' && m >= 1 && m <= 120) {
      setAddMonthlyStr(String(calculateMonthlyInstallmentKHR(p, m)));
    } else if (nextPrincipal.trim() === '' || p <= 0) {
      setAddMonthlyStr('');
    }
  };

  const handleMonthlyChange = (nextMonthly: string) => {
    setAddMonthlyStr(nextMonthly);
    clearAddFieldError('monthly');
    clearAddFieldError('months');

    const rawP = Number(addPrincipalStr);
    const rawMAmt = Number(nextMonthly);
    const p = Number.isFinite(rawP) ? Math.round(rawP) : 0;
    const mAmt = Number.isFinite(rawMAmt) ? Math.round(rawMAmt) : 0;
    if (p > 0 && mAmt > 0 && mAmt <= p) {
      setAddMonthsStr(String(calculateRepaymentMonths(p, mAmt)));
    }
  };

  const validateAddForm = (): {
    valid: boolean;
    principal: number;
    months: number;
    monthly: number;
  } => {
    setAddError('');
    const { fieldErrors, principal, months, monthly } = validateAddLoanInput({
      activeEmployeesCount: activeEmployees.length,
      addEmpId,
      selectedAddEmployee,
      addPrincipalStr,
      addLoanDate,
      addMonthsStr,
      addMonthlyStr,
      addStartMonth,
      addNote,
    });

    const errorMessages = Object.values(fieldErrors).filter(Boolean) as string[];
    if (errorMessages.length > 0) {
      setAddFieldErrors(fieldErrors);
      setAddError(errorMessages[0]);
      toast({
        type: 'error',
        title: `ទិន្នន័យកម្ចីមិនទាន់ត្រឹមត្រូវ (${errorMessages.length} ចំណុច)`,
        message: errorMessages[0],
      });
      setTimeout(() => focusFirstInvalidField(addFormRef.current), 40);
      return { valid: false, principal, months, monthly };
    }

    return { valid: true, principal, months, monthly };
  };

  const executeCreateLoan = (principal: number, months: number, monthly: number) => {
    try {
      onCreateLoan({
        emp_id: addEmpId,
        principal_amount: principal,
        loan_date: addLoanDate,
        start_month: addStartMonth,
        monthly_deduction: monthly,
        repayment_months: months,
        note: addNote.trim(),
      });
      closeAddModalExplicitly();
      toast({
        type: 'success',
        title: 'កត់ត្រាការខ្ចីប្រាក់ជោគជ័យ',
        message: `${selectedAddEmployee?.name || addEmpId} · ${formatMoney(principal)} (កាត់ ${formatMoney(Math.min(principal, monthly))}/ខែ ចាប់ពី ${addStartMonth})`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការរក្សាទុក។';
      setAddError(msg);
      toast({ type: 'error', title: 'មិនអាចរក្សាទុកកម្ចីបានទេ', message: msg });
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { valid, principal, months, monthly } = validateAddForm();
    if (!valid) return;

    const decision = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការកត់ត្រាកម្ចីបុគ្គលិក',
      message: 'តើអ្នកពិតជាចង់រក្សាទុកកិច្ចសន្យាកម្ចីនេះមែនទេ?',
      details: [
        `បុគ្គលិក៖ ${selectedAddEmployee?.name || addEmpId} (${addEmpId})`,
        `ចំនួនប្រាក់ខ្ចី៖ ${formatMoney(principal)}`,
        `កាត់ប្រចាំខែ៖ ${formatMoney(Math.min(principal, monthly))} · រយៈពេល ${months} ខែ`,
        `ចាប់ផ្តើមកាត់៖ ខែ ${addStartMonth}`,
      ],
      confirmText: 'បញ្ជាក់ & រក្សាទុក',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision === 'confirm') {
      executeCreateLoan(principal, months, monthly);
    }
  };

  const handleAttemptCloseAdd = async () => {
    if (isAddDirty) {
      const res = await confirm({
        tone: 'warning',
        title: 'តើអ្នកចង់រក្សាទុកទិន្នន័យកម្ចីមុននឹងបិទទេ?',
        message: 'អ្នកបានបញ្ចូលព័ត៌មានកម្ចីថ្មីនៅក្នុងទម្រង់នេះ។ ប្រសិនបើបោះបង់ ទិន្នន័យនឹងមិនត្រូវបានរក្សាទុកទេ។',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (res === 'secondary') {
        const { valid, principal, months, monthly } = validateAddForm();
        if (valid) executeCreateLoan(principal, months, monthly);
      } else if (res === 'confirm') {
        closeAddModalExplicitly();
        toast({ type: 'info', title: 'បានបោះបង់ការកត់ត្រាការខ្ចីប្រាក់' });
      }
      return;
    }

    const res = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការបិទផ្ទាំងកត់ត្រាកម្ចី',
      message: 'តើអ្នកពិតជាចង់បិទផ្ទាំងនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (res === 'confirm') {
      closeAddModalExplicitly();
      toast({ type: 'info', title: 'បានបិទផ្ទាំងកត់ត្រាកម្ចី' });
    }
  };

  const openEditModal = (loan: EmployeeLoan) => {
    setEditingLoan(loan);
    setEditMonthlyStr(String(loan.monthly_deduction));
    setEditMonthsStr(String(loan.repayment_months));
    setEditStartMonth(loan.start_month);
    setEditNote(loan.note || '');
    setEditFieldErrors({});
  };

  const clearEditFieldError = (key: EditLoanFieldKey) => {
    setEditFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateEditForm = (): { valid: boolean; monthly: number; months: number } => {
    if (!editingLoan) return { valid: false, monthly: 0, months: 1 };
    const { errors, monthly, months } = validateEditLoanInput({
      remainingBalance: editingLoan.remaining_balance,
      editMonthlyStr,
      editMonthsStr,
      editStartMonth,
      editNote,
    });

    const msgs = Object.values(errors).filter(Boolean) as string[];
    if (msgs.length > 0) {
      setEditFieldErrors(errors);
      toast({
        type: 'error',
        title: `ទិន្នន័យកែប្រែមិនត្រឹមត្រូវ (${msgs.length} ចំណុច)`,
        message: msgs[0],
      });
      setTimeout(() => focusFirstInvalidField(editFormRef.current), 40);
      return { valid: false, monthly, months };
    }

    return { valid: true, monthly, months };
  };

  const executeEditLoan = (monthly: number, months: number) => {
    if (!editingLoan) return;
    try {
      onUpdateLoan(editingLoan.loan_id, {
        monthly_deduction: monthly,
        repayment_months: months,
        start_month: editStartMonth,
        note: editNote.trim(),
      });
      const code = editingLoan.loan_id;
      setEditingLoan(null);
      setEditFieldErrors({});
      toast({
        type: 'success',
        title: `បានធ្វើបច្ចុប្បន្នភាពលក្ខខណ្ឌកម្ចី ${code}`,
        message: `កាត់ថ្មី ${formatMoney(monthly)}/ខែ · រយៈពេល ${months} ខែ`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចកែប្រែលក្ខខណ្ឌបានទេ',
        message: err instanceof Error ? err.message : 'កំហុសប្រព័ន្ធ',
      });
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLoan) return;
    const { valid, monthly, months } = validateEditForm();
    if (!valid) return;

    const decision = await confirm({
      tone: 'primary',
      title: `បញ្ជាក់ការកែប្រែកម្ចី ${editingLoan.loan_id}`,
      message: `តើអ្នកចង់រក្សាទុកលក្ខខណ្ឌថ្មីសម្រាប់ ${editingLoan.emp_name} មែនទេ?`,
      details: [
        `ប្រាក់កាត់ប្រចាំខែថ្មី៖ ${formatMoney(monthly)} / ខែ`,
        `រយៈពេលប៉ាន់ស្មាន៖ ${months} ខែ`,
        `ខែចាប់ផ្តើមកាត់៖ ${editStartMonth}`,
      ],
      confirmText: 'បញ្ជាក់ & រក្សាទុក',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision === 'confirm') {
      executeEditLoan(monthly, months);
    }
  };

  const handleAttemptCloseEdit = async () => {
    if (isEditDirty) {
      const res = await confirm({
        tone: 'warning',
        title: 'តើអ្នកចង់រក្សាទុកការកែប្រែកម្ចីមុនបិទទេ?',
        message: 'មានការកែប្រែដែលមិនទាន់បានរក្សាទុក។',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (res === 'secondary') {
        const { valid, monthly, months } = validateEditForm();
        if (valid) executeEditLoan(monthly, months);
      } else if (res === 'confirm') {
        setEditingLoan(null);
        setEditFieldErrors({});
        toast({ type: 'info', title: 'បានបោះបង់ការកែប្រែលក្ខខណ្ឌកម្ចី' });
      }
      return;
    }

    const res = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការបិទផ្ទាំងកែប្រែ',
      message: 'តើអ្នកចង់បិទផ្ទាំងនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (res === 'confirm') {
      setEditingLoan(null);
      setEditFieldErrors({});
      toast({ type: 'info', title: 'បានបិទផ្ទាំងកែប្រែកម្ចី' });
    }
  };

  const openRepayModal = (loan: EmployeeLoan) => {
    const initialAmt = String(
      Math.min(loan.monthly_deduction || loan.remaining_balance, loan.remaining_balance)
    );
    repayInitAmountRef.current = initialAmt;
    setRepayingLoan(loan);
    setRepayAmountStr(initialAmt);
    setRepayNote('');
    setRepayFieldErrors({});
  };

  const validateRepayForm = (): { valid: boolean; amount: number } => {
    if (!repayingLoan) return { valid: false, amount: 0 };
    const { errors, amount } = validateRepayLoanInput({
      remainingBalance: repayingLoan.remaining_balance,
      repayAmountStr,
      repayNote,
    });

    const msgs = Object.values(errors).filter(Boolean) as string[];
    if (msgs.length > 0) {
      setRepayFieldErrors(errors);
      toast({
        type: 'error',
        title: `ទិន្នន័យសងប្រាក់មិនត្រឹមត្រូវ (${msgs.length} ចំណុច)`,
        message: msgs[0],
      });
      setTimeout(() => focusFirstInvalidField(repayFormRef.current), 40);
      return { valid: false, amount };
    }

    return { valid: true, amount };
  };

  const executeRepayLoan = (amount: number) => {
    if (!repayingLoan) return;
    try {
      onRecordManualRepayment({
        loan_id: repayingLoan.loan_id,
        amount,
        note: repayNote.trim(),
      });
      const empName = repayingLoan.emp_name;
      setRepayingLoan(null);
      setRepayFieldErrors({});
      toast({
        type: 'success',
        title: 'កត់ត្រាការសងប្រាក់ជោគជ័យ',
        message: `បានទទួលប្រាក់សង ${formatMoney(amount)} ពី ${empName}។`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មានបញ្ហាក្នុងការកត់ត្រាការសងប្រាក់',
        message: err instanceof Error ? err.message : 'កំហុសប្រព័ន្ធ',
      });
    }
  };

  const handleManualRepaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayingLoan) return;
    const { valid, amount } = validateRepayForm();
    if (!valid) return;

    const decision = await confirm({
      tone: 'success',
      title: 'បញ្ជាក់ការកត់ត្រាការសងប្រាក់ផ្ទាល់',
      message: `តើអ្នកពិតជាបានទទួលប្រាក់សងពី ${repayingLoan.emp_name} មែនទេ?`,
      details: [
        `កូដកម្ចី៖ ${repayingLoan.loan_id}`,
        `ទឹកប្រាក់សងលើកនេះ៖ ${formatMoney(amount)}`,
        `សមតុល្យនៅសល់បន្ទាប់ពីសង៖ ${formatMoney(Math.max(0, repayingLoan.remaining_balance - amount))}`,
      ],
      confirmText: 'បញ្ជាក់ការសងប្រាក់',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision === 'confirm') {
      executeRepayLoan(amount);
    }
  };

  const handleAttemptCloseRepay = async () => {
    if (isRepayDirty) {
      const res = await confirm({
        tone: 'warning',
        title: 'តើអ្នកចង់រក្សាទុកការសងប្រាក់មុនបិទទេ?',
        message: 'អ្នកបានកែប្រែទឹកប្រាក់ ឬកំណត់ចំណាំសងប្រាក់នៅក្នុងទម្រង់នេះ។',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (res === 'secondary') {
        const { valid, amount } = validateRepayForm();
        if (valid) executeRepayLoan(amount);
      } else if (res === 'confirm') {
        setRepayingLoan(null);
        setRepayFieldErrors({});
        toast({ type: 'info', title: 'បានបោះបង់ការកត់ត្រាសងប្រាក់' });
      }
      return;
    }

    const res = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការបិទផ្ទាំងសងប្រាក់',
      message: 'តើអ្នកចង់បិទផ្ទាំងនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (res === 'confirm') {
      setRepayingLoan(null);
      setRepayFieldErrors({});
      toast({ type: 'info', title: 'បានបិទផ្ទាំងសងប្រាក់' });
    }
  };

  const handleToggleStatus = async (loan: EmployeeLoan) => {
    const nextStatus = loan.status === 'Paused' ? 'Active' : 'Paused';
    const decision = await confirm({
      tone: nextStatus === 'Paused' ? 'warning' : 'success',
      title:
        nextStatus === 'Paused'
          ? `ផ្អាកការកាត់ប្រាក់កម្ចី ${loan.loan_id}?`
          : `បើកការកាត់ប្រាក់កម្ចី ${loan.loan_id} ឡើងវិញ?`,
      message:
        nextStatus === 'Paused'
          ? `ការកាត់ប្រាក់ប្រចាំខែពីប្រាក់បៀវត្សរ៍របស់ ${loan.emp_name} នឹងត្រូវផ្អាកបណ្តោះអាសន្ន។`
          : `ប្រព័ន្ធនឹងបន្តកាត់ប្រាក់ ${formatMoney(loan.monthly_deduction)}/ខែ ពីប្រាក់បៀវត្សរ៍របស់ ${loan.emp_name} វិញ។`,
      confirmText: nextStatus === 'Paused' ? 'បញ្ជាក់ផ្អាក' : 'បញ្ជាក់បើកបន្ត',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    try {
      onSetLoanStatus(loan.loan_id, nextStatus);
      toast({
        type: 'success',
        title:
          nextStatus === 'Paused'
            ? `បានផ្អាកកម្ចី ${loan.loan_id} រួចរាល់`
            : `បានបើកដំណើរការកម្ចី ${loan.loan_id} ឡើងវិញ`,
        message: loan.emp_name,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចប្តូរស្ថានភាពបានទេ',
        message: err instanceof Error ? err.message : 'កំហុសប្រព័ន្ធ',
      });
    }
  };

  const scrollFocusedInput = (el: HTMLElement) => {
    window.setTimeout(() => {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 140);
  };

  return (
    <div className="space-y-5">
      <LoansListSection
        loans={loans}
        filteredLoans={filteredLoans}
        stats={stats}
        loansSchemaMissing={loansSchemaMissing}
        canManageLoans={canManageLoans}
        statusFilter={statusFilter}
        searchQuery={searchQuery}
        onStatusFilterChange={setStatusFilter}
        onSearchQueryChange={setSearchQuery}
        onOpenAdd={openAddModal}
        onOpenHistory={setHistoryLoan}
        onOpenRepay={openRepayModal}
        onOpenEdit={openEditModal}
        onToggleStatus={(loan) => void handleToggleStatus(loan)}
      />

      <AddLoanModal
        isOpen={isAddOpen}
        addFormRef={addFormRef}
        activeEmployees={activeEmployees}
        addEmpId={addEmpId}
        selectedAddEmployee={selectedAddEmployee}
        selectedAddEmpLoanStats={selectedAddEmpLoanStats}
        addPrincipalStr={addPrincipalStr}
        addLoanDate={addLoanDate}
        addMonthsStr={addMonthsStr}
        addMonthlyStr={addMonthlyStr}
        addStartMonth={addStartMonth}
        addNote={addNote}
        addError={addError}
        addFieldErrors={addFieldErrors}
        onEmpIdChange={setAddEmpId}
        onPrincipalOrMonthsChange={handlePrincipalOrMonthsChange}
        onLoanDateChange={setAddLoanDate}
        onMonthlyChange={handleMonthlyChange}
        onStartMonthChange={setAddStartMonth}
        onNoteChange={setAddNote}
        onClearFieldError={clearAddFieldError}
        onScrollFocusedInput={scrollFocusedInput}
        onSubmit={(e) => void handleCreateSubmit(e)}
        onAttemptClose={() => void handleAttemptCloseAdd()}
      />

      <EditLoanModal
        editingLoan={editingLoan}
        editFormRef={editFormRef}
        editMonthlyStr={editMonthlyStr}
        editMonthsStr={editMonthsStr}
        editStartMonth={editStartMonth}
        editNote={editNote}
        editFieldErrors={editFieldErrors}
        onMonthlyChange={setEditMonthlyStr}
        onMonthsChange={setEditMonthsStr}
        onStartMonthChange={setEditStartMonth}
        onNoteChange={setEditNote}
        onClearFieldError={clearEditFieldError}
        onSubmit={(e) => void handleEditSubmit(e)}
        onAttemptClose={() => void handleAttemptCloseEdit()}
      />

      <RepayLoanModal
        repayingLoan={repayingLoan}
        repayFormRef={repayFormRef}
        repayAmountStr={repayAmountStr}
        repayNote={repayNote}
        repayFieldErrors={repayFieldErrors}
        onAmountChange={(nextAmount) => {
          setRepayAmountStr(nextAmount);
          setRepayFieldErrors((prev) => ({ ...prev, amount: undefined }));
        }}
        onNoteChange={(nextNote) => {
          setRepayNote(nextNote);
          setRepayFieldErrors((prev) => ({ ...prev, note: undefined }));
        }}
        onSubmit={(e) => void handleManualRepaySubmit(e)}
        onAttemptClose={() => void handleAttemptCloseRepay()}
      />

      <LoanHistoryModal
        historyLoan={historyLoan}
        historyLoanRepayments={historyLoanRepayments}
        onClose={() => setHistoryLoan(null)}
      />
    </div>
  );
};
