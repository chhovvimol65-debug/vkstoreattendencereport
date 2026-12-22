/**
 * Telegram notification service
 */
import {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
} from './dailyReport';
import { formatDateTime12h } from './shifts';

export {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
};

export type TelegramNotifyPurpose =
  | 'attendance'
  | 'payslip_rejected'
  | 'dayoff_preference'
  | 'dayoff_swap'
  | 'payroll_alert'
  | 'admin_test'
  | 'admin_alert';

export interface TelegramResult {
  success: boolean;
  message: string;
}

export async function sendTelegramNotification(
  token: string,
  chatId: string,
  message: string
): Promise<TelegramResult> {
  const cleanToken = token.trim();
  const cleanChatId = chatId.trim();

  if (!cleanToken || !cleanChatId) {
    return {
      success: false,
      message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID នៅក្នុងការកំណត់ (Settings)',
    };
  }

  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendMessage`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: message,
        parse_mode: 'HTML',
      }),
    });

    const data = await response.json();
    if (data.ok) {
      return {
        success: true,
        message: 'បានផ្ញើសារជូនដំណឹងតាម Telegram ដោយជោគជ័យ!',
      };
    } else {
      return {
        success: false,
        message: `Telegram Error: ${data.description || 'បរាជ័យក្នុងការផ្ញើសារ'}`,
      };
    }
  } catch (error: unknown) {
    const err = error as Error;
    return {
      success: false,
      message: `Telegram Network Error: ${err.message || 'មិនអាចភ្ជាប់ទៅកាន់ Telegram Server បានទេ'}`,
    };
  }
}

export async function sendTelegramDocument(
  token: string,
  chatId: string,
  fileBlob: Blob,
  filename: string,
  caption?: string
): Promise<TelegramResult> {
  const cleanToken = token.trim();
  const cleanChatId = chatId.trim();

  if (!cleanToken || !cleanChatId) {
    return {
      success: false,
      message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID នៅក្នុងការកំណត់ (Settings)',
    };
  }

  try {
    const formData = new FormData();
    formData.append('chat_id', cleanChatId);
    if (caption) {
      formData.append('caption', caption);
      formData.append('parse_mode', 'HTML');
    }
    formData.append('document', fileBlob, filename);

    const url = `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendDocument`;
    const response = await fetch(url, {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();
    if (data.ok) {
      return {
        success: true,
        message: 'បានផ្ញើ File PDF តាម Telegram ដោយជោគជ័យ!',
      };
    } else {
      return {
        success: false,
        message: `Telegram PDF Error: ${data.description || 'បរាជ័យក្នុងការផ្ញើ File PDF'}`,
      };
    }
  } catch (error: unknown) {
    const err = error as Error;
    return {
      success: false,
      message: `Telegram Network Error: ${err.message || 'មិនអាចផ្ញើ File PDF ទៅកាន់ Telegram Server បានទេ'}`,
    };
  }
}

export function buildAttendanceTelegramMessage(
  type: 'checkin' | 'checkout',
  storeName: string,
  empName: string,
  empId: string,
  dateStr: string,
  timeStr: string,
  locationInfo?: string
): string {
  const safeStore = escapeTelegramHtml(storeName || 'VK Store');
  const safeName = escapeTelegramHtml(empName);
  const safeId = escapeTelegramHtml(empId);
  const safeDate = escapeTelegramHtml(dateStr);
  const safeTime = escapeTelegramHtml(timeStr);
  const safeLocation = escapeTelegramHtml(locationInfo || 'GPS Verified');

  if (type === 'checkin') {
    return `🟢 <b>កត់ត្រាវត្តមានចូល (CHECK-IN)</b>\n\n` +
      `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}\n` +
      `👤 <b>បុគ្គលិក:</b> ${safeName} (ID: ${safeId})\n` +
      `📅 <b>កាលបរិច្ឆេទ:</b> ${safeDate}\n` +
      `⏰ <b>ម៉ោងចូល:</b> ${safeTime}\n` +
      `📍 <b>ទីតាំង:</b> ${safeLocation}`;
  } else {
    return `🔴 <b>កត់ត្រាម៉ោងចេញ (CHECK-OUT)</b>\n\n` +
      `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}\n` +
      `👤 <b>បុគ្គលិក:</b> ${safeName} (ID: ${safeId})\n` +
      `📅 <b>កាលបរិច្ឆេទ:</b> ${safeDate}\n` +
      `⏰ <b>ម៉ោងចេញ:</b> ${safeTime}\n` +
      `📍 <b>ទីតាំង:</b> ${safeLocation}`;
  }
}

export function buildTestTelegramMessage(storeName: string): string {
  return `🔔 <b>តេស្តប្រព័ន្ធជូនដំណឹង (Smart Attendance)</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${escapeTelegramHtml(storeName || 'VK Store')}\n` +
    `✅ ការភ្ជាប់ជាមួយ Telegram Bot ដំណើរការបានយ៉ាងត្រឹមត្រូវ!\n` +
    `⏰ <b>ពេលវេលា:</b> ${escapeTelegramHtml(formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' }))}`;
}

export function buildPayslipRejectedTelegramMessage(
  storeName: string,
  empName: string,
  empId: string,
  monthYear: string,
  netSalaryText: string,
  reason: string
): string {
  return `⚠️ <b>បុគ្គលិកបានបដិសេធ Pay Slip (PAYSLIP REJECTED)</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${escapeTelegramHtml(storeName || 'VK Store')}\n` +
    `👤 <b>បុគ្គលិក:</b> ${escapeTelegramHtml(empName)} (ID: ${escapeTelegramHtml(empId)})\n` +
    `📅 <b>ប្រចាំខែ:</b> ${escapeTelegramHtml(monthYear)}\n` +
    `💵 <b>ប្រាក់ខែសុទ្ធបច្ចុប្បន្ន:</b> ${escapeTelegramHtml(netSalaryText)}\n` +
    `📝 <b>មូលហេតុ/មតិកែតម្រូវ:</b> ${escapeTelegramHtml(reason || 'មិនបានបញ្ជាក់')}\n` +
    `⏰ <b>ពេលវេលា:</b> ${escapeTelegramHtml(formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' }))}`;
}

export function buildDayOffSwapTelegramMessage(params: {
  storeName: string;
  empName: string;
  empId: string;
  department?: string;
  swapId: string;
  fromDate: string;
  toDate: string;
  targetName?: string;
  reason?: string;
}): string {
  const safeStore = escapeTelegramHtml(params.storeName || 'VK Store');
  const safeName = escapeTelegramHtml(params.empName);
  const safeId = escapeTelegramHtml(params.empId);
  const safeDept = params.department ? ` · ${escapeTelegramHtml(params.department)}` : '';
  const safeSwapId = escapeTelegramHtml(params.swapId);
  const safeFrom = escapeTelegramHtml(params.fromDate);
  const safeTo = escapeTelegramHtml(params.toDate);
  const safeReason = escapeTelegramHtml(params.reason || 'ស្នើប្តូរថ្ងៃឈប់សម្រាក');
  const targetLine = params.targetName
    ? `🤝 <b>ដូរជាមួយបុគ្គលិក:</b> ${escapeTelegramHtml(params.targetName)}\n`
    : '';
  const timeText = escapeTelegramHtml(
    formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' })
  );

  return (
    `🔁 <b>សំណើប្តូរថ្ងៃឈប់សម្រាក (DAY OFF SWAP REQUEST)</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}\n` +
    `🆔 <b>លេខសំណើ:</b> ${safeSwapId}\n` +
    `👤 <b>បុគ្គលិក:</b> ${safeName} (ID: ${safeId}${safeDept})\n` +
    `📅 <b>ថ្ងៃឈប់ដើម → ថ្ងៃស្នើដូរ:</b> ${safeFrom} → ${safeTo}\n` +
    targetLine +
    `📝 <b>មូលហេតុ:</b> ${safeReason}\n` +
    `⏳ <b>ស្ថានភាព:</b> រង់ចាំការអនុម័តពី Admin\n` +
    `⏰ <b>ពេលវេលា:</b> ${timeText}`
  );
}

export function buildDayOffPreferenceTelegramMessage(params: {
  storeName: string;
  empName: string;
  empId: string;
  department?: string;
  monthYear: string;
  requestedDates: string[];
  monthlyQuota: number;
  note?: string;
}): string {
  const safeStore = escapeTelegramHtml(params.storeName || 'VK Store');
  const safeName = escapeTelegramHtml(params.empName);
  const safeId = escapeTelegramHtml(params.empId);
  const safeDept = params.department ? ` · ${escapeTelegramHtml(params.department)}` : '';
  const safeMonth = escapeTelegramHtml(params.monthYear);
  const formattedDates = params.requestedDates.length
    ? params.requestedDates.map((d) => escapeTelegramHtml(d)).join(', ')
    : '-';
  const noteLine = params.note?.trim()
    ? `📝 <b>កំណត់សម្គាល់:</b> ${escapeTelegramHtml(params.note.trim())}\n`
    : '';
  const timeText = escapeTelegramHtml(
    formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' })
  );

  return (
    `🗓️ <b>សំណើថ្ងៃឈប់ដើមខែ ១–៥ (DAY OFF PREFERENCE)</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}\n` +
    `👤 <b>បុគ្គលិក:</b> ${safeName} (ID: ${safeId}${safeDept})\n` +
    `📆 <b>ប្រចាំខែ:</b> ${safeMonth}\n` +
    `📅 <b>ថ្ងៃដែលបានជ្រើស (${params.requestedDates.length}/${params.monthlyQuota} ថ្ងៃ):</b> ${formattedDates}\n` +
    noteLine +
    `⏳ <b>ស្ថានភាព:</b> រង់ចាំ Admin ពិនិត្យ និង Set ផ្លូវការ\n` +
    `⏰ <b>ពេលវេលា:</b> ${timeText}`
  );
}

export function buildPayslipReadyTelegramMessage(params: {
  storeName: string;
  monthYear: string;
  totalEmployees: number;
  sentCount: number;
  pendingCount: number;
  includeSummaryCounts?: boolean;
  customNote?: string;
  senderName?: string;
}): string {
  const safeStore = escapeTelegramHtml(params.storeName || 'VK Store');
  const safeMonth = escapeTelegramHtml(params.monthYear);
  const safeSender = params.senderName?.trim()
    ? escapeTelegramHtml(params.senderName.trim())
    : '';
  const safeNote = params.customNote?.trim()
    ? escapeTelegramHtml(params.customNote.trim())
    : '';
  const timeText = escapeTelegramHtml(
    formatDateTime12h(new Date(), { includeSeconds: true, timeZone: 'Asia/Phnom_Penh' })
  );

  const countLines =
    params.includeSummaryCounts !== false
      ? `👥 <b>ចំនួនបុគ្គលិកសរុប:</b> ${params.totalEmployees} នាក់` +
        (params.pendingCount > 0
          ? ` (កំពុងរង់ចាំពិនិត្យ ${params.pendingCount} នាក់)`
          : params.sentCount > 0
            ? ` (បានផ្ញើ ${params.sentCount} នាក់)`
            : '') +
        '\n'
      : '';

  const noteLine = safeNote ? `📝 <b>កំណត់សម្គាល់:</b> ${safeNote}\n` : '';
  const senderLine = safeSender ? `👤 <b>ផ្ញើដោយ:</b> ${safeSender}\n` : '';

  return (
    `💵 <b>ជូនដំណឹងពិនិត្យ Pay Slip ប្រចាំខែ ${safeMonth}</b>\n\n` +
    `🏪 <b>ហាង/ស្ថាប័ន:</b> ${safeStore}\n` +
    `📅 <b>ប្រចាំខែ:</b> ${safeMonth}\n` +
    countLines +
    `📱 <b>សេចក្តីណែនាំ:</b> សូមបុគ្គលិកទាំងអស់ចូលទៅកាន់ប្រព័ន្ធ → ម៉ឺនុយ <b>Pay Slip របស់ខ្ញុំ</b> ដើម្បីពិនិត្យប្រាក់បៀវត្សរ៍ និងចុច <b>យល់ព្រម (Approve)</b> ឬស្នើកែតម្រូវ។\n` +
    noteLine +
    senderLine +
    `⏰ <b>ពេលវេលា:</b> ${timeText}`
  );
}


