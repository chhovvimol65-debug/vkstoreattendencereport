import type {
  AccountingDivisionId,
  AccountingEntry,
} from '../types/index.ts';
import {
  escapeTelegramHtml,
  formatKhmerDateLabel,
} from './dailyReport.ts';
import { formatDateTime12h } from './shifts.ts';

export interface IncomeVerificationResult {
  totalIncomeKhr: number;
  actualCashKhr: number;
  qrKhr: number;
  combinedReceivedKhr: number;
  diffKhr: number;
  status: 'matched' | 'over' | 'short' | 'none';
  label: string;
}

export interface AccountingDivisionSummary {
  id: AccountingDivisionId;
  label: string;
  incomeKhr: number;
  actualCashKhr?: number;
  qrIncomeKhr?: number;
  hasIncomeVerification?: boolean;
  expenseKhr: number;
  netKhr: number;
  incomeCount: number;
  expenseCount: number;
}

export interface AccountingPdfPayload {
  storeName: string;
  generatedBy: string;
  exchangeRate: number;
  selectedDivision?: 'all' | AccountingDivisionId;
  selectedType?: 'all' | 'income' | 'expense';
  divisionFilterLabel: string;
  typeFilterLabel: string;
  monthFilterLabel: string;
  totalIncomeKhr: number;
  totalActualCashKhr?: number;
  totalQrIncomeKhr?: number;
  hasIncomeVerification?: boolean;
  totalExpenseKhr: number;
  totalNetKhr: number;
  divisions: AccountingDivisionSummary[];
  entries: AccountingEntry[];
  divisionLabels: Record<AccountingDivisionId, string>;
}

export interface AccountingDailyReportData {
  storeName: string;
  dateStr: string;
  monthStr: string;
  periodLabel: string;
  reportTimeStr: string;
  exchangeRate: number;
  isManual: boolean;
  selectedDivision: 'all' | AccountingDivisionId;
  selectedType: 'all' | 'income' | 'expense';
  divisionLabels: Record<AccountingDivisionId, string>;
  divisions: AccountingDivisionSummary[];
  totalIncomeKhr: number;
  totalActualCashKhr: number;
  totalQrIncomeKhr: number;
  hasIncomeVerification: boolean;
  verification: IncomeVerificationResult;
  totalExpenseKhr: number;
  totalNetKhr: number;
  totalIncomeCount: number;
  totalExpenseCount: number;
  mtdIncomeKhr: number;
  mtdExpenseKhr: number;
  mtdNetKhr: number;
  dayEntries: AccountingEntry[];
  pdfPayload: AccountingPdfPayload;
}

export const DEFAULT_ACCOUNTING_DIV_LABELS: Record<AccountingDivisionId, string> = {
  div1: 'VK',
  div2: 'VK អាវ',
  div3: 'VK ឡាន',
};

const DIVISION_ORDER: AccountingDivisionId[] = ['div1', 'div2', 'div3'];

export function resolveAccountingDivision(entry: AccountingEntry): AccountingDivisionId {
  if (entry.division === 'div2' || entry.division === 'div3') return entry.division;
  return 'div1';
}

export function toKhrAmount(
  rawAmount: number,
  currency: 'KHR' | 'USD',
  exchangeRate: number
): number {
  const val = Number(rawAmount) || 0;
  const rate = Math.max(1, Number(exchangeRate) || 4000);
  return currency === 'USD' ? Math.round(val * rate) : Math.round(val);
}

export function formatAccountingKhr(amountKhr: number): string {
  return `${Math.round(Number(amountKhr) || 0).toLocaleString('en-US')} ៛`;
}

export function evaluateIncomeVerification(params: {
  totalIncomeKhr: number;
  actualCashKhr: number;
  qrKhr: number;
  hasBreakdown?: boolean;
}): IncomeVerificationResult {
  const totalIncomeKhr = Math.round(Number(params.totalIncomeKhr) || 0);
  const actualCashKhr = Math.max(0, Math.round(Number(params.actualCashKhr) || 0));
  const qrKhr = Math.max(0, Math.round(Number(params.qrKhr) || 0));
  const combinedReceivedKhr = actualCashKhr + qrKhr;
  const diffKhr = combinedReceivedKhr - totalIncomeKhr;

  if (totalIncomeKhr <= 0 || params.hasBreakdown === false) {
    return {
      totalIncomeKhr,
      actualCashKhr,
      qrKhr,
      combinedReceivedKhr,
      diffKhr,
      status: 'none',
      label: params.hasBreakdown === false ? 'មិនទាន់កត់ត្រា' : 'មិនទាន់មានទិន្នន័យ',
    };
  }

  if (diffKhr === 0) {
    return {
      totalIncomeKhr,
      actualCashKhr,
      qrKhr,
      combinedReceivedKhr,
      diffKhr: 0,
      status: 'matched',
      label: 'ត្រឹមត្រូវ',
    };
  }

  if (diffKhr > 0) {
    return {
      totalIncomeKhr,
      actualCashKhr,
      qrKhr,
      combinedReceivedKhr,
      diffKhr,
      status: 'over',
      label: `លើស +${formatAccountingKhr(diffKhr)}`,
    };
  }

  return {
    totalIncomeKhr,
    actualCashKhr,
    qrKhr,
    combinedReceivedKhr,
    diffKhr,
    status: 'short',
    label: `ខ្វះ -${formatAccountingKhr(Math.abs(diffKhr))}`,
  };
}

export function formatAccountingUsdFromKhr(
  amountKhr: number,
  exchangeRate: number
): string {
  const rate = Math.max(1, Number(exchangeRate) || 4000);
  const usd = (Number(amountKhr) || 0) / rate;
  return `$${usd.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatAccountingNativeAmount(
  amount: number,
  currency: 'KHR' | 'USD'
): string {
  const val = Number(amount) || 0;
  if (currency === 'USD') {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return formatAccountingKhr(val);
}

export function buildAccountingDailyReportData(params: {
  storeName: string;
  dateStr: string;
  reportTimeStr: string;
  exchangeRate: number;
  divisionLabels?: Partial<Record<AccountingDivisionId, string>>;
  entries: AccountingEntry[];
  isManual: boolean;
  generatedBy?: string;
  divisionFilter?: 'all' | AccountingDivisionId;
  typeFilter?: 'all' | 'income' | 'expense';
  monthFilter?: string;
  fromDate?: string;
  toDate?: string;
  allTime?: boolean;
}): AccountingDailyReportData {
  const exchangeRate = Math.max(1, Number(params.exchangeRate) || 4000);
  const dateStr = (params.dateStr || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const selectedDivision: 'all' | AccountingDivisionId = params.divisionFilter || 'all';
  const selectedType: 'all' | 'income' | 'expense' = params.typeFilter || 'all';
  const fromDate = (params.fromDate || '').trim().slice(0, 10);
  const toDate = (params.toDate || '').trim().slice(0, 10);
  const monthFilter = (params.monthFilter || '').trim().slice(0, 7);
  const monthStr = monthFilter || (toDate || fromDate || dateStr).slice(0, 7);

  const divisionLabels: Record<AccountingDivisionId, string> = {
    div1: params.divisionLabels?.div1?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div1,
    div2: params.divisionLabels?.div2?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div2,
    div3: params.divisionLabels?.div3?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div3,
  };

  let periodLabel = `${formatKhmerDateLabel(dateStr)} (${dateStr})`;
  let pdfPeriodLabel = `ថ្ងៃ ${dateStr}`;
  let periodEntries = params.entries;

  if (fromDate || toDate) {
    periodEntries = params.entries.filter((e) => {
      const d = (e.date || '').slice(0, 10);
      if (!d) return false;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
    const rangeText =
      fromDate && toDate
        ? `${fromDate} → ${toDate}`
        : fromDate
          ? `ចាប់ពី ${fromDate}`
          : `ដល់ ${toDate}`;
    periodLabel = rangeText;
    pdfPeriodLabel = rangeText;
  } else if (monthFilter) {
    periodEntries = params.entries.filter((e) => (e.date || '').startsWith(monthFilter));
    periodLabel = `ខែ ${monthFilter}`;
    pdfPeriodLabel = `ខែ ${monthFilter}`;
  } else if (params.allTime) {
    periodEntries = params.entries;
    periodLabel = 'គ្រប់ពេល';
    pdfPeriodLabel = 'គ្រប់ពេល';
  } else {
    periodEntries = params.entries.filter((e) => (e.date || '').slice(0, 10) === dateStr);
  }

  const dayEntries = periodEntries.filter((e) => {
    if (selectedDivision !== 'all' && resolveAccountingDivision(e) !== selectedDivision) {
      return false;
    }
    if (selectedType !== 'all' && e.type !== selectedType) {
      return false;
    }
    return true;
  });

  const divStats: Record<AccountingDivisionId, AccountingDivisionSummary> = {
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

  for (const e of dayEntries) {
    if (e.status !== 'Active') continue;
    const divId = resolveAccountingDivision(e);
    const khrVal = toKhrAmount(e.amount, e.currency, exchangeRate);
    if (e.type === 'income') {
      divStats[divId].incomeKhr += khrVal;
      divStats[divId].incomeCount += 1;
      const qrKhr = Math.max(0, Math.round(Number(e.qr_amount) || 0));
      divStats[divId].qrIncomeKhr = (divStats[divId].qrIncomeKhr || 0) + qrKhr;
      if (e.actual_cash_amount != null || qrKhr > 0) {
        divStats[divId].hasIncomeVerification = true;
        const cashVal = Math.max(0, Number(e.actual_cash_amount) || 0);
        divStats[divId].actualCashKhr =
          (divStats[divId].actualCashKhr || 0) + toKhrAmount(cashVal, e.currency, exchangeRate);
      }
    } else {
      divStats[divId].expenseKhr += khrVal;
      divStats[divId].expenseCount += 1;
    }
  }

  for (const id of DIVISION_ORDER) {
    divStats[id].netKhr = divStats[id].incomeKhr - divStats[id].expenseKhr;
  }

  const visibleDivisions =
    selectedDivision === 'all'
      ? DIVISION_ORDER.map((id) => divStats[id])
      : [divStats[selectedDivision]];
  const totalIncomeKhr = visibleDivisions.reduce((s, d) => s + d.incomeKhr, 0);
  const totalActualCashKhr = visibleDivisions.reduce((s, d) => s + (d.actualCashKhr || 0), 0);
  const totalQrIncomeKhr = visibleDivisions.reduce((s, d) => s + (d.qrIncomeKhr || 0), 0);
  const hasIncomeVerification = visibleDivisions.some((d) => Boolean(d.hasIncomeVerification));
  const verification = evaluateIncomeVerification({
    totalIncomeKhr,
    actualCashKhr: totalActualCashKhr,
    qrKhr: totalQrIncomeKhr,
    hasBreakdown: hasIncomeVerification,
  });
  const totalExpenseKhr = visibleDivisions.reduce((s, d) => s + d.expenseKhr, 0);
  const totalNetKhr = totalIncomeKhr - totalExpenseKhr;
  const totalIncomeCount = visibleDivisions.reduce((s, d) => s + d.incomeCount, 0);
  const totalExpenseCount = visibleDivisions.reduce((s, d) => s + d.expenseCount, 0);

  // Month-to-date cumulative active entries (respecting division/type filter when narrowed)
  let mtdIncomeKhr = 0;
  let mtdExpenseKhr = 0;
  for (const e of params.entries) {
    if (e.status !== 'Active') continue;
    if (!(e.date || '').startsWith(monthStr)) continue;
    if (selectedDivision !== 'all' && resolveAccountingDivision(e) !== selectedDivision) continue;
    if (selectedType !== 'all' && e.type !== selectedType) continue;
    const khrVal = toKhrAmount(e.amount, e.currency, exchangeRate);
    if (e.type === 'income') mtdIncomeKhr += khrVal;
    else mtdExpenseKhr += khrVal;
  }
  const mtdNetKhr = mtdIncomeKhr - mtdExpenseKhr;

  const divisionFilterLabel =
    selectedDivision === 'all' ? 'ផ្នែកទាំងអស់' : divisionLabels[selectedDivision];
  const typeFilterLabel =
    selectedType === 'all' ? 'ទាំងអស់' : selectedType === 'income' ? 'ចំណូល' : 'ចំណាយ';

  const pdfPayload: AccountingPdfPayload = {
    storeName: params.storeName || 'VK Store Phnom Penh',
    generatedBy: params.generatedBy || (params.isManual ? 'Manual Trigger' : 'Auto Daily Bot'),
    exchangeRate,
    selectedDivision,
    selectedType,
    divisionFilterLabel,
    typeFilterLabel,
    monthFilterLabel: pdfPeriodLabel,
    totalIncomeKhr,
    totalActualCashKhr,
    totalQrIncomeKhr,
    hasIncomeVerification,
    totalExpenseKhr,
    totalNetKhr,
    divisions: visibleDivisions,
    entries: dayEntries,
    divisionLabels,
  };

  return {
    storeName: params.storeName || 'VK Store Phnom Penh',
    dateStr,
    monthStr,
    periodLabel,
    reportTimeStr: params.reportTimeStr,
    exchangeRate,
    isManual: params.isManual,
    selectedDivision,
    selectedType,
    divisionLabels,
    divisions: visibleDivisions,
    totalIncomeKhr,
    totalActualCashKhr,
    totalQrIncomeKhr,
    hasIncomeVerification,
    verification,
    totalExpenseKhr,
    totalNetKhr,
    totalIncomeCount,
    totalExpenseCount,
    mtdIncomeKhr,
    mtdExpenseKhr,
    mtdNetKhr,
    dayEntries,
    pdfPayload,
  };
}

export function buildDailyAccountingTelegramMessage(
  data: AccountingDailyReportData
): string {
  const modeBadge = data.isManual ? 'ផ្ញើដោយដៃ' : 'ស្វ័យប្រវត្តិប្រចាំថ្ងៃ';
  const netSign = data.totalNetKhr < 0 ? '-' : '';
  const mtdSign = data.mtdNetKhr < 0 ? '-' : '';
  const selectedDivisionId: AccountingDivisionId | null =
    data.selectedDivision && data.selectedDivision !== 'all' ? data.selectedDivision : null;
  const scopeLabel = selectedDivisionId
    ? `ផ្នែក ${data.divisionLabels[selectedDivisionId]}`
    : 'ទាំង ៣ ផ្នែក';
  const typeBadge =
    data.selectedType === 'income'
      ? ' · តែចំណូល'
      : data.selectedType === 'expense'
        ? ' · តែចំណាយ'
        : '';

  const divLines = data.divisions
    .map((d, idx) => {
      const dNetSign = d.netKhr < 0 ? '-' : '';
      const dVer = evaluateIncomeVerification({
        totalIncomeKhr: d.incomeKhr,
        actualCashKhr: d.actualCashKhr || 0,
        qrKhr: d.qrIncomeKhr || 0,
        hasBreakdown: Boolean(d.hasIncomeVerification),
      });
      const verBadge =
        dVer.status === 'matched'
          ? `✅ ${dVer.label}`
          : dVer.status === 'over' || dVer.status === 'short'
            ? `⚠️ ${dVer.label}`
            : dVer.label;
      const breakdownLines = d.hasIncomeVerification
        ? `\n   • ប្រាក់ជាក់ស្តែង: <code>${formatAccountingKhr(d.actualCashKhr || 0)}</code>` +
          `\n   • ប្រាក់ត្រូវបាញ់ QR (KHR): <code>${formatAccountingKhr(d.qrIncomeKhr || 0)}</code>` +
          `\n   • ផ្ទៀងផ្ទាត់: <b>${escapeTelegramHtml(verBadge)}</b>`
        : '';
      return (
        `<b>${idx + 1}. ${escapeTelegramHtml(d.label)}</b>\n` +
        `   • ចំណូលសរុប (${d.incomeCount}): <code>+${formatAccountingKhr(d.incomeKhr)}</code>` +
        `${breakdownLines}\n` +
        `   • ចំណាយ (${d.expenseCount}): <code>-${formatAccountingKhr(d.expenseKhr)}</code>\n` +
        `   • សុទ្ធ (Net): <b>${dNetSign}${formatAccountingKhr(Math.abs(d.netKhr))}</b>`
      );
    })
    .join('\n');

  const totalVerBadge =
    data.verification.status === 'matched'
      ? `✅ ${data.verification.label}`
      : data.verification.status === 'over' || data.verification.status === 'short'
        ? `⚠️ ${data.verification.label}`
        : data.verification.label;

  const totalBreakdownLines = data.hasIncomeVerification
    ? `💵 <b>ប្រាក់ជាក់ស្តែង:</b> <code>${formatAccountingKhr(data.totalActualCashKhr)}</code>\n` +
      `📲 <b>ប្រាក់ត្រូវបាញ់ QR (KHR ៛):</b> <code>${formatAccountingKhr(data.totalQrIncomeKhr)}</code>\n` +
      `🔎 <b>លទ្ធផលផ្ទៀងផ្ទាត់:</b> <b>${escapeTelegramHtml(totalVerBadge)}</b>\n`
    : '';

  const showIncomeLine = data.selectedType !== 'expense';
  const showExpenseLine = data.selectedType !== 'income';

  const summaryBlock =
    `📊 <b>សរុប${escapeTelegramHtml(scopeLabel)}${escapeTelegramHtml(typeBadge)}</b>\n` +
    (showIncomeLine
      ? `📈 <b>ចំណូលសរុប (${data.totalIncomeCount}):</b> <code>+${formatAccountingKhr(data.totalIncomeKhr)}</code> (≈ ${formatAccountingUsdFromKhr(data.totalIncomeKhr, data.exchangeRate)})\n` +
        totalBreakdownLines
      : '') +
    (showExpenseLine
      ? `📉 <b>ចំណាយ (${data.totalExpenseCount}):</b> <code>-${formatAccountingKhr(data.totalExpenseKhr)}</code> (≈ ${formatAccountingUsdFromKhr(data.totalExpenseKhr, data.exchangeRate)})\n`
      : '') +
    `🏦 <b>សមតុល្យសុទ្ធ:</b> <b>${netSign}${formatAccountingKhr(Math.abs(data.totalNetKhr))}</b> (≈ ${netSign}${formatAccountingUsdFromKhr(Math.abs(data.totalNetKhr), data.exchangeRate)})\n\n`;

  const divisionBreakdownSection = selectedDivisionId
    ? ''
    : `🏬 <b>លម្អិតតាមផ្នែកទាំង ៣</b>\n${divLines}\n\n`;

  return (
    `💰 <b>របាយការណ៍គណនេយ្យ${selectedDivisionId ? ` · ${escapeTelegramHtml(data.divisionLabels[selectedDivisionId])}` : 'ប្រចាំថ្ងៃ'}</b> (${modeBadge})\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${escapeTelegramHtml(data.storeName)}\n` +
    `📅 <b>រយៈពេល:</b> ${escapeTelegramHtml(data.periodLabel)}\n` +
    `⏰ <b>ម៉ោងរបាយការណ៍:</b> ${escapeTelegramHtml(data.reportTimeStr)} (GMT+7) · 1$ = ${data.exchangeRate.toLocaleString('en-US')}៛\n\n` +
    summaryBlock +
    divisionBreakdownSection +
    `🗓️ <b>សរុបប្រចាំខែ (${data.monthStr}${selectedDivisionId ? ` · ${escapeTelegramHtml(data.divisionLabels[selectedDivisionId])}` : ''}):</b> ចំណូល +${formatAccountingKhr(data.mtdIncomeKhr)} | ចំណាយ -${formatAccountingKhr(data.mtdExpenseKhr)} | សុទ្ធ <b>${mtdSign}${formatAccountingKhr(Math.abs(data.mtdNetKhr))}</b>`
  );
}

export function buildTestAccountingTelegramMessage(storeName: string): string {
  return (
    `💰 <b>តេស្តប្រព័ន្ធ Telegram Bot គណនេយ្យ</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${escapeTelegramHtml(storeName || 'VK Store Phnom Penh')}\n` +
    `✅ ការភ្ជាប់ Bot គណនេយ្យដំណើរការបានយ៉ាងត្រឹមត្រូវ!\n` +
    `⏰ <b>ពេលវេលា:</b> ${escapeTelegramHtml(formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' }))}`
  );
}
