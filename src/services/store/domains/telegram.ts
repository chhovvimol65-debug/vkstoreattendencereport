import type { AccountingDivisionId } from '../../../types';
import { getOrCreateDeviceId } from '../../../utils/helpers';
import {
  buildAccountingDailyReportData,
  buildDailyAccountingTelegramMessage,
} from '../../accountingReport';
import {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
  sendTelegramDocument,
  sendTelegramNotification,
  type TelegramNotifyPurpose,
} from '../../telegram';
import type { StoreContext } from '../internalTypes';

export async function dispatchTelegramViaServer(
  ctx: StoreContext,
  params: {
    botType?: 'attendance' | 'accounting';
    purpose?: TelegramNotifyPurpose;
    message: string;
    chatId?: string;
    token?: string;
  }
): Promise<{ success: boolean; message: string }> {
  const actor = ctx.state.currentUser?.employee;
  const deviceId = getOrCreateDeviceId();
  let proxyStatus: number | null = null;
  let proxyErrorDetail = '';
  try {
    const response = await fetch('/api/telegram/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...ctx.getAuthHeaders(),
      },
      body: JSON.stringify({
        botType: params.botType || 'attendance',
        purpose: params.purpose,
        message: params.message,
        chatId: params.chatId,
        token: params.token,
        actorEmpId: actor?.emp_id,
        actorDeviceId: deviceId,
      }),
    });
    proxyStatus = response.status;
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await response.json()) as { success?: boolean; message?: string };
      return {
        success: Boolean(payload.success),
        message:
          payload.message ||
          (response.ok
            ? 'បានផ្ញើសារជូនដំណឹងតាម Telegram ដោយជោគជ័យ!'
            : `បរាជ័យក្នុងការផ្ញើ Telegram (HTTP ${response.status})`),
      };
    }
    proxyErrorDetail = `Non-JSON response (${contentType || 'unknown'})`;
  } catch (err: unknown) {
    proxyErrorDetail = err instanceof Error ? err.message : 'Network error';
  }

  const fallbackToken = (
    params.token ??
    (params.botType === 'accounting'
      ? ctx.state.settings.Accounting_Telegram_Bot_Token
      : ctx.state.settings.Telegram_Bot_Token) ??
    ''
  ).trim();
  const fallbackChatId = (
    params.chatId ??
    (params.botType === 'accounting'
      ? ctx.state.settings.Accounting_Telegram_Chat_ID
      : ctx.state.settings.Telegram_Chat_ID) ??
    ''
  ).trim();
  if (fallbackToken && fallbackChatId) {
    return sendTelegramNotification(fallbackToken, fallbackChatId, params.message);
  }
  const reasonTag =
    proxyStatus !== null
      ? `HTTP ${proxyStatus}${proxyErrorDetail ? ` · ${proxyErrorDetail}` : ''}`
      : proxyErrorDetail || 'Network unreachable';
  return {
    success: false,
    message: `មិនអាចតភ្ជាប់ទៅ Telegram Proxy របស់ Server បានទេ (${reasonTag})។ សូមពិនិត្យ Route /api/telegram/notify និង SUPABASE_SERVICE_ROLE_KEY លើ Vercel។`,
  };
}

export async function sendDailyAttendanceReportNow(
  ctx: StoreContext,
  overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }
): Promise<{ success: boolean; message: string; sentDate: string }> {
  const token = (overrides?.token ?? ctx.state.settings.Telegram_Bot_Token ?? '').trim();
  const chatId = (overrides?.chatId ?? ctx.state.settings.Telegram_Chat_ID ?? '').trim();
  const storeName = (overrides?.storeName ?? ctx.state.settings.Store_Name ?? 'VK Store').trim();
  const clock = getPhnomPenhDateAndTime();

  if (!token && chatId) {
    try {
      const res = await fetch('/api/telegram/daily-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...ctx.getAuthHeaders(),
        },
        body: JSON.stringify({
          chatId,
          storeName,
          isManual: overrides?.isManual ?? true,
          actorEmpId: ctx.state.currentUser?.employee?.emp_id,
          actorDeviceId: getOrCreateDeviceId(),
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        sentDate?: string;
      };
      return {
        success: Boolean(data.success),
        message:
          data.message ||
          (res.ok ? 'បានផ្ញើរបាយការណ៍ប្រចាំថ្ងៃរួចរាល់!' : 'បរាជ័យក្នុងការផ្ញើរបាយការណ៍ប្រចាំថ្ងៃ'),
        sentDate: data.sentDate || clock.dateStr,
      };
    } catch {
      // Fall through to missing token message if server is unreachable
    }
  }

  if (!token || !chatId) {
    return {
      success: false,
      message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      sentDate: clock.dateStr,
    };
  }

  const reportInput = {
    storeName,
    dateStr: clock.dateStr,
    reportTimeStr: clock.displayTime,
    employees: ctx.state.employees,
    attendance: ctx.state.attendance,
    leaves: ctx.state.leaves,
    dayOffConfig: ctx.getDayOffConfig(),
    shiftConfig: ctx.getShiftConfig(),
    weeklySchedulesMap: ctx.getEmployeeWeeklySchedules(),
    isManual: overrides?.isManual ?? true,
  };

  const msg = buildDailyAttendanceSummaryMessage(reportInput);
  const msgRes = await sendTelegramNotification(token, chatId, msg);
  if (!msgRes.success) {
    return {
      success: false,
      message: msgRes.message,
      sentDate: clock.dateStr,
    };
  }

  let pdfBlob = overrides?.preRenderedPdfBlob;
  let pdfFilename = overrides?.preRenderedFilename || `Daily-Attendance-${clock.dateStr}.pdf`;

  if (!pdfBlob) {
    const execData = buildExecutiveDailyReportData(reportInput);
    const { generateBrowserExecutiveDailyPdf } = await import('../../dailyReportPdf');
    const rendered = await generateBrowserExecutiveDailyPdf(execData);
    pdfBlob = rendered.blob;
    pdfFilename = rendered.filename;
  }

  const caption = `\u{1F4CE} <b>របាយការណ៍វត្តមានប្រចាំថ្ងៃ (PDF)</b> · ${escapeTelegramHtml(storeName)} · ${clock.dateStr}`;
  const docRes = await sendTelegramDocument(token, chatId, pdfBlob, pdfFilename, caption);

  if (docRes.success) {
    ctx.addAudit(
      overrides?.isManual === false
        ? 'AUTO_DAILY_TELEGRAM_REPORT'
        : 'MANUAL_DAILY_TELEGRAM_REPORT',
      chatId,
      `បានផ្ញើរបាយការណ៍វត្តមានប្រចាំថ្ងៃ (សារ + PDF: ${pdfFilename})`
    );
  }

  return {
    success: docRes.success,
    message: docRes.success
      ? `បានផ្ញើសារសង្ខេប និង File PDF (${pdfFilename}) ចូលក្រុម Telegram ដោយជោគជ័យ!`
      : `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${docRes.message}`,
    sentDate: clock.dateStr,
  };
}

export async function checkAndRunScheduledDailyReport(ctx: StoreContext): Promise<void> {
  if (ctx.state.settings.Daily_Report_Enabled !== 'true') return;
  const token = (ctx.state.settings.Telegram_Bot_Token || '').trim();
  const chatId = (ctx.state.settings.Telegram_Chat_ID || '').trim();
  if (!token || !chatId) return;

  const scheduledTime = (ctx.state.settings.Daily_Report_Time || '18:00').trim();
  if (!/^\d{2}:\d{2}$/.test(scheduledTime)) return;

  const clock = getPhnomPenhDateAndTime();
  if (clock.timeHHMM < scheduledTime) return;
  if (ctx.state.settings.Daily_Report_Last_Sent_Date === clock.dateStr) return;
  if (ctx.state.dailyReportLockDate === clock.dateStr) return;

  ctx.state.dailyReportLockDate = clock.dateStr;
  try {
    const latestSettings = await ctx.refreshSettingsFromSupabase();
    if (
      latestSettings.Daily_Report_Enabled !== 'true' ||
      latestSettings.Daily_Report_Last_Sent_Date === clock.dateStr
    ) {
      return;
    }

    await ctx.syncFromSupabase();
    const res = await sendDailyAttendanceReportNow(ctx, { isManual: false });
    if (res.success) {
      ctx.updateSettings({ Daily_Report_Last_Sent_Date: clock.dateStr });
    }
  } finally {
    ctx.state.dailyReportLockDate = null;
  }
}

export async function sendDailyAccountingReportNow(
  ctx: StoreContext,
  overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    dateStr?: string;
    monthFilter?: string;
    fromDate?: string;
    toDate?: string;
    allTime?: boolean;
    divisionFilter?: 'all' | AccountingDivisionId;
    typeFilter?: 'all' | 'income' | 'expense';
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }
): Promise<{ success: boolean; message: string; sentDate: string }> {
  const token = (
    overrides?.token ??
    ctx.state.settings.Accounting_Telegram_Bot_Token ??
    ''
  ).trim();
  const chatId = (
    overrides?.chatId ??
    ctx.state.settings.Accounting_Telegram_Chat_ID ??
    ''
  ).trim();
  const storeName = (overrides?.storeName ?? ctx.state.settings.Store_Name ?? 'VK Store').trim();
  const clock = getPhnomPenhDateAndTime();
  const targetDate = (overrides?.dateStr || clock.dateStr).slice(0, 10);

  if (!token && chatId) {
    try {
      const res = await fetch('/api/telegram/accounting-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...ctx.getAuthHeaders(),
        },
        body: JSON.stringify({
          chatId,
          storeName,
          dateStr: targetDate,
          isManual: overrides?.isManual ?? true,
          entries: ctx.state.accounting,
          actorEmpId: ctx.state.currentUser?.employee?.emp_id,
          actorDeviceId: getOrCreateDeviceId(),
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        sentDate?: string;
      };
      return {
        success: Boolean(data.success),
        message:
          data.message ||
          (res.ok ? 'បានផ្ញើរបាយការណ៍គណនេយ្យរួចរាល់!' : 'បរាជ័យក្នុងការផ្ញើរបាយការណ៍គណនេយ្យ'),
        sentDate: data.sentDate || targetDate,
      };
    } catch {
      // Fall through if server unreachable
    }
  }

  if (!token || !chatId) {
    return {
      success: false,
      message: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
      sentDate: targetDate,
    };
  }

  const reportData = buildAccountingDailyReportData({
    storeName,
    dateStr: targetDate,
    reportTimeStr: clock.displayTime,
    exchangeRate: Math.max(1, Number(ctx.state.settings.Exchange_Rate) || 4000),
    divisionLabels: {
      div1: ctx.state.settings.Accounting_Div_1_Name || 'VK',
      div2: ctx.state.settings.Accounting_Div_2_Name || 'VK អាវ',
      div3: ctx.state.settings.Accounting_Div_3_Name || 'VK ឡាន',
    },
    entries: ctx.state.accounting,
    isManual: overrides?.isManual ?? true,
    generatedBy: ctx.state.currentUser?.employee?.name || 'System',
    divisionFilter: overrides?.divisionFilter,
    typeFilter: overrides?.typeFilter,
    monthFilter: overrides?.monthFilter,
    fromDate: overrides?.fromDate,
    toDate: overrides?.toDate,
    allTime: overrides?.allTime,
  });

  const msg = buildDailyAccountingTelegramMessage(reportData);
  const msgRes = await sendTelegramNotification(token, chatId, msg);
  if (!msgRes.success) {
    return {
      success: false,
      message: msgRes.message,
      sentDate: targetDate,
    };
  }

  let pdfBlob = overrides?.preRenderedPdfBlob;
  let pdfFilename = overrides?.preRenderedFilename || `Accounting-Report-${targetDate}.pdf`;
  if (!pdfBlob) {
    const { generateBrowserAccountingPdfBlob } = await import('../../accountingPdf');
    const rendered = await generateBrowserAccountingPdfBlob(reportData.pdfPayload);
    pdfBlob = rendered.blob;
    pdfFilename = rendered.filename || pdfFilename;
  }

  const captionScope =
    reportData.selectedDivision !== 'all'
      ? ` · ${escapeTelegramHtml(reportData.divisionLabels[reportData.selectedDivision])}`
      : '';
  const caption = `\u{1F4CE} <b>របាយការណ៍គណនេយ្យ${captionScope} (PDF)</b> · ${escapeTelegramHtml(storeName)} · ${escapeTelegramHtml(reportData.periodLabel)}`;
  const docRes = await sendTelegramDocument(
    token,
    chatId,
    pdfBlob,
    pdfFilename,
    caption
  );

  if (docRes.success) {
    ctx.addAudit(
      overrides?.isManual === false
        ? 'AUTO_ACCOUNTING_TELEGRAM_REPORT'
        : 'MANUAL_ACCOUNTING_TELEGRAM_REPORT',
      chatId,
      `បានផ្ញើរបាយការណ៍គណនេយ្យប្រចាំថ្ងៃ (សារ + PDF: ${pdfFilename})`
    );
  }

  return {
    success: docRes.success,
    message: docRes.success
      ? `បានផ្ញើសារសង្ខេប និង File PDF (${pdfFilename}) ទៅ Bot គណនេយ្យដោយជោគជ័យ!`
      : `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${docRes.message}`,
    sentDate: targetDate,
  };
}

export async function checkAndRunScheduledAccountingReport(ctx: StoreContext): Promise<void> {
  if (ctx.state.settings.Accounting_Daily_Report_Enabled !== 'true') return;
  const token = (ctx.state.settings.Accounting_Telegram_Bot_Token || '').trim();
  const chatId = (ctx.state.settings.Accounting_Telegram_Chat_ID || '').trim();
  if (!token || !chatId) return;

  const scheduledTime = (ctx.state.settings.Accounting_Daily_Report_Time || '18:00').trim();
  if (!/^\d{2}:\d{2}$/.test(scheduledTime)) return;

  const clock = getPhnomPenhDateAndTime();
  if (clock.timeHHMM < scheduledTime) return;
  if (ctx.state.settings.Accounting_Daily_Report_Last_Sent_Date === clock.dateStr) return;
  if (ctx.state.accountingReportLockDate === clock.dateStr) return;

  ctx.state.accountingReportLockDate = clock.dateStr;
  try {
    const latestSettings = await ctx.refreshSettingsFromSupabase();
    if (
      latestSettings.Accounting_Daily_Report_Enabled !== 'true' ||
      latestSettings.Accounting_Daily_Report_Last_Sent_Date === clock.dateStr
    ) {
      return;
    }

    await ctx.syncFromSupabase();
    const res = await sendDailyAccountingReportNow(ctx, { isManual: false });
    if (res.success) {
      ctx.updateSettings({ Accounting_Daily_Report_Last_Sent_Date: clock.dateStr });
    }
  } finally {
    ctx.state.accountingReportLockDate = null;
  }
}
