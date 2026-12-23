import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Plus,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AccountingDivisionId,
  AccountingEntry,
  AccountingEntryUpdate,
  CurrentUser,
  SystemSettings,
} from '../../types';
import { canUserDo, exportToExcel, formatMoney } from '../../utils/helpers';
import { store } from '../../services/store';
import { generateBrowserAccountingPdfBlob } from '../../services/accountingPdf';
import { evaluateIncomeVerification } from '../../services/accountingReport';
import type { PdfOrientation } from '../../utils/pdfConfig';
import { PdfPreviewSaveModal } from '../ui/PdfPreviewSaveModal';
import { focusFirstInvalidField, useFeedback } from '../ui/FeedbackSystem';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_DIV_NAMES,
  DIVISION_ORDER,
  EntryWizardDraft,
  SHEET_CATEGORIES_STORAGE_KEY,
  SheetCategoryCache,
  WIZARD_STEPS,
  WizardFieldErrors,
  buildAccountingExcelRows,
  computeDivisionStats,
  convertToKhrAmount,
  loadCachedSheetCategories,
  resolveEntryDivision,
} from './accounting/accounting.logic';
import { AccountingSummaryCards } from './accounting/AccountingSummaryCards';
import { AccountingLedgerTable } from './accounting/AccountingLedgerTable';
import { AccountingEntryWizardModal } from './accounting/AccountingEntryWizardModal';
import { AccountingRenameDivisionsModal } from './accounting/AccountingRenameDivisionsModal';

interface AccountingViewProps {
  entries: AccountingEntry[];
  currentUser: CurrentUser | null;
  settings: SystemSettings;
  onAddEntry: (entry: Omit<AccountingEntry, 'id' | 'entry_id' | 'status'>) => void;
  onUpdateEntry?: (id: string, updates: AccountingEntryUpdate) => void;
  onVoidEntry: (id: string) => void;
  onUpdateEntryDivision?: (id: string, division: AccountingDivisionId) => void;
  onSaveDivisionNames: (updates: Partial<SystemSettings>) => void;
  onSendAccountingTelegram?: (opts?: {
    dateStr?: string;
    monthFilter?: string;
    fromDate?: string;
    toDate?: string;
    allTime?: boolean;
    divisionFilter?: 'all' | AccountingDivisionId;
    typeFilter?: 'all' | 'income' | 'expense';
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  entries,
  currentUser,
  settings,
  onAddEntry,
  onUpdateEntry,
  onVoidEntry,
  onSaveDivisionNames,
  onSendAccountingTelegram,
}) => {
  const [divisionFilter, setDivisionFilter] = useState<'all' | AccountingDivisionId>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [monthFilter, setMonthFilter] = useState<string>('');
  const [fromDateFilter, setFromDateFilter] = useState<string>('');
  const [toDateFilter, setToDateFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Multi-Step Wizard Modal State (0: Amount/Type, 1: Category/Division, 2: Confirm Details)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AccountingEntry | null>(null);
  const [modalMode, setModalMode] = useState<'income' | 'expense'>('income');
  const [wizardStep, setWizardStep] = useState<number>(0);
  const [initialDraftMeta, setInitialDraftMeta] = useState<{
    date: string;
    type: 'income' | 'expense';
    division: AccountingDivisionId;
    category: string;
    amountStr: string;
    actualCashStr: string;
    qrAmountStr: string;
    currency: 'KHR' | 'USD';
    description: string;
  }>(() => ({
    date: new Date().toISOString().slice(0, 10),
    type: 'income',
    division: 'div1',
    category: DEFAULT_CATEGORIES.income[0],
    amountStr: '',
    actualCashStr: '',
    qrAmountStr: '',
    currency: 'KHR',
    description: '',
  }));
  const [entryDraft, setEntryDraft] = useState<EntryWizardDraft>(() => ({
    type: 'income',
    division: 'div1',
    date: new Date().toISOString().slice(0, 10),
    category: DEFAULT_CATEGORIES.income[0],
    amountStr: '',
    actualCashStr: '',
    qrAmountStr: '',
    currency: 'KHR',
    description: '',
    categoryTouched: false,
  }));
  const { confirm, toast } = useFeedback();

  const wizardFormRef = useRef<HTMLFormElement>(null);
  const [wizardErrors, setWizardErrors] = useState<WizardFieldErrors>({});

  // Category Cache State (silent background hydration without Google Sheets UI text)
  const [sheetCategories, setSheetCategories] = useState<SheetCategoryCache>(() =>
    loadCachedSheetCategories()
  );

  // PDF Preview & Telegram Send State
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState<boolean>(false);
  const [isSendingTelegram, setIsSendingTelegram] = useState<boolean>(false);

  // Rename Divisions Modal
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const renameFormRef = useRef<HTMLFormElement>(null);
  const [renameErrors, setRenameErrors] = useState<Partial<Record<AccountingDivisionId, string>>>({});
  const [divNameDrafts, setDivNameDrafts] = useState<Record<AccountingDivisionId, string>>({
    div1: DEFAULT_DIV_NAMES.div1,
    div2: DEFAULT_DIV_NAMES.div2,
    div3: DEFAULT_DIV_NAMES.div3,
  });

  const actor = currentUser?.employee || 'Staff';
  const isFinanceUser = (currentUser?.employee?.role || '').toLowerCase() === 'finance';
  const canWrite = canUserDo(actor, 'accounting_write');
  const canRenameDivisions = canUserDo(actor, 'settings_save');
  const canExport = !isFinanceUser && canUserDo(actor, 'export');
  const canSendTelegram = !isFinanceUser && Boolean(onSendAccountingTelegram);
  const exchangeRate = Math.max(1, Number(settings.Exchange_Rate) || 4000);

  const divisionLabels = useMemo<Record<AccountingDivisionId, string>>(
    () => ({
      div1: settings.Accounting_Div_1_Name?.trim() || DEFAULT_DIV_NAMES.div1,
      div2: settings.Accounting_Div_2_Name?.trim() || DEFAULT_DIV_NAMES.div2,
      div3: settings.Accounting_Div_3_Name?.trim() || DEFAULT_DIV_NAMES.div3,
    }),
    [
      settings.Accounting_Div_1_Name,
      settings.Accounting_Div_2_Name,
      settings.Accounting_Div_3_Name,
    ]
  );

  const categoryOptions = useMemo<Record<'income' | 'expense', string[]>>(() => {
    const mergeUnique = (primary: string[], fallback: string[]) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of [...primary, ...fallback]) {
        const clean = item.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
      return out;
    };
    return {
      income: mergeUnique(sheetCategories.income, DEFAULT_CATEGORIES.income),
      expense: mergeUnique(sheetCategories.expense, DEFAULT_CATEGORIES.expense),
    };
  }, [sheetCategories]);

  // Silent background refresh of configured categories if URL exists in settings and cache is empty
  useEffect(() => {
    const savedUrl = (settings.Accounting_Category_Sheet_Url || '').trim();
    const empId = currentUser?.employee?.emp_id;
    if (!savedUrl || !empId || !store.getCurrentUser() || sheetCategories.all.length > 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/accounting/google-sheet-categories?url=${encodeURIComponent(savedUrl)}`,
          {
            headers: store.getAuthHeaders(),
          }
        );
        const data = (await res.json()) as {
          success?: boolean;
          income?: string[];
          expense?: string[];
          all?: string[];
        };
        if (cancelled || !res.ok || !data.success) return;
        const nextCache: SheetCategoryCache = {
          income: Array.isArray(data.income) ? data.income : [],
          expense: Array.isArray(data.expense) ? data.expense : [],
          all: Array.isArray(data.all) ? data.all : [],
          syncedAt: new Date().toISOString(),
        };
        setSheetCategories(nextCache);
        try {
          localStorage.setItem(SHEET_CATEGORIES_STORAGE_KEY, JSON.stringify(nextCache));
        } catch {
          // ignore storage quota errors
        }
      } catch {
        // silent fallback to built-in categories
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settings.Accounting_Category_Sheet_Url, sheetCategories.all.length, currentUser?.employee?.emp_id]);

  // Scope entries by Day (dateFilter), Month (monthFilter), OR Date Range (fromDateFilter..toDateFilter)
  const periodScopedEntries = useMemo(() => {
    if (dateFilter) {
      return entries.filter((e) => (e.date || '').slice(0, 10) === dateFilter);
    }
    if (monthFilter) {
      return entries.filter((e) => (e.date || '').startsWith(monthFilter));
    }
    if (fromDateFilter || toDateFilter) {
      return entries.filter((e) => {
        const d = (e.date || '').slice(0, 10);
        if (!d) return false;
        if (fromDateFilter && d < fromDateFilter) return false;
        if (toDateFilter && d > toDateFilter) return false;
        return true;
      });
    }
    return entries;
  }, [entries, dateFilter, monthFilter, fromDateFilter, toDateFilter]);

  const activeScopedEntries = useMemo(
    () => periodScopedEntries.filter((e) => e.status === 'Active'),
    [periodScopedEntries]
  );

  const divisionStats = useMemo(
    () => computeDivisionStats(activeScopedEntries, divisionLabels, exchangeRate),
    [activeScopedEntries, divisionLabels, exchangeRate]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodScopedEntries.filter((e) => {
      const divId = resolveEntryDivision(e);
      if (divisionFilter !== 'all' && divId !== divisionFilter) return false;
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (q) {
        const hay =
          `${e.entry_id} ${divisionLabels[divId]} ${e.category} ${e.description} ${e.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [periodScopedEntries, divisionFilter, typeFilter, searchQuery, divisionLabels]);

  // Wizard Dirty & Validation Tracking
  const numericAmount = Number(entryDraft.amountStr);
  const hasValidAmount = Number.isFinite(numericAmount) && numericAmount > 0;

  const trimmedActualCashStr = entryDraft.actualCashStr.trim();
  const parsedActualCash = trimmedActualCashStr === '' ? 0 : Number(trimmedActualCashStr);
  const hasValidActualCash = Number.isFinite(parsedActualCash) && parsedActualCash >= 0;
  const numericActualCash = hasValidActualCash ? parsedActualCash : 0;

  const trimmedQrStr = entryDraft.qrAmountStr.trim();
  const parsedQrAmount = trimmedQrStr === '' ? 0 : Number(trimmedQrStr);
  const hasValidQrAmount = Number.isFinite(parsedQrAmount) && parsedQrAmount >= 0;
  const numericQrAmountKhr = hasValidQrAmount ? Math.round(parsedQrAmount) : 0;

  const isFormDirty = useMemo(() => {
    if (!isModalOpen) return false;
    return (
      entryDraft.amountStr.trim() !== initialDraftMeta.amountStr.trim() ||
      entryDraft.actualCashStr.trim() !== initialDraftMeta.actualCashStr.trim() ||
      entryDraft.qrAmountStr.trim() !== initialDraftMeta.qrAmountStr.trim() ||
      entryDraft.description.trim() !== initialDraftMeta.description.trim() ||
      entryDraft.date !== initialDraftMeta.date ||
      entryDraft.division !== initialDraftMeta.division ||
      entryDraft.type !== initialDraftMeta.type ||
      entryDraft.currency !== initialDraftMeta.currency ||
      entryDraft.category !== initialDraftMeta.category ||
      entryDraft.categoryTouched
    );
  }, [isModalOpen, entryDraft, initialDraftMeta]);

  const previewAmountKhr = useMemo(() => {
    if (!hasValidAmount) return 0;
    return convertToKhrAmount(numericAmount, entryDraft.currency, exchangeRate);
  }, [hasValidAmount, numericAmount, entryDraft.currency, exchangeRate]);

  const previewActualCashKhr = useMemo(() => {
    if (numericActualCash <= 0) return 0;
    return convertToKhrAmount(numericActualCash, entryDraft.currency, exchangeRate);
  }, [numericActualCash, entryDraft.currency, exchangeRate]);

  const liveDraftVerification = useMemo(
    () =>
      evaluateIncomeVerification({
        totalIncomeKhr: previewAmountKhr,
        actualCashKhr: previewActualCashKhr,
        qrKhr: numericQrAmountKhr,
        hasBreakdown: previewAmountKhr > 0,
      }),
    [previewAmountKhr, previewActualCashKhr, numericQrAmountKhr]
  );

  // Warn user before leaving/reloading browser tab while dirty
  useEffect(() => {
    if (!isModalOpen || !isFormDirty) return;
    const handleBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isModalOpen, isFormDirty]);

  // Lock background page scroll while full-screen modal is open on mobile
  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isModalOpen]);

  const isLastStep = wizardStep === WIZARD_STEPS.length - 1;

  const updateEntryDraft = (patch: Partial<EntryWizardDraft>) => {
    setWizardErrors((prev) => {
      const next = { ...prev };
      if ('amountStr' in patch) next.amount = undefined;
      if ('actualCashStr' in patch) next.actualCash = undefined;
      if ('qrAmountStr' in patch) next.qrAmount = undefined;
      if ('division' in patch || 'date' in patch || 'type' in patch) next.division = undefined;
      if ('category' in patch || 'type' in patch) next.category = undefined;
      if ('date' in patch) next.date = undefined;
      if ('description' in patch) next.description = undefined;
      return next;
    });
    setEntryDraft((prev) => ({
      ...prev,
      ...patch,
    }));
  };

  // Strict Division Duplicate Validation: check active entries for same (date, type, division)
  const usedDivisionsForDraftContext = useMemo(() => {
    const used = new Set<AccountingDivisionId>();
    const targetDate = (entryDraft.date || '').slice(0, 10);
    if (!targetDate) return used;
    for (const e of entries) {
      if (e.status !== 'Active') continue;
      if (editingEntry && (e.id === editingEntry.id || e.entry_id === editingEntry.entry_id)) {
        continue;
      }
      if (e.type !== entryDraft.type) continue;
      if ((e.date || '').slice(0, 10) !== targetDate) continue;
      used.add(resolveEntryDivision(e));
    }
    return used;
  }, [entries, editingEntry, entryDraft.date, entryDraft.type]);

  const isSelectedDivisionDuplicate = usedDivisionsForDraftContext.has(entryDraft.division);

  const handleOpenAdd = (type: 'income' | 'expense', targetDiv?: AccountingDivisionId) => {
    const today = dateFilter || new Date().toISOString().slice(0, 10);
    const existingForToday = new Set<AccountingDivisionId>();
    for (const e of entries) {
      if (e.status === 'Active' && e.type === type && (e.date || '').slice(0, 10) === today) {
        existingForToday.add(resolveEntryDivision(e));
      }
    }

    const preferredDiv =
      targetDiv || (divisionFilter !== 'all' ? divisionFilter : 'div1');
    const chosenDiv =
      !existingForToday.has(preferredDiv)
        ? preferredDiv
        : DIVISION_ORDER.find((id) => !existingForToday.has(id)) || preferredDiv;

    const defaultCategory = categoryOptions[type][0] || DEFAULT_CATEGORIES[type][0];

    setEditingEntry(null);
    setModalMode(type);
    setInitialDraftMeta({
      date: today,
      type,
      division: chosenDiv,
      category: defaultCategory,
      amountStr: '',
      actualCashStr: '',
      qrAmountStr: '',
      currency: 'KHR',
      description: '',
    });
    setEntryDraft({
      type,
      division: chosenDiv,
      date: today,
      category: defaultCategory,
      amountStr: '',
      actualCashStr: '',
      qrAmountStr: '',
      currency: 'KHR',
      description: '',
      categoryTouched: false,
    });
    setWizardStep(0);
    setWizardErrors({});
    setIsModalOpen(true);
  };

  const handleOpenEdit = (entry: AccountingEntry) => {
    if (!canWrite || entry.status !== 'Active') return;
    const divId = resolveEntryDivision(entry);
    const entryDate = (entry.date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const entryCurr: 'KHR' | 'USD' = entry.currency === 'USD' ? 'USD' : 'KHR';
    const entryCategory =
      entry.category || categoryOptions[entry.type][0] || DEFAULT_CATEGORIES[entry.type][0];
    const amountStr = String(entry.amount ?? '');
    const actualCashStr =
      entry.type === 'income' && entry.actual_cash_amount != null
        ? String(entry.actual_cash_amount)
        : '';
    const qrVal = entry.type === 'income' ? Math.max(0, Math.round(Number(entry.qr_amount) || 0)) : 0;
    const qrAmountStr =
      entry.type === 'income' && (qrVal > 0 || entry.actual_cash_amount != null)
        ? String(qrVal)
        : '';
    const description = entry.description || '';

    setEditingEntry(entry);
    setModalMode(entry.type);
    setInitialDraftMeta({
      date: entryDate,
      type: entry.type,
      division: divId,
      category: entryCategory,
      amountStr,
      actualCashStr,
      qrAmountStr,
      currency: entryCurr,
      description,
    });
    setEntryDraft({
      type: entry.type,
      division: divId,
      date: entryDate,
      category: entryCategory,
      amountStr,
      actualCashStr,
      qrAmountStr,
      currency: entryCurr,
      description,
      categoryTouched: false,
    });
    setWizardStep(0);
    setWizardErrors({});
    setIsModalOpen(true);
  };

  const validateWizardUpTo = useCallback(
    (maxStep: number): { valid: boolean; firstFailStep: number } => {
      const errs: WizardFieldErrors = {};
      let firstFailStep = -1;

      if (maxStep >= 0) {
        if (!hasValidAmount) {
          errs.amount = 'សូមបញ្ចូលចំនួនទឹកប្រាក់ឱ្យបានត្រឹមត្រូវ (> 0)';
          if (firstFailStep === -1) firstFailStep = 0;
        }
        if (entryDraft.type === 'income' && !hasValidActualCash) {
          errs.actualCash = 'សូមបញ្ចូលប្រាក់ជាក់ស្តែងឱ្យបានត្រឹមត្រូវ (>= 0)';
          if (firstFailStep === -1) firstFailStep = 0;
        }
        if (entryDraft.type === 'income' && !hasValidQrAmount) {
          errs.qrAmount = 'សូមបញ្ចូលចំនួនប្រាក់ត្រូវបាញ់ QR ឱ្យបានត្រឹមត្រូវ (>= 0)';
          if (firstFailStep === -1) firstFailStep = 0;
        }
      }

      if (maxStep >= 1) {
        if (isSelectedDivisionDuplicate) {
          errs.division = `ផ្នែក "${divisionLabels[entryDraft.division]}" ត្រូវបានបញ្ចូលសម្រាប់ថ្ងៃ ${entryDraft.date} រួចហើយ! មិនអនុញ្ញាតឱ្យបញ្ចូលស្ទួនបានទេ។`;
          if (firstFailStep === -1) firstFailStep = 1;
        }
        if (!entryDraft.category.trim()) {
          errs.category = 'សូមជ្រើសរើសប្រភេទចំណូល ឬចំណាយ';
          if (firstFailStep === -1) firstFailStep = 1;
        }
        if (!entryDraft.date) {
          errs.date = 'សូមជ្រើសរើសកាលបរិច្ឆេទ';
          if (firstFailStep === -1) firstFailStep = 1;
        }
      }

      if (maxStep >= 2) {
        if (entryDraft.description.trim().length > 300) {
          errs.description = 'ការពិពណ៌នាមិនត្រូវលើស ៣០០ តួអក្សរទេ';
          if (firstFailStep === -1) firstFailStep = 2;
        }
      }

      if (firstFailStep !== -1) {
        setWizardErrors(errs);
        setWizardStep(firstFailStep);
        toast({
          type: 'error',
          title: 'សូមពិនិត្យទិន្នន័យមិនត្រឹមត្រូវ',
          message: 'មានវាលមិនត្រឹមត្រូវ ឬខ្វះព័ត៌មាន។ សូមកែប្រែវាលដែលមានសញ្ញាក្រហម។',
        });
        window.setTimeout(() => focusFirstInvalidField(wizardFormRef.current), 60);
        return { valid: false, firstFailStep };
      }

      setWizardErrors({});
      return { valid: true, firstFailStep: -1 };
    },
    [
      hasValidAmount,
      hasValidActualCash,
      hasValidQrAmount,
      entryDraft,
      isSelectedDivisionDuplicate,
      divisionLabels,
      toast,
    ]
  );

  const handleGoToStep = (targetStep: number) => {
    if (targetStep <= wizardStep) {
      setWizardErrors({});
      setWizardStep(targetStep);
      return;
    }
    const { valid } = validateWizardUpTo(targetStep - 1);
    if (!valid) return;
    setWizardStep(targetStep);
  };

  const handleSaveEntry = useCallback(async (): Promise<boolean> => {
    const { valid } = validateWizardUpTo(2);
    if (!valid) return false;

    const amountDisplay =
      entryDraft.currency === 'USD'
        ? `${formatMoney(numericAmount, 'USD')} (≈ ${formatMoney(previewAmountKhr)})`
        : formatMoney(numericAmount);

    const details = [
      `ប្រភេទ៖ ${entryDraft.type === 'income' ? 'ចំណូល (+ Income)' : 'ចំណាយ (- Expense)'}`,
      `ផ្នែក (Division)៖ ${divisionLabels[entryDraft.division]}`,
      `ចំណាត់ថ្នាក់៖ ${entryDraft.category.trim() || divisionLabels[entryDraft.division]}`,
      `កាលបរិច្ឆេទ៖ ${entryDraft.date || initialDraftMeta.date}`,
      `ទឹកប្រាក់សរុប៖ ${amountDisplay}`,
    ];
    if (entryDraft.type === 'income') {
      details.push(
        `សាច់ប្រាក់ជាក់ស្តែង៖ ${formatMoney(numericActualCash, entryDraft.currency)} · QR៖ ${formatMoney(numericQrAmountKhr)} (${liveDraftVerification.label})`
      );
    }

    const isEditMode = Boolean(editingEntry);
    const choice = await confirm({
      tone: isEditMode ? 'primary' : entryDraft.type === 'income' ? 'success' : 'warning',
      title: isEditMode
        ? `បញ្ជាក់ការកែប្រែកំណត់ត្រា (${editingEntry?.entry_id})`
        : entryDraft.type === 'income'
          ? 'បញ្ជាក់ការរក្សាទុកចំណូលថ្មី'
          : 'បញ្ជាក់ការរក្សាទុកចំណាយថ្មី',
      message: isEditMode
        ? 'សូមពិនិត្យព័ត៌មានដែលបានកែប្រែខាងក្រោមមុននឹងរក្សាទុក៖'
        : 'សូមពិនិត្យព័ត៌មានខាងក្រោមមុននឹងរក្សាទុកចូលបញ្ជីគណនេយ្យ៖',
      details,
      confirmText: isEditMode ? 'រក្សាទុកការកែប្រែ' : 'បញ្ជាក់ការរក្សាទុក',
      cancelText: 'ត្រឡប់កែប្រែ',
    });
    if (choice !== 'confirm') return false;

    const cleanDate = entryDraft.date || initialDraftMeta.date;
    const cleanCategory = entryDraft.category.trim() || divisionLabels[entryDraft.division];
    const cleanDesc = entryDraft.description.trim();

    if (editingEntry) {
      const hasBreakdownInputs =
        trimmedActualCashStr !== '' ||
        trimmedQrStr !== '' ||
        editingEntry.actual_cash_amount != null ||
        Number(editingEntry.qr_amount) > 0;
      const updates: AccountingEntryUpdate = {
        division: entryDraft.division,
        date: cleanDate,
        category: cleanCategory,
        amount: numericAmount,
        actual_cash_amount:
          entryDraft.type === 'income'
            ? hasBreakdownInputs
              ? numericActualCash
              : null
            : undefined,
        qr_amount: entryDraft.type === 'income' ? numericQrAmountKhr : 0,
        currency: entryDraft.currency,
        description: cleanDesc,
      };
      if (onUpdateEntry) {
        onUpdateEntry(editingEntry.id, updates);
      } else {
        store.updateAccounting(editingEntry.id, updates);
      }

      const updatedCode = editingEntry.entry_id;
      setIsModalOpen(false);
      setEditingEntry(null);
      setWizardErrors({});
      toast({
        type: 'success',
        title: `បានកែប្រែកំណត់ត្រា ${updatedCode} រួចរាល់`,
        message: `${divisionLabels[entryDraft.division]} · ${amountDisplay} (${cleanDate})`,
      });
      return true;
    }

    onAddEntry({
      type: entryDraft.type,
      division: entryDraft.division,
      date: cleanDate,
      category: cleanCategory,
      amount: numericAmount,
      actual_cash_amount: entryDraft.type === 'income' ? numericActualCash : undefined,
      qr_amount: entryDraft.type === 'income' ? numericQrAmountKhr : 0,
      currency: entryDraft.currency,
      description: cleanDesc,
      created_by: currentUser?.employee?.emp_id || 'SYSTEM',
    });

    setIsModalOpen(false);
    setEditingEntry(null);
    setWizardErrors({});
    toast({
      type: 'success',
      title:
        entryDraft.type === 'income'
          ? 'បានបន្ថែមចំណូលថ្មីរួចរាល់'
          : 'បានបន្ថែមចំណាយថ្មីរួចរាល់',
      message: `${divisionLabels[entryDraft.division]} · ${amountDisplay} (${cleanDate})`,
    });
    return true;
  }, [
    validateWizardUpTo,
    editingEntry,
    entryDraft,
    numericAmount,
    previewAmountKhr,
    divisionLabels,
    initialDraftMeta.date,
    trimmedActualCashStr,
    trimmedQrStr,
    numericActualCash,
    numericQrAmountKhr,
    liveDraftVerification.label,
    confirm,
    onUpdateEntry,
    onAddEntry,
    currentUser?.employee?.emp_id,
    toast,
  ]);

  const requestCloseModal = useCallback(async () => {
    if (isFormDirty) {
      const canQuickSave = hasValidAmount && !isSelectedDivisionDuplicate;
      const choice = await confirm({
        tone: 'warning',
        title: 'រក្សាទុកសិន ឬចង់បោះបង់?',
        message: editingEntry
          ? 'អ្នកបានកែប្រែទិន្នន័យនៅក្នុងទម្រង់នេះ។ ប្រសិនបើអ្នកបិទឥឡូវនេះ ការកែប្រែដែលមិនទាន់រក្សាទុកនឹងត្រូវបាត់បង់។'
          : 'អ្នកបានបញ្ចូលទិន្នន័យរួចហើយនៅក្នុងទម្រង់នេះ។ ប្រសិនបើអ្នកបិទឥឡូវនេះ ទិន្នន័យដែលមិនទាន់រក្សាទុកនឹងត្រូវបាត់បង់។',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: canQuickSave ? 'រក្សាទុកឥឡូវ' : undefined,
        cancelText: 'បន្តកែប្រែ',
      });
      if (choice === 'confirm') {
        setIsModalOpen(false);
        setEditingEntry(null);
        setWizardErrors({});
      } else if (choice === 'secondary') {
        void handleSaveEntry();
      }
      return;
    }

    const choice = await confirm({
      tone: 'primary',
      title: editingEntry ? 'បិទផ្ទាំងកែប្រែទិន្នន័យ?' : 'បិទផ្ទាំងបន្ថែមទិន្នន័យ?',
      message: editingEntry
        ? 'តើអ្នកចង់បិទផ្ទាំងកែប្រែទិន្នន័យនេះមែនទេ?'
        : 'តើអ្នកចង់បិទផ្ទាំងបញ្ចូលទិន្នន័យនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (choice === 'confirm') {
      setIsModalOpen(false);
      setEditingEntry(null);
      setWizardErrors({});
    }
  }, [isFormDirty, hasValidAmount, isSelectedDivisionDuplicate, editingEntry, confirm, handleSaveEntry]);

  const handleWizardPrimarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { valid } = validateWizardUpTo(wizardStep);
    if (!valid) return;

    if (wizardStep < WIZARD_STEPS.length - 1) {
      setWizardStep((prev) => prev + 1);
      return;
    }

    void handleSaveEntry();
  };

  const handleOpenRenameModal = () => {
    if (!canRenameDivisions) return;
    setRenameErrors({});
    setDivNameDrafts({
      div1: divisionLabels.div1,
      div2: divisionLabels.div2,
      div3: divisionLabels.div3,
    });
    setIsRenameModalOpen(true);
  };

  const isRenameDirty = useMemo(() => {
    if (!isRenameModalOpen) return false;
    return (
      divNameDrafts.div1.trim() !== divisionLabels.div1.trim() ||
      divNameDrafts.div2.trim() !== divisionLabels.div2.trim() ||
      divNameDrafts.div3.trim() !== divisionLabels.div3.trim()
    );
  }, [isRenameModalOpen, divNameDrafts, divisionLabels]);

  const saveDivisionNamesWithConfirm = useCallback(async () => {
    if (!canRenameDivisions) return;
    const trimmed: Record<AccountingDivisionId, string> = {
      div1: divNameDrafts.div1.trim(),
      div2: divNameDrafts.div2.trim(),
      div3: divNameDrafts.div3.trim(),
    };

    const errs: Partial<Record<AccountingDivisionId, string>> = {};
    for (const id of DIVISION_ORDER) {
      if (!trimmed[id]) {
        errs[id] = 'សូមបញ្ចូលឈ្មោះផ្នែកនេះឱ្យបានពេញលេញ';
      }
    }

    const seen = new Map<string, AccountingDivisionId>();
    for (const id of DIVISION_ORDER) {
      if (!trimmed[id]) continue;
      const normalized = trimmed[id].toLowerCase();
      if (seen.has(normalized)) {
        errs[id] = `ឈ្មោះ "${trimmed[id]}" ស្ទួនជាមួយផ្នែកផ្សេង! សូមប្រើឈ្មោះខុសគ្នា។`;
      } else {
        seen.set(normalized, id);
      }
    }

    if (Object.keys(errs).length > 0) {
      setRenameErrors(errs);
      toast({
        type: 'error',
        title: 'ឈ្មោះផ្នែកមិនត្រឹមត្រូវ',
        message: 'សូមពិនិត្យ និងកែប្រែវាលដែលមានសញ្ញាក្រហម។',
      });
      focusFirstInvalidField(renameFormRef.current);
      return;
    }

    setRenameErrors({});
    const choice = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការផ្លាស់ប្តូរឈ្មោះផ្នែកទាំង ៣',
      message: 'ឈ្មោះផ្នែកថ្មីនឹងបង្ហាញលើកាតសរុប តារាង និងឯកសារ Export ទាំងអស់។',
      details: [
        `ផ្នែកទី ១៖ ${trimmed.div1}`,
        `ផ្នែកទី ២៖ ${trimmed.div2}`,
        `ផ្នែកទី ៣៖ ${trimmed.div3}`,
      ],
      confirmText: 'រក្សាទុកឈ្មោះ',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    onSaveDivisionNames({
      Accounting_Div_1_Name: trimmed.div1,
      Accounting_Div_2_Name: trimmed.div2,
      Accounting_Div_3_Name: trimmed.div3,
    });
    setIsRenameModalOpen(false);
    setRenameErrors({});
    toast({
      type: 'success',
      title: 'បានរក្សាទុកឈ្មោះផ្នែកទាំង ៣ រួចរាល់',
      message: `${trimmed.div1} · ${trimmed.div2} · ${trimmed.div3}`,
    });
  }, [canRenameDivisions, divNameDrafts, confirm, onSaveDivisionNames, toast]);

  const handleSaveDivisionNames = (e: React.FormEvent) => {
    e.preventDefault();
    void saveDivisionNamesWithConfirm();
  };

  const handleAttemptCloseRenameModal = useCallback(async () => {
    if (isRenameDirty) {
      const choice = await confirm({
        tone: 'warning',
        title: 'បោះបង់ការកែឈ្មោះផ្នែក?',
        message: 'អ្នកបានកែប្រែឈ្មោះផ្នែកទាំង ៣ នៅក្នុងផ្ទាំងនេះ។ តើអ្នកចង់រក្សាទុក ឬបោះបង់?',
        confirmText: 'បោះបង់ និងបិទ',
        secondaryText: 'រក្សាទុកឥឡូវ',
        cancelText: 'បន្តកែប្រែ',
      });
      if (choice === 'confirm') {
        setIsRenameModalOpen(false);
        setRenameErrors({});
      } else if (choice === 'secondary') {
        void saveDivisionNamesWithConfirm();
      }
      return;
    }

    const choice = await confirm({
      tone: 'primary',
      title: 'បិទផ្ទាំងកែឈ្មោះផ្នែក?',
      message: 'តើអ្នកចង់បិទផ្ទាំងនេះមែនទេ?',
      confirmText: 'បិទផ្ទាំង',
      cancelText: 'នៅបន្ត',
    });
    if (choice === 'confirm') {
      setIsRenameModalOpen(false);
      setRenameErrors({});
    }
  }, [isRenameDirty, confirm, saveDivisionNamesWithConfirm]);

  // Handle Escape key inside Wizard & Rename Modals (skip when alertdialog is active)
  useEffect(() => {
    if (!isModalOpen && !isRenameModalOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"]')) return;
      ev.preventDefault();
      if (isModalOpen) {
        void requestCloseModal();
      } else if (isRenameModalOpen) {
        void handleAttemptCloseRenameModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, isRenameModalOpen, requestCloseModal, handleAttemptCloseRenameModal]);

  const handleVoidEntry = async (entry: AccountingEntry) => {
    const divLabel = divisionLabels[resolveEntryDivision(entry)];
    const choice = await confirm({
      tone: 'danger',
      title: `បញ្ជាក់ការ Void កំណត់ត្រា (${entry.entry_id})`,
      message: 'កំណត់ត្រាដែលត្រូវបាន Void នឹងមិនត្រូវបានរាប់បញ្ចូលក្នុងសរុបចំណូល-ចំណាយទៀតទេ ហើយមិនអាចត្រឡប់វិញបានឡើយ។',
      details: [
        `កូដ៖ ${entry.entry_id} (${entry.date})`,
        `ផ្នែក៖ ${divLabel} · ${entry.category}`,
        `ទឹកប្រាក់៖ ${entry.type === 'income' ? '+' : '-'}${formatMoney(entry.amount, entry.currency)}`,
      ],
      confirmText: 'បញ្ជាក់ Void កំណត់ត្រា',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    onVoidEntry(entry.id);
    toast({
      type: 'success',
      title: `បាន Void កំណត់ត្រា ${entry.entry_id}`,
      message: `${divLabel} · ${entry.category} ត្រូវបាន Void ចេញពីបញ្ជី។`,
    });
  };

  const activePeriodLabel = useMemo(() => {
    if (dateFilter) return `ថ្ងៃ ${dateFilter}`;
    if (monthFilter) return `ខែ ${monthFilter}`;
    if (fromDateFilter || toDateFilter) {
      if (fromDateFilter && toDateFilter) return `${fromDateFilter} → ${toDateFilter}`;
      if (fromDateFilter) return `ចាប់ពី ${fromDateFilter}`;
      return `ដល់ ${toDateFilter}`;
    }
    return 'គ្រប់ពេល';
  }, [dateFilter, monthFilter, fromDateFilter, toDateFilter]);

  const handleExportExcel = () => {
    if (!canExport) return;
    const data = buildAccountingExcelRows({
      filteredEntries,
      divisionLabels,
      divisionFilter,
      typeFilter,
      activePeriodLabel,
      exchangeRate,
    });

    const divTag = divisionFilter === 'all' ? 'all' : divisionLabels[divisionFilter];
    const typeTag = typeFilter === 'all' ? '' : `_${typeFilter}`;
    const rangeTag =
      fromDateFilter || toDateFilter
        ? `${fromDateFilter || 'start'}_to_${toDateFilter || 'end'}`
        : '';
    const periodTag =
      dateFilter || monthFilter || rangeTag || new Date().toISOString().slice(0, 10);
    exportToExcel(data, `accounting_${divTag}${typeTag}_${periodTag}`);
    toast({
      type: 'success',
      title: 'នាំចេញ Excel រួចរាល់',
      message: `ឯកសារ accounting_${divTag}${typeTag}_${periodTag}.xlsx ត្រូវបានទាញយកដោយជោគជ័យ។`,
    });
  };

  const renderAccountingPreviewPdf = useCallback(
    async (orientation: PdfOrientation) => {
      const divLabel =
        divisionFilter === 'all' ? 'ផ្នែកទាំងអស់' : divisionLabels[divisionFilter];
      const typeLabel =
        typeFilter === 'all' ? 'ទាំងអស់' : typeFilter === 'income' ? 'ចំណូល' : 'ចំណាយ';

      let pdfIncomeKhr = 0;
      let pdfActualCashKhr = 0;
      let pdfQrIncomeKhr = 0;
      let pdfHasVerification = false;
      let pdfExpenseKhr = 0;
      for (const e of filteredEntries) {
        if (e.status !== 'Active') continue;
        const khrVal = convertToKhrAmount(e.amount, e.currency, exchangeRate);
        if (e.type === 'income') {
          pdfIncomeKhr += khrVal;
          const qrKhr = Math.max(0, Math.round(Number(e.qr_amount) || 0));
          pdfQrIncomeKhr += qrKhr;
          if (e.actual_cash_amount != null || qrKhr > 0) {
            pdfHasVerification = true;
            const cashVal = Math.max(0, Number(e.actual_cash_amount) || 0);
            pdfActualCashKhr += convertToKhrAmount(cashVal, e.currency, exchangeRate);
          }
        } else {
          pdfExpenseKhr += khrVal;
        }
      }

      const pdfDivisions =
        divisionFilter === 'all'
          ? divisionStats.byDivision
          : divisionStats.byDivision.filter((d) => d.id === divisionFilter);

      return generateBrowserAccountingPdfBlob(
        {
          storeName: settings.Store_Name || 'VK Store',
          generatedBy: currentUser?.employee?.name || currentUser?.employee?.emp_id || 'System',
          exchangeRate,
          selectedDivision: divisionFilter,
          selectedType: typeFilter,
          divisionFilterLabel: divLabel,
          typeFilterLabel: typeLabel,
          monthFilterLabel: activePeriodLabel,
          totalIncomeKhr: pdfIncomeKhr,
          totalActualCashKhr: pdfActualCashKhr,
          totalQrIncomeKhr: pdfQrIncomeKhr,
          hasIncomeVerification: pdfHasVerification,
          totalExpenseKhr: pdfExpenseKhr,
          totalNetKhr: pdfIncomeKhr - pdfExpenseKhr,
          divisions: pdfDivisions,
          entries: filteredEntries,
          divisionLabels,
        },
        orientation
      );
    },
    [
      divisionFilter,
      divisionLabels,
      typeFilter,
      filteredEntries,
      exchangeRate,
      divisionStats.byDivision,
      settings.Store_Name,
      currentUser?.employee?.name,
      currentUser?.employee?.emp_id,
      activePeriodLabel,
    ]
  );

  const handleSendTelegram = async () => {
    if (!canSendTelegram || !onSendAccountingTelegram || isSendingTelegram) return;

    const divLabel =
      divisionFilter === 'all' ? 'ផ្នែកទាំងអស់' : divisionLabels[divisionFilter];
    const typeLabel =
      typeFilter === 'all' ? 'ទាំងអស់' : typeFilter === 'income' ? 'ចំណូល' : 'ចំណាយ';

    const choice = await confirm({
      tone: 'primary',
      title: 'បញ្ជាក់ការផ្ញើរបាយការណ៍ទៅ Telegram',
      message: 'តើអ្នកពិតជាចង់ផ្ញើរបាយការណ៍គណនេយ្យតាមតម្រងបច្ចុប្បន្នទៅកាន់ Telegram Bot មែនទេ?',
      details: [
        `រយៈពេល៖ ${activePeriodLabel}`,
        `ផ្នែក៖ ${divLabel}`,
        `ប្រភេទ៖ ${typeLabel}`,
        `ចំនួនកំណត់ត្រា៖ ${filteredEntries.length}`,
      ],
      confirmText: 'ផ្ញើទៅ Telegram',
      cancelText: 'បោះបង់',
    });
    if (choice !== 'confirm') return;

    setIsSendingTelegram(true);
    try {
      const hasCustomFilter =
        divisionFilter !== 'all' ||
        typeFilter !== 'all' ||
        Boolean(monthFilter || fromDateFilter || toDateFilter);
      const res = await onSendAccountingTelegram({
        dateStr: dateFilter || undefined,
        monthFilter: monthFilter || undefined,
        fromDate: fromDateFilter || undefined,
        toDate: toDateFilter || undefined,
        allTime:
          hasCustomFilter &&
          !dateFilter &&
          !monthFilter &&
          !fromDateFilter &&
          !toDateFilter,
        divisionFilter,
        typeFilter,
      });
      toast({
        type: res.success ? 'success' : 'error',
        title: res.success ? 'បានផ្ញើទៅ Telegram រួចរាល់' : 'មិនអាចផ្ញើទៅ Telegram បានទេ',
        message: res.message,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'បរាជ័យក្នុងការផ្ញើទៅ Telegram',
        message: err instanceof Error ? err.message : 'សូមព្យាយាមម្តងទៀត។',
      });
    } finally {
      setIsSendingTelegram(false);
    }
  };

  const activeCategoryChoices = useMemo(() => {
    const baseList = categoryOptions[entryDraft.type];
    if (entryDraft.category && !baseList.includes(entryDraft.category)) {
      return [entryDraft.category, ...baseList];
    }
    return baseList;
  }, [categoryOptions, entryDraft.type, entryDraft.category]);

  return (
    <div className="space-y-6">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canWrite && (
          <>
            <button
              type="button"
              onClick={() => handleOpenAdd('income')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>បន្ថែមចំណូល</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdd('expense')}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>បន្ថែមចំណាយ</span>
            </button>
          </>
        )}
        {canRenameDivisions && (
          <button
            type="button"
            onClick={handleOpenRenameModal}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-[13.5px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            title="កែឈ្មោះផ្នែកទាំង ៣"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>កែឈ្មោះផ្នែកទាំង ៣</span>
          </button>
        )}
        {canExport && (
          <>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-[13.5px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              title="Export Excel តាមតម្រងបច្ចុប្បន្ន"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPdfPreviewOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[13.5px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              title="មើលគំរូ និងទាញយក PDF តាមតម្រងបច្ចុប្បន្ន"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Export PDF</span>
            </button>
          </>
        )}
        {canSendTelegram && onSendAccountingTelegram && (
          <button
            type="button"
            onClick={() => void handleSendTelegram()}
            disabled={isSendingTelegram}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-[13.5px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            title="ផ្ញើរបាយការណ៍គណនេយ្យទៅ Telegram Bot តាមតម្រងបច្ចុប្បន្ន"
          >
            <Send className={`w-4 h-4 shrink-0 ${isSendingTelegram ? 'animate-pulse' : ''}`} />
            <span>{isSendingTelegram ? 'កំពុងផ្ញើ...' : 'ផ្ញើ Telegram'}</span>
          </button>
        )}
      </div>

      <AccountingSummaryCards
        divisionStats={divisionStats}
        divisionFilter={divisionFilter}
        exchangeRate={exchangeRate}
        onSelectDivisionFilter={setDivisionFilter}
      />

      <AccountingLedgerTable
        periodScopedEntries={periodScopedEntries}
        filteredEntries={filteredEntries}
        divisionStats={divisionStats}
        divisionLabels={divisionLabels}
        divisionFilter={divisionFilter}
        typeFilter={typeFilter}
        dateFilter={dateFilter}
        monthFilter={monthFilter}
        fromDateFilter={fromDateFilter}
        toDateFilter={toDateFilter}
        searchQuery={searchQuery}
        exchangeRate={exchangeRate}
        canWrite={canWrite}
        onSetDivisionFilter={setDivisionFilter}
        onSetTypeFilter={setTypeFilter}
        onSetDateFilter={setDateFilter}
        onSetMonthFilter={setMonthFilter}
        onSetFromDateFilter={setFromDateFilter}
        onSetToDateFilter={setToDateFilter}
        onSetSearchQuery={setSearchQuery}
        onEditEntry={handleOpenEdit}
        onVoidEntry={(e) => void handleVoidEntry(e)}
      />

      <AccountingEntryWizardModal
        isOpen={isModalOpen}
        editingEntry={editingEntry}
        modalMode={modalMode}
        wizardStep={wizardStep}
        isLastStep={isLastStep}
        entryDraft={entryDraft}
        wizardErrors={wizardErrors}
        wizardFormRef={wizardFormRef}
        hasValidAmount={hasValidAmount}
        numericAmount={numericAmount}
        numericActualCash={numericActualCash}
        numericQrAmountKhr={numericQrAmountKhr}
        previewAmountKhr={previewAmountKhr}
        previewActualCashKhr={previewActualCashKhr}
        liveDraftVerification={liveDraftVerification}
        exchangeRate={exchangeRate}
        divisionLabels={divisionLabels}
        categoryOptions={categoryOptions}
        activeCategoryChoices={activeCategoryChoices}
        usedDivisionsForDraftContext={usedDivisionsForDraftContext}
        isSelectedDivisionDuplicate={isSelectedDivisionDuplicate}
        onUpdateDraft={updateEntryDraft}
        onGoToStep={handleGoToStep}
        onStepBack={() => {
          setWizardErrors({});
          setWizardStep((prev) => Math.max(0, prev - 1));
        }}
        onRequestClose={() => void requestCloseModal()}
        onSubmit={handleWizardPrimarySubmit}
      />

      {canRenameDivisions && (
        <AccountingRenameDivisionsModal
          isOpen={isRenameModalOpen}
          renameFormRef={renameFormRef}
          divNameDrafts={divNameDrafts}
          renameErrors={renameErrors}
          onChangeDraft={(id, val) => {
            setRenameErrors((prev) => ({ ...prev, [id]: undefined }));
            setDivNameDrafts((prev) => ({ ...prev, [id]: val }));
          }}
          onResetDefaults={() => {
            setRenameErrors({});
            setDivNameDrafts({
              div1: DEFAULT_DIV_NAMES.div1,
              div2: DEFAULT_DIV_NAMES.div2,
              div3: DEFAULT_DIV_NAMES.div3,
            });
          }}
          onAttemptClose={() => void handleAttemptCloseRenameModal()}
          onSubmit={handleSaveDivisionNames}
        />
      )}

      <PdfPreviewSaveModal
        isOpen={isPdfPreviewOpen}
        title="មើលគំរូ PDF · របាយការណ៍គណនេយ្យ"
        subtitle={`${activePeriodLabel} · ${filteredEntries.length} ប្រតិបត្តិការ`}
        initialOrientation="landscape"
        renderPdf={renderAccountingPreviewPdf}
        onSaved={(res) => {
          toast({
            type: 'success',
            title: 'ទាញយក PDF រួចរាល់',
            message:
              res.method === 'picker'
                ? `បានរក្សាទុកឯកសារ ${res.filename} (${res.orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'}) ទៅកាន់ Folder ដែលបានជ្រើសរើស។`
                : `ឯកសារ ${res.filename} (${res.orientation === 'landscape' ? 'ផ្ដេក' : 'បញ្ឈរ'}) ត្រូវបានទាញយក។`,
          });
        }}
        onClose={() => setIsPdfPreviewOpen(false)}
      />
    </div>
  );
};
