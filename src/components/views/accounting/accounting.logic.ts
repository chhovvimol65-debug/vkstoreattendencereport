import {
  AccountingDivisionId,
  AccountingEntry,
} from '../../../types';
import {
  evaluateIncomeVerification,
  IncomeVerificationResult,
} from '../../../services/accountingReport';

export const DEFAULT_DIV_NAMES: Record<AccountingDivisionId, string> = {
  div1: 'VK',
  div2: 'VK អាវ',
  div3: 'VK ឡាន',
};

export const DIVISION_ORDER: AccountingDivisionId[] = ['div1', 'div2', 'div3'];

export const DEFAULT_CATEGORIES: Record<'income' | 'expense', string[]> = {
  income: [
    'ការលក់ប្រចាំថ្ងៃ',
    'ការលក់អាវ',
    'សេវាកម្ម / លក់ឡាន',
    'ប្រាក់កក់អតិថិជន',
    'ចំណូលបន្ថែម',
    'ចំណូលផ្សេងៗ',
  ],
  expense: [
    'ទិញទំនិញចូលស្តុក',
    'ប្រាក់ខែបុគ្គលិក (Payroll)',
    'ថ្លៃជួលទីតាំង',
    'ថ្លៃទឹក-ភ្លើង & អ៊ីនធឺណិត',
    'សម្ភារការិយាល័យ',
    'ជួសជុល / ដឹកជញ្ជូន',
    'ផ្សព្វផ្សាយ & ទីផ្សារ',
    'ចំណាយផ្សេងៗ',
  ],
};

export const SHEET_CATEGORIES_STORAGE_KEY = 'sa_accounting_sheet_categories';

export interface SheetCategoryCache {
  income: string[];
  expense: string[];
  all: string[];
  syncedAt?: string;
}

export interface EntryWizardDraft {
  type: 'income' | 'expense';
  division: AccountingDivisionId;
  date: string;
  category: string;
  amountStr: string;
  actualCashStr: string;
  qrAmountStr: string;
  currency: 'KHR' | 'USD';
  description: string;
  categoryTouched: boolean;
}

export interface WizardFieldErrors {
  amount?: string;
  actualCash?: string;
  qrAmount?: string;
  division?: string;
  category?: string;
  date?: string;
  description?: string;
}

export interface DivisionStatItem {
  id: AccountingDivisionId;
  label: string;
  incomeKhr: number;
  actualCashKhr: number;
  qrIncomeKhr: number;
  hasIncomeVerification: boolean;
  expenseKhr: number;
  netKhr: number;
  incomeCount: number;
  expenseCount: number;
}

export interface DivisionStatsSummary {
  byDivision: DivisionStatItem[];
  totalIncomeKhr: number;
  totalActualCashKhr: number;
  totalQrIncomeKhr: number;
  hasIncomeVerification: boolean;
  totalVerification: IncomeVerificationResult;
  totalExpenseKhr: number;
  totalNetKhr: number;
  totalIncomeCount: number;
  totalExpenseCount: number;
}

export const WIZARD_STEPS = [
  { id: 0, title: 'ចំនួន & ប្រភេទ', subtitle: 'Amount & Type' },
  { id: 1, title: 'ផ្នែក & ប្រភេទចំណូល', subtitle: 'Category & Division' },
  { id: 2, title: 'បញ្ជាក់ព័ត៌មាន', subtitle: 'Confirm Details' },
] as const;

export function resolveEntryDivision(entry: AccountingEntry): AccountingDivisionId {
  if (entry.division === 'div2' || entry.division === 'div3') return entry.division;
  return 'div1';
}

export function loadCachedSheetCategories(): SheetCategoryCache {
  try {
    const raw = localStorage.getItem(SHEET_CATEGORIES_STORAGE_KEY);
    if (!raw) return { income: [], expense: [], all: [] };
    const parsed = JSON.parse(raw) as Partial<SheetCategoryCache>;
    return {
      income: Array.isArray(parsed.income) ? parsed.income : [],
      expense: Array.isArray(parsed.expense) ? parsed.expense : [],
      all: Array.isArray(parsed.all) ? parsed.all : [],
      syncedAt: typeof parsed.syncedAt === 'string' ? parsed.syncedAt : undefined,
    };
  } catch {
    return { income: [], expense: [], all: [] };
  }
}

export function convertToKhrAmount(
  rawAmount: number,
  curr: 'KHR' | 'USD',
  exchangeRate: number
): number {
  const val = Number(rawAmount) || 0;
  return curr === 'USD' ? Math.round(val * exchangeRate) : Math.round(val);
}

export function computeDivisionStats(
  activeScopedEntries: AccountingEntry[],
  divisionLabels: Record<AccountingDivisionId, string>,
  exchangeRate: number
): DivisionStatsSummary {
  const base: Record<AccountingDivisionId, DivisionStatItem> = {
    div1: {
      id: 'div1',
      label: divisionLabels.div1,
      incomeKhr: 0,
      actualCashKhr: 0,
      qrIncomeKhr: 0,
      hasIncomeVerification: false,
      expenseKhr: 0,
      netKhr: 0,
      incomeCount: 0,
      expenseCount: 0,
    },
    div2: {
      id: 'div2',
      label: divisionLabels.div2,
      incomeKhr: 0,
      actualCashKhr: 0,
      qrIncomeKhr: 0,
      hasIncomeVerification: false,
      expenseKhr: 0,
      netKhr: 0,
      incomeCount: 0,
      expenseCount: 0,
    },
    div3: {
      id: 'div3',
      label: divisionLabels.div3,
      incomeKhr: 0,
      actualCashKhr: 0,
      qrIncomeKhr: 0,
      hasIncomeVerification: false,
      expenseKhr: 0,
      netKhr: 0,
      incomeCount: 0,
      expenseCount: 0,
    },
  };

  for (const e of activeScopedEntries) {
    const divId = resolveEntryDivision(e);
    const khrVal = convertToKhrAmount(e.amount, e.currency, exchangeRate);
    if (e.type === 'income') {
      base[divId].incomeKhr += khrVal;
      base[divId].incomeCount += 1;
      const qrKhr = Math.max(0, Math.round(Number(e.qr_amount) || 0));
      base[divId].qrIncomeKhr += qrKhr;
      if (e.actual_cash_amount != null || qrKhr > 0) {
        base[divId].hasIncomeVerification = true;
        const cashVal = Math.max(0, Number(e.actual_cash_amount) || 0);
        base[divId].actualCashKhr += convertToKhrAmount(cashVal, e.currency, exchangeRate);
      }
    } else {
      base[divId].expenseKhr += khrVal;
      base[divId].expenseCount += 1;
    }
  }

  for (const id of DIVISION_ORDER) {
    base[id].netKhr = base[id].incomeKhr - base[id].expenseKhr;
  }

  const totalIncomeKhr = base.div1.incomeKhr + base.div2.incomeKhr + base.div3.incomeKhr;
  const totalActualCashKhr =
    base.div1.actualCashKhr + base.div2.actualCashKhr + base.div3.actualCashKhr;
  const totalQrIncomeKhr =
    base.div1.qrIncomeKhr + base.div2.qrIncomeKhr + base.div3.qrIncomeKhr;
  const hasIncomeVerification =
    base.div1.hasIncomeVerification ||
    base.div2.hasIncomeVerification ||
    base.div3.hasIncomeVerification;
  const totalVerification = evaluateIncomeVerification({
    totalIncomeKhr,
    actualCashKhr: totalActualCashKhr,
    qrKhr: totalQrIncomeKhr,
    hasBreakdown: hasIncomeVerification,
  });
  const totalExpenseKhr =
    base.div1.expenseKhr + base.div2.expenseKhr + base.div3.expenseKhr;
  const totalNetKhr = totalIncomeKhr - totalExpenseKhr;
  const totalIncomeCount =
    base.div1.incomeCount + base.div2.incomeCount + base.div3.incomeCount;
  const totalExpenseCount =
    base.div1.expenseCount + base.div2.expenseCount + base.div3.expenseCount;

  return {
    byDivision: DIVISION_ORDER.map((id) => base[id]),
    totalIncomeKhr,
    totalActualCashKhr,
    totalQrIncomeKhr,
    hasIncomeVerification,
    totalVerification,
    totalExpenseKhr,
    totalNetKhr,
    totalIncomeCount,
    totalExpenseCount,
  };
}

export function buildAccountingExcelRows(params: {
  filteredEntries: AccountingEntry[];
  divisionLabels: Record<AccountingDivisionId, string>;
  divisionFilter: 'all' | AccountingDivisionId;
  typeFilter: 'all' | 'income' | 'expense';
  activePeriodLabel: string;
  exchangeRate: number;
}): Record<string, string | number>[] {
  const {
    filteredEntries,
    divisionLabels,
    divisionFilter,
    typeFilter,
    activePeriodLabel,
    exchangeRate,
  } = params;

  let totalIncomeKhr = 0;
  let totalExpenseKhr = 0;
  let totalCashKhr = 0;
  let totalQrKhr = 0;

  const data: Record<string, string | number>[] = filteredEntries.map((e) => {
    const divId = resolveEntryDivision(e);
    const khrEquivalent = convertToKhrAmount(e.amount, e.currency, exchangeRate);
    const isIncome = e.type === 'income';
    const qrKhr = isIncome ? Math.max(0, Math.round(Number(e.qr_amount) || 0)) : 0;
    const hasBreakdown = isIncome && (e.actual_cash_amount != null || qrKhr > 0);
    const cashVal = hasBreakdown ? Math.max(0, Number(e.actual_cash_amount) || 0) : 0;
    const cashKhr = hasBreakdown ? convertToKhrAmount(cashVal, e.currency, exchangeRate) : 0;
    const ver = isIncome
      ? evaluateIncomeVerification({
          totalIncomeKhr: khrEquivalent,
          actualCashKhr: cashKhr,
          qrKhr,
          hasBreakdown,
        })
      : null;

    if (e.status === 'Active') {
      if (isIncome) {
        totalIncomeKhr += khrEquivalent;
        if (hasBreakdown) {
          totalCashKhr += cashKhr;
          totalQrKhr += qrKhr;
        }
      } else {
        totalExpenseKhr += khrEquivalent;
      }
    }

    return {
      'កូដសម្គាល់': e.entry_id,
      'ផ្នែក (Division)': divisionLabels[divId],
      'ប្រភេទ': isIncome ? 'ចំណូល' : 'ចំណាយ',
      'កាលបរិច្ឆេទ': e.date,
      'ប្រភេទ / ចំណាត់ថ្នាក់': e.category,
      'ចំនួនដើម': e.amount,
      'រូបិយប័ណ្ណ': e.currency,
      'ចំណូល (KHR)': isIncome ? khrEquivalent : 0,
      'ចំណាយ (KHR)': isIncome ? 0 : khrEquivalent,
      'ប្រាក់ជាក់ស្តែង (KHR)': hasBreakdown ? cashKhr : 0,
      'ប្រាក់ត្រូវបាញ់ QR (KHR ៛)': hasBreakdown ? qrKhr : 0,
      'លទ្ធផលផ្ទៀងផ្ទាត់': ver ? ver.label : '—',
      'ការពិពណ៌នា': e.description,
      'បង្កើតដោយ': e.created_by,
      'ស្ថានភាព': e.status === 'Active' ? 'ត្រឹមត្រូវ' : e.status,
    };
  });

  if (data.length > 0) {
    const netKhr = totalIncomeKhr - totalExpenseKhr;
    data.push({
      'កូដសម្គាល់': 'សរុប (TOTAL)',
      'ផ្នែក (Division)':
        divisionFilter === 'all' ? 'ផ្នែកទាំងអស់' : divisionLabels[divisionFilter],
      'ប្រភេទ':
        typeFilter === 'all' ? 'ទាំងអស់' : typeFilter === 'income' ? 'ចំណូល' : 'ចំណាយ',
      'កាលបរិច្ឆេទ': activePeriodLabel,
      'ប្រភេទ / ចំណាត់ថ្នាក់': '',
      'ចំនួនដើម': '',
      'រូបិយប័ណ្ណ': 'KHR',
      'ចំណូល (KHR)': totalIncomeKhr,
      'ចំណាយ (KHR)': totalExpenseKhr,
      'ប្រាក់ជាក់ស្តែង (KHR)': totalCashKhr,
      'ប្រាក់ត្រូវបាញ់ QR (KHR ៛)': totalQrKhr,
      'លទ្ធផលផ្ទៀងផ្ទាត់': `សុទ្ធ ${netKhr < 0 ? '-' : ''}${Math.abs(netKhr).toLocaleString('en-US')} ៛`,
      'ការពិពណ៌នា': '',
      'បង្កើតដោយ': '',
      'ស្ថានភាព': '',
    });
  }

  return data;
}
