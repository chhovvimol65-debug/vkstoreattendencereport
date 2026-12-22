import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import compression from 'compression';
import { buildSecurityHeaders } from './src/utils/securityHeaders.ts';
import {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
} from './src/services/dailyReport.ts';
import {
  renderExecutiveDailyPdfPages,
  type CanvasSurfaceFactory,
} from './src/services/dailyReportPdf.ts';
import {
  buildAccountingDailyReportData,
  buildDailyAccountingTelegramMessage,
  type AccountingPdfPayload,
} from './src/services/accountingReport.ts';
import { renderAccountingPdfPages } from './src/services/accountingPdf.ts';
import { validateTelegramNotifyPolicy } from './src/utils/telegramPolicy.ts';
import { verifyCronRequest } from './src/utils/cronAuth.ts';
import {
  checkTelegramRateLimitPersistent,
  type RateLimitSupabaseClientLike,
} from './src/utils/telegramRateLimit.ts';
import {
  fetchGoogleSheetCsvSafely,
  isAllowedGoogleSheetsCsvUrl,
} from './src/utils/googleSheetUrl.ts';
import { getSafeSupabaseClientArgs } from './src/config/supabaseEnv.ts';
import { parseDayOffConfigFromSettings } from './src/services/dayOff.ts';
import {
  getShiftLabel,
  normalizeEmployeeShiftMode,
  normalizeShiftId,
  parseAttendanceShiftTagsMap,
  parseCompanyShiftConfig,
  parseEmployeeShiftsMap,
  parseEmployeeWeeklySchedulesMap,
} from './src/services/shifts.ts';
import type {
  AccountingDivisionId,
  AccountingEntry,
  AttendanceRecord,
  Employee,
  LeaveRequest,
  ShiftId,
} from './src/types/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Register system Khmer & monospace fonts explicitly for deterministic Skia/HarfBuzz shaping
const FONT_REGISTRATIONS: Array<[string, string]> = [
  ['/usr/share/fonts/truetype/noto/NotoSansKhmer-Regular.ttf', 'Noto Sans Khmer'],
  ['/usr/share/fonts/truetype/noto/NotoSansKhmer-Bold.ttf', 'Noto Sans Khmer'],
  ['/usr/share/fonts/truetype/noto/NotoSerifKhmer-Regular.ttf', 'Noto Serif Khmer'],
  ['/usr/share/fonts/truetype/noto/NotoSerifKhmer-Bold.ttf', 'Noto Serif Khmer'],
];
for (const [fontPath, family] of FONT_REGISTRATIONS) {
  try {
    if (fs.existsSync(fontPath)) {
      GlobalFonts.registerFromPath(fontPath, family);
    }
  } catch (err) {
    console.warn(`[Fonts] Could not register ${fontPath}:`, err);
  }
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const {
  url: SUPABASE_CLIENT_URL,
  anonKey: SUPABASE_CLIENT_ANON_KEY,
  env: SUPABASE_ENV,
} = getSafeSupabaseClientArgs();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const HAS_SERVICE_ROLE = Boolean(SUPABASE_SERVICE_ROLE_KEY);

const MISSING_SERVICE_ROLE_PROD_MSG =
  'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅក្នុង Server Environment Variables ទេ — នៅក្នុង Production សេវាកម្ម /api/telegram/* ត្រូវបានបិទ (503) ដើម្បីសុវត្ថិភាព។';

if (!SUPABASE_ENV.isConfigured) {
  console.error(`[Server][CONFIG] ${SUPABASE_ENV.errorMessage}`);
}

if (!HAS_SERVICE_ROLE) {
  if (IS_PRODUCTION) {
    console.error(
      '[Server][CRITICAL] SUPABASE_SERVICE_ROLE_KEY is required in production. /api/telegram/* endpoints will respond with HTTP 503 and will NOT silently fall back to anon key.'
    );
  } else {
    console.warn(
      '[Server] SUPABASE_SERVICE_ROLE_KEY is not set — falling back to anon key in development. Secret settings will be inaccessible once Phase 2B RLS is applied.'
    );
  }
}

const supabase = createClient(
  SUPABASE_CLIENT_URL,
  IS_PRODUCTION
    ? SUPABASE_SERVICE_ROLE_KEY || 'missing-service-role-key'
    : SUPABASE_SERVICE_ROLE_KEY || SUPABASE_CLIENT_ANON_KEY
);

let schedulerInFlightDate: string | null = null;
let accountingSchedulerInFlightDate: string | null = null;

async function fetchSupabaseSettingsMap(): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('settings')
    .select('config_name, config_value');
  if (error || !Array.isArray(data)) {
    return {};
  }
  const map: Record<string, string> = {};
  for (const row of data as Array<{ config_name?: string; config_value?: string }>) {
    if (row.config_name) {
      map[row.config_name] = row.config_value ?? '';
    }
  }
  return map;
}

async function upsertSupabaseSetting(configName: string, configValue: string): Promise<void> {
  const updatedAt = new Date().toISOString();
  const row = { config_name: configName, config_value: configValue, updated_at: updatedAt };
  const { error } = await supabase
    .from('settings')
    .upsert([row], { onConflict: 'config_name' });
  if (error) {
    const { data: updatedRows, error: updErr } = await supabase
      .from('settings')
      .update({ config_value: configValue, updated_at: updatedAt })
      .eq('config_name', configName)
      .select('config_name');
    if (!updErr && (!updatedRows || updatedRows.length === 0)) {
      await supabase.from('settings').insert(row);
    }
  }
}

async function fetchLiveAttendanceSnapshot(
  targetDate: string,
  settingsMap?: Record<string, string>
): Promise<{
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
}> {
  let [empRes, attRes, leaveRes] = await Promise.all([
    supabase.from('employees_public').select('*'),
    supabase.from('attendance').select('*').eq('date', targetDate),
    supabase.from('leave_requests').select('*').eq('status', 'Approved'),
  ]);
  if (empRes.error) {
    empRes = await supabase.rpc('get_employees_public');
  }
  if (empRes.error) {
    empRes = await supabase.from('employees').select('*');
  }

  const shiftConfig = parseCompanyShiftConfig({
    Shift_Schedule_Config_Json: settingsMap?.Shift_Schedule_Config_Json,
  });
  const empShiftsMap = parseEmployeeShiftsMap({
    Employee_Shifts_Json: settingsMap?.Employee_Shifts_Json,
  });
  const shiftTagsMap = parseAttendanceShiftTagsMap({
    Attendance_Shift_Tags_Json: settingsMap?.Attendance_Shift_Tags_Json,
  });

  const employees: Employee[] = Array.isArray(empRes.data)
    ? empRes.data.map((e: Record<string, unknown>) => {
        const rawStatus = String(e.status || 'Active').toLowerCase();
        const status: Employee['status'] =
          rawStatus === 'inactive'
            ? 'Inactive'
            : rawStatus === 'suspended'
              ? 'Suspended'
              : 'Active';
        const empId = String(e.emp_id || e.id || '');
        const shiftAssignment =
          empShiftsMap[empId] ?? normalizeEmployeeShiftMode(e.shift_assignment) ?? 'shift1';
        return {
          id: String(e.id || e.emp_id || ''),
          emp_id: empId,
          name: String(e.name || e.emp_id || ''),
          gender: (e.gender as Employee['gender']) || 'Male',
          department: String(e.department || 'ទូទៅ'),
          position: String(e.position || ''),
          role: (e.role as Employee['role']) || 'Staff',
          base_salary: Number(e.base_salary) || 0,
          salary_type: e.salary_type === 'USD' ? 'USD' : 'KHR',
          status,
          phone: String(e.phone || ''),
          username: String(e.username || ''),
          shift_assignment: shiftAssignment,
        };
      })
    : [];

  const empNameMap = new Map(employees.map((e) => [e.emp_id, e.name]));

  const attendance: AttendanceRecord[] = Array.isArray(attRes.data)
    ? attRes.data.map((a: Record<string, unknown>) => {
        const empCode = String(a.emp_id || a.employee_id || '');
        const rawStatus = String(a.status || 'Present').toLowerCase();
        const logId = String(a.log_id || a.id || '');
        const rawShift = a.shift_id || shiftTagsMap[logId];
        const resolvedShiftId: ShiftId | undefined = normalizeShiftId(rawShift) ?? undefined;
        const resolvedShiftLabel =
          typeof a.shift_label === 'string' && a.shift_label.trim()
            ? a.shift_label.trim()
            : resolvedShiftId
              ? getShiftLabel(resolvedShiftId, shiftConfig)
              : undefined;
        return {
          id: String(a.id || a.log_id || empCode),
          log_id: logId,
          emp_id: empCode,
          emp_name: String(
            a.emp_name || a.employee_name || empNameMap.get(empCode) || empCode
          ),
          date: String(a.date || targetDate),
          check_in: String(a.check_in || a.check_in_time || ''),
          check_out: (a.check_out || a.check_out_time || null) as string | null,
          work_hours: a.work_hours != null ? Number(a.work_hours) : null,
          distance_meters: a.distance_meters != null ? Number(a.distance_meters) : null,
          status: rawStatus === 'late' ? 'Late' : 'Present',
          shift_id: resolvedShiftId,
          shift_label: resolvedShiftLabel,
          scheduled_start: typeof a.scheduled_start === 'string' ? a.scheduled_start : null,
          scheduled_end: typeof a.scheduled_end === 'string' ? a.scheduled_end : null,
          late_minutes: a.late_minutes != null ? Number(a.late_minutes) : null,
          early_leave_minutes:
            a.early_leave_minutes != null ? Number(a.early_leave_minutes) : null,
        };
      })
    : [];

  const leaves: LeaveRequest[] = Array.isArray(leaveRes.data)
    ? leaveRes.data.map((l: Record<string, unknown>) => {
        const empCode = String(l.emp_id || l.employee_id || '');
        return {
          id: String(l.id || l.leave_id || empCode),
          leave_id: String(l.leave_id || l.id || ''),
          emp_id: empCode,
          emp_name: String(
            l.emp_name || l.employee_name || empNameMap.get(empCode) || empCode
          ),
          department: String(l.department || 'ទូទៅ'),
          leave_type: (l.leave_type || l.type || 'Other') as LeaveRequest['leave_type'],
          start_date: String(l.start_date || ''),
          end_date: String(l.end_date || ''),
          total_days: Number(l.total_days ?? l.days ?? 1),
          reason: String(l.reason || ''),
          status: 'Approved',
          request_date: String(l.created_at || targetDate).slice(0, 10),
        };
      })
    : [];

  return { employees, attendance, leaves };
}

function normalizeServerDivision(raw: unknown): AccountingDivisionId {
  if (raw === 'div2' || raw === 'div3') return raw;
  return 'div1';
}

async function fetchLiveAccountingEntries(): Promise<AccountingEntry[]> {
  const [incRes, expRes] = await Promise.all([
    supabase.from('income').select('*').order('date', { ascending: false }).limit(500),
    supabase.from('expense').select('*').order('date', { ascending: false }).limit(500),
  ]);

  const mappedIncome: AccountingEntry[] = Array.isArray(incRes.data)
    ? incRes.data.map((r: Record<string, unknown>) => ({
        id: String(r.id || r.income_id || ''),
        entry_id: String(r.income_id || r.id || ''),
        type: 'income',
        division: normalizeServerDivision(r.division),
        date: String(r.date || ''),
        category: String(r.category || ''),
        amount: Number(r.amount) || 0,
        actual_cash_amount:
          r.actual_cash_amount != null ? Math.max(0, Number(r.actual_cash_amount) || 0) : undefined,
        qr_amount: Math.max(0, Number(r.qr_amount) || 0),
        currency: r.currency === 'USD' ? 'USD' : 'KHR',
        description: String(r.description || ''),
        created_by: String(r.created_by || 'SYSTEM'),
        status: r.status === 'Void' ? 'Void' : 'Active',
      }))
    : [];

  const mappedExpense: AccountingEntry[] = Array.isArray(expRes.data)
    ? expRes.data.map((r: Record<string, unknown>) => ({
        id: String(r.id || r.expense_id || ''),
        entry_id: String(r.expense_id || r.id || ''),
        type: 'expense',
        division: normalizeServerDivision(r.division),
        date: String(r.date || ''),
        category: String(r.category || ''),
        amount: Number(r.amount) || 0,
        currency: r.currency === 'USD' ? 'USD' : 'KHR',
        description: String(r.description || ''),
        created_by: String(r.created_by || 'SYSTEM'),
        status: r.status === 'Void' ? 'Void' : 'Active',
      }))
    : [];

  return [...mappedIncome, ...mappedExpense].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '')
  );
}

async function postTelegramMessage(
  token: string,
  chatId: string,
  text: string
): Promise<{ success: boolean; message: string }> {
  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(token.trim())}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId.trim(),
        text,
        parse_mode: 'HTML',
      }),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (data.ok) {
      return {
        success: true,
        message: 'បានផ្ញើសាររបាយការណ៍ប្រចាំថ្ងៃចូលក្រុម Telegram ដោយជោគជ័យ!',
      };
    }
    return {
      success: false,
      message: `Telegram Error: ${data.description || 'បរាជ័យក្នុងការផ្ញើសារ'}`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network error';
    return {
      success: false,
      message: `Telegram Network Error: ${message}`,
    };
  }
}

async function postTelegramDocument(
  token: string,
  chatId: string,
  pdfBuffer: ArrayBuffer,
  filename: string,
  caption: string
): Promise<{ success: boolean; message: string }> {
  try {
    const formData = new FormData();
    formData.append('chat_id', chatId.trim());
    formData.append('caption', caption);
    formData.append('parse_mode', 'HTML');
    formData.append('document', new Blob([pdfBuffer], { type: 'application/pdf' }), filename);

    const url = `https://api.telegram.org/bot${encodeURIComponent(token.trim())}/sendDocument`;
    const res = await fetch(url, {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (data.ok) {
      return {
        success: true,
        message: `បានផ្ញើ File PDF (${filename}) ដោយជោគជ័យ!`,
      };
    }
    return {
      success: false,
      message: `Telegram PDF Error: ${data.description || 'បរាជ័យក្នុងការផ្ញើ File PDF'}`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network error';
    return {
      success: false,
      message: `Telegram PDF Network Error: ${message}`,
    };
  }
}

async function createServerExecutivePdfBuffer(
  execData: ReturnType<typeof buildExecutiveDailyReportData>
): Promise<{ arrayBuffer: ArrayBuffer; filename: string }> {
  const surfaceFactory: CanvasSurfaceFactory = (width, height) => {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    return {
      ctx,
      toJpegDataUrl: (quality = 0.92) => canvas.toDataURL('image/jpeg', quality),
    };
  };

  const rendered = await renderExecutiveDailyPdfPages(execData, surfaceFactory, {
    fontFamilyKhmer: '"Noto Sans Khmer", "Noto Sans", "DejaVu Sans", sans-serif',
    fontFamilyMono: '"JetBrains Mono", "DejaVu Sans Mono", monospace',
  });

  const arrayBuffer = rendered.pdf.output('arraybuffer');
  return {
    arrayBuffer,
    filename: rendered.filename,
  };
}

async function createServerAccountingPdfBuffer(
  payload: AccountingPdfPayload,
  targetDate: string
): Promise<{ arrayBuffer: ArrayBuffer; filename: string }> {
  const surfaceFactory: CanvasSurfaceFactory = (width, height) => {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    return {
      ctx,
      toJpegDataUrl: (quality = 0.92) => canvas.toDataURL('image/jpeg', quality),
    };
  };

  const rendered = await renderAccountingPdfPages(payload, surfaceFactory, {
    fontFamilyKhmer: '"Noto Sans Khmer", "Noto Sans", "DejaVu Sans", sans-serif',
    fontFamilyMono: '"JetBrains Mono", "DejaVu Sans Mono", monospace',
  });

  const arrayBuffer = rendered.pdf.output('arraybuffer');
  return {
    arrayBuffer,
    filename: `Accounting-Report-${targetDate}.pdf`,
  };
}

async function sendDailyTelegramReportBundle(params: {
  token: string;
  chatId: string;
  storeName: string;
  isManual: boolean;
  settingsMapOverride?: Record<string, string>;
}): Promise<{ success: boolean; message: string; sentDate: string; filename?: string }> {
  const clock = getPhnomPenhDateAndTime();
  const settingsMap = params.settingsMapOverride ?? (await fetchSupabaseSettingsMap());
  const snapshot = await fetchLiveAttendanceSnapshot(clock.dateStr, settingsMap);
  const dayOffConfig = parseDayOffConfigFromSettings(settingsMap);
  const shiftConfig = parseCompanyShiftConfig({
    Shift_Schedule_Config_Json: settingsMap.Shift_Schedule_Config_Json,
  });
  const weeklySchedulesMap = parseEmployeeWeeklySchedulesMap(settingsMap);
  const reportInput = {
    storeName: params.storeName,
    dateStr: clock.dateStr,
    reportTimeStr: clock.displayTime,
    employees: snapshot.employees,
    attendance: snapshot.attendance,
    leaves: snapshot.leaves,
    dayOffConfig,
    shiftConfig,
    weeklySchedulesMap,
    isManual: params.isManual,
  };

  const summaryText = buildDailyAttendanceSummaryMessage(reportInput);
  const msgRes = await postTelegramMessage(params.token, params.chatId, summaryText);
  if (!msgRes.success) {
    return {
      success: false,
      message: msgRes.message,
      sentDate: clock.dateStr,
    };
  }

  const execData = buildExecutiveDailyReportData(reportInput);
  const { arrayBuffer, filename } = await createServerExecutivePdfBuffer(execData);
  const caption = `📎 <b>របាយការណ៍វត្តមានប្រចាំថ្ងៃ (PDF)</b> · ${escapeTelegramHtml(params.storeName)} · ${clock.dateStr}`;
  const docRes = await postTelegramDocument(
    params.token,
    params.chatId,
    arrayBuffer,
    filename,
    caption
  );

  return {
    success: docRes.success,
    message: docRes.success
      ? `បានផ្ញើសារសង្ខេប និង File PDF (${filename}) ចូលក្រុម Telegram ដោយជោគជ័យ!`
      : `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${docRes.message}`,
    sentDate: clock.dateStr,
    filename,
  };
}

type CronTaskOutcome = {
  status: 'sent' | 'skipped';
  reason: string;
  date: string;
  filename?: string;
};

async function runScheduledDailyReportCheck(): Promise<CronTaskOutcome> {
  const clock = getPhnomPenhDateAndTime();
  if (!SUPABASE_ENV.isConfigured) {
    return { status: 'skipped', reason: 'missing_supabase_env', date: clock.dateStr };
  }
  if (IS_PRODUCTION && !HAS_SERVICE_ROLE) {
    return { status: 'skipped', reason: 'missing_service_role_key', date: clock.dateStr };
  }
  if (schedulerInFlightDate === clock.dateStr) {
    return { status: 'skipped', reason: 'in_flight', date: clock.dateStr };
  }

  try {
    const settingsMap = await fetchSupabaseSettingsMap();
    if (settingsMap.Daily_Report_Enabled !== 'true') {
      return { status: 'skipped', reason: 'disabled', date: clock.dateStr };
    }

    const token = (settingsMap.Telegram_Bot_Token || '').trim();
    const chatId = (settingsMap.Telegram_Chat_ID || '').trim();
    if (!token || !chatId) {
      return { status: 'skipped', reason: 'missing_telegram_config', date: clock.dateStr };
    }

    const scheduledTime = (settingsMap.Daily_Report_Time || '18:00').trim();
    if (!/^\d{2}:\d{2}$/.test(scheduledTime)) {
      return { status: 'skipped', reason: 'invalid_scheduled_time', date: clock.dateStr };
    }
    if (clock.timeHHMM < scheduledTime) {
      return { status: 'skipped', reason: 'before_scheduled_time', date: clock.dateStr };
    }
    if (settingsMap.Daily_Report_Last_Sent_Date === clock.dateStr) {
      return { status: 'skipped', reason: 'already_sent_today', date: clock.dateStr };
    }

    schedulerInFlightDate = clock.dateStr;

    const result = await sendDailyTelegramReportBundle({
      token,
      chatId,
      storeName: settingsMap.Store_Name || 'VK Store Phnom Penh',
      isManual: false,
      settingsMapOverride: settingsMap,
    });

    if (result.success) {
      await upsertSupabaseSetting('Daily_Report_Last_Sent_Date', clock.dateStr);
      await supabase.from('audit_log').insert({
        timestamp: new Date().toISOString(),
        actor_name: 'Telegram Bot Scheduler',
        actor_role: 'Admin',
        action: 'AUTO_DAILY_TELEGRAM_REPORT',
        target: chatId,
        result: 'OK',
        details: `ផ្ញើរបាយការណ៍វត្តមានប្រចាំថ្ងៃស្វ័យប្រវត្តិ (សារ + PDF: ${result.filename || 'PDF'})`,
      });
      return {
        status: 'sent',
        reason: 'sent',
        date: clock.dateStr,
        filename: result.filename,
      };
    } else {
      console.warn('[DailyTelegramScheduler] Failed to send:', result.message);
      return {
        status: 'skipped',
        reason: 'send_failed',
        date: clock.dateStr,
        filename: result.filename,
      };
    }
  } catch (err) {
    console.warn('[DailyTelegramScheduler] Check error:', err);
    return { status: 'skipped', reason: 'error', date: clock.dateStr };
  } finally {
    schedulerInFlightDate = null;
  }
}

async function sendDailyAccountingReportBundle(params: {
  token: string;
  chatId: string;
  storeName: string;
  exchangeRate: number;
  divisionLabels: Record<AccountingDivisionId, string>;
  isManual: boolean;
  targetDate?: string;
  entriesOverride?: AccountingEntry[];
}): Promise<{ success: boolean; message: string; sentDate: string; filename?: string }> {
  const clock = getPhnomPenhDateAndTime();
  const targetDate = (params.targetDate || clock.dateStr).slice(0, 10);
  const entries = params.entriesOverride ?? (await fetchLiveAccountingEntries());

  const reportData = buildAccountingDailyReportData({
    storeName: params.storeName,
    dateStr: targetDate,
    reportTimeStr: clock.displayTime,
    exchangeRate: params.exchangeRate,
    divisionLabels: params.divisionLabels,
    entries,
    isManual: params.isManual,
    generatedBy: params.isManual ? 'Manual Trigger' : 'Accounting Bot Scheduler',
  });

  const summaryText = buildDailyAccountingTelegramMessage(reportData);
  const msgRes = await postTelegramMessage(params.token, params.chatId, summaryText);
  if (!msgRes.success) {
    return {
      success: false,
      message: msgRes.message,
      sentDate: targetDate,
    };
  }

  const { arrayBuffer, filename } = await createServerAccountingPdfBuffer(
    reportData.pdfPayload,
    targetDate
  );
  const caption = `📎 <b>របាយការណ៍គណនេយ្យប្រចាំថ្ងៃ (PDF)</b> · ${escapeTelegramHtml(params.storeName)} · ${targetDate}`;
  const docRes = await postTelegramDocument(
    params.token,
    params.chatId,
    arrayBuffer,
    filename,
    caption
  );

  return {
    success: docRes.success,
    message: docRes.success
      ? `បានផ្ញើសារសង្ខេប និង File PDF (${filename}) ទៅ Bot គណនេយ្យដោយជោគជ័យ!`
      : `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${docRes.message}`,
    sentDate: targetDate,
    filename,
  };
}

async function runScheduledAccountingReportCheck(): Promise<CronTaskOutcome> {
  const clock = getPhnomPenhDateAndTime();
  if (!SUPABASE_ENV.isConfigured) {
    return { status: 'skipped', reason: 'missing_supabase_env', date: clock.dateStr };
  }
  if (IS_PRODUCTION && !HAS_SERVICE_ROLE) {
    return { status: 'skipped', reason: 'missing_service_role_key', date: clock.dateStr };
  }
  if (accountingSchedulerInFlightDate === clock.dateStr) {
    return { status: 'skipped', reason: 'in_flight', date: clock.dateStr };
  }

  try {
    const settingsMap = await fetchSupabaseSettingsMap();
    if (settingsMap.Accounting_Daily_Report_Enabled !== 'true') {
      return { status: 'skipped', reason: 'disabled', date: clock.dateStr };
    }

    const token = (settingsMap.Accounting_Telegram_Bot_Token || '').trim();
    const chatId = (settingsMap.Accounting_Telegram_Chat_ID || '').trim();
    if (!token || !chatId) {
      return { status: 'skipped', reason: 'missing_telegram_config', date: clock.dateStr };
    }

    const scheduledTime = (settingsMap.Accounting_Daily_Report_Time || '18:00').trim();
    if (!/^\d{2}:\d{2}$/.test(scheduledTime)) {
      return { status: 'skipped', reason: 'invalid_scheduled_time', date: clock.dateStr };
    }
    if (clock.timeHHMM < scheduledTime) {
      return { status: 'skipped', reason: 'before_scheduled_time', date: clock.dateStr };
    }
    if (settingsMap.Accounting_Daily_Report_Last_Sent_Date === clock.dateStr) {
      return { status: 'skipped', reason: 'already_sent_today', date: clock.dateStr };
    }

    accountingSchedulerInFlightDate = clock.dateStr;

    const result = await sendDailyAccountingReportBundle({
      token,
      chatId,
      storeName: settingsMap.Store_Name || 'VK Store Phnom Penh',
      exchangeRate: Math.max(1, Number(settingsMap.Exchange_Rate) || 4000),
      divisionLabels: {
        div1: settingsMap.Accounting_Div_1_Name?.trim() || 'VK',
        div2: settingsMap.Accounting_Div_2_Name?.trim() || 'VK អាវ',
        div3: settingsMap.Accounting_Div_3_Name?.trim() || 'VK ឡាន',
      },
      isManual: false,
    });

    if (result.success) {
      await upsertSupabaseSetting('Accounting_Daily_Report_Last_Sent_Date', clock.dateStr);
      await supabase.from('audit_log').insert({
        timestamp: new Date().toISOString(),
        actor_name: 'Accounting Bot Scheduler',
        actor_role: 'Admin',
        action: 'AUTO_ACCOUNTING_TELEGRAM_REPORT',
        target: chatId,
        result: 'OK',
        details: `ផ្ញើរបាយការណ៍គណនេយ្យប្រចាំថ្ងៃស្វ័យប្រវត្តិ (សារ + PDF: ${result.filename || 'PDF'})`,
      });
      return {
        status: 'sent',
        reason: 'sent',
        date: clock.dateStr,
        filename: result.filename,
      };
    } else {
      console.warn('[AccountingTelegramScheduler] Failed to send:', result.message);
      return {
        status: 'skipped',
        reason: 'send_failed',
        date: clock.dateStr,
        filename: result.filename,
      };
    }
  } catch (err) {
    console.warn('[AccountingTelegramScheduler] Check error:', err);
    return { status: 'skipped', reason: 'error', date: clock.dateStr };
  } finally {
    accountingSchedulerInFlightDate = null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  if (IS_PRODUCTION) {
    app.use((req: Request, res: Response, next) => {
      const forwardedProtoHeader = req.headers['x-forwarded-proto'];
      const forwardedProto = Array.isArray(forwardedProtoHeader)
        ? forwardedProtoHeader[0]
        : forwardedProtoHeader;
      const firstProto =
        typeof forwardedProto === 'string'
          ? forwardedProto.split(',')[0].trim().toLowerCase()
          : '';
      const isHttps = req.secure || firstProto === 'https';
      const secHeaders = buildSecurityHeaders(process.env, SUPABASE_CLIENT_URL, isHttps);
      for (const [headerName, headerValue] of Object.entries(secHeaders)) {
        res.setHeader(headerName, headerValue);
      }
      next();
    });
    app.use(compression());
  }
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response) => {
    const clock = getPhnomPenhDateAndTime();
    res.json({
      ok: true,
      phnomPenhDate: clock.dateStr,
      phnomPenhTime: clock.timeHHMM,
      hasServiceRole: HAS_SERVICE_ROLE,
      supabaseConfigured: SUPABASE_ENV.isConfigured,
      cronConfigured: Boolean((process.env.CRON_SECRET || '').trim()),
    });
  });

  const handleCronTick = async (req: Request, res: Response) => {
    const auth = verifyCronRequest(req.headers, process.env.CRON_SECRET);
    if (!auth.ok) {
      res.status(auth.status).json({
        success: false,
        code: auth.code,
        message: auth.message,
      });
      return;
    }

    if (!SUPABASE_ENV.isConfigured) {
      res.status(503).json({
        success: false,
        code: 'MISSING_SUPABASE_ENV',
        message: SUPABASE_ENV.errorMessage,
      });
      return;
    }

    if (IS_PRODUCTION && !HAS_SERVICE_ROLE) {
      console.error(
        '[Server][CRITICAL] Blocked /api/cron/tick request in production because SUPABASE_SERVICE_ROLE_KEY is missing.'
      );
      res.status(503).json({
        success: false,
        code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
        message: MISSING_SERVICE_ROLE_PROD_MSG,
      });
      return;
    }

    const clock = getPhnomPenhDateAndTime();
    const [attendance, accounting] = await Promise.all([
      runScheduledDailyReportCheck(),
      runScheduledAccountingReportCheck(),
    ]);

    res.status(200).json({
      ok: true,
      phnomPenhDate: clock.dateStr,
      phnomPenhTime: clock.timeHHMM,
      attendance,
      accounting,
    });
  };

  app.post('/api/cron/tick', handleCronTick);
  app.get('/api/cron/tick', handleCronTick);

  app.use('/api/telegram', (_req: Request, res: Response, next) => {
    if (!SUPABASE_ENV.isConfigured) {
      res.status(503).json({
        success: false,
        code: 'MISSING_SUPABASE_ENV',
        message: SUPABASE_ENV.errorMessage,
      });
      return;
    }
    if (IS_PRODUCTION && !HAS_SERVICE_ROLE) {
      console.error(
        '[Server][CRITICAL] Blocked /api/telegram/* request in production because SUPABASE_SERVICE_ROLE_KEY is missing.'
      );
      res.status(503).json({
        success: false,
        code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
        message: MISSING_SERVICE_ROLE_PROD_MSG,
      });
      return;
    }
    next();
  });

  type VerifiedActor = {
    emp_id: string;
    role: string;
    isAdmin: boolean;
  };

  function extractActorCredentials(req: Request): {
    actorEmpId: string;
    actorDeviceId: string;
    bearerToken: string;
  } {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const headerEmp = req.headers['x-actor-emp-id'];
    const headerDev = req.headers['x-actor-device-id'];
    const authHeaderRaw = req.headers['authorization'];
    const authHeader = String(
      (Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw) ?? ''
    ).trim();
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch ? bearerMatch[1].trim() : '';

    const actorEmpId = String(
      body.actorEmpId ??
        (Array.isArray(headerEmp) ? headerEmp[0] : headerEmp) ??
        req.query.actorEmpId ??
        ''
    ).trim();
    const actorDeviceId = String(
      body.actorDeviceId ??
        (Array.isArray(headerDev) ? headerDev[0] : headerDev) ??
        req.query.actorDeviceId ??
        ''
    ).trim();
    return { actorEmpId, actorDeviceId, bearerToken };
  }

  function isMissingSessionRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
    if (!err) return false;
    const msg = err.message || '';
    return (
      err.code === 'PGRST202' ||
      (err.code === '42883' && /function .* does not exist/i.test(msg)) ||
      /could not find the function|function .* does not exist/i.test(msg)
    );
  }

  async function verifyServerActor(
    req: Request,
    options?: {
      allowedRoles?: string[];
      customViewKey?: string;
      customActionKey?: string;
      settingsMap?: Record<string, string>;
    }
  ): Promise<{ ok: true; actor: VerifiedActor } | { ok: false; status: number; message: string }> {
    const { actorEmpId, actorDeviceId, bearerToken } = extractActorCredentials(req);
    const actorToken = bearerToken || actorDeviceId;
    if (!actorEmpId || !actorToken) {
      return {
        ok: false,
        status: 401,
        message: 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។',
      };
    }

    // Phase 4: Prefer authoritative server-side session token verification via verify_actor_session RPC
    const { data: sessionRpcData, error: sessionRpcErr } = await supabase.rpc(
      'verify_actor_session',
      {
        p_actor_emp_id: actorEmpId,
        p_actor_token: actorToken,
        p_allowed_roles:
          options?.allowedRoles && options.allowedRoles.length > 0 ? options.allowedRoles : null,
        p_action_key: options?.customActionKey ?? null,
        p_view_key: options?.customViewKey ?? null,
      }
    );

    if (!sessionRpcErr && sessionRpcData && typeof sessionRpcData === 'object') {
      const res = sessionRpcData as {
        ok?: boolean;
        status?: number;
        emp_id?: string;
        role?: string;
        is_admin?: boolean;
        message?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          status: res.status === 403 ? 403 : 401,
          message: res.message || 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។',
        };
      }
      const roleStr = String(res.role || 'Staff');
      return {
        ok: true,
        actor: {
          emp_id: String(res.emp_id || actorEmpId),
          role: roleStr,
          isAdmin: Boolean(res.is_admin ?? roleStr.toLowerCase() === 'admin'),
        },
      };
    }

    if (sessionRpcErr && !isMissingSessionRpcError(sessionRpcErr)) {
      return {
        ok: false,
        status: 401,
        message: 'មិនអាចផ្ទៀងផ្ទាត់សម័យប្រើប្រាស់បានទេ។',
      };
    }

    // Pre-Phase-4 fallback ONLY when verify_actor_session RPC is not yet installed in Supabase
    if (!actorDeviceId) {
      return {
        ok: false,
        status: 401,
        message: 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងឧបករណ៍ (Unauthorized)។',
      };
    }

    let actorRow:
      | { emp_id?: string; role?: string; status?: string; bound_device_id?: string | null }
      | undefined;

    const { data: empRows, error: empErr } = await supabase
      .from('employees')
      .select('emp_id, role, status, bound_device_id')
      .eq('emp_id', actorEmpId)
      .limit(1);

    if (!empErr && Array.isArray(empRows) && empRows.length > 0) {
      actorRow = empRows[0];
    } else {
      const { data: pubRows } = await supabase
        .from('employees_public')
        .select('emp_id, role, status, bound_device_id')
        .eq('emp_id', actorEmpId)
        .limit(1);
      if (Array.isArray(pubRows) && pubRows.length > 0) {
        actorRow = pubRows[0];
      } else {
        const { data: rpcRows } = await supabase.rpc('get_employees_public');
        if (Array.isArray(rpcRows)) {
          actorRow = (rpcRows as Array<Record<string, unknown>>).find(
            (r) => String(r.emp_id || '') === actorEmpId
          ) as typeof actorRow;
        }
      }
    }

    if (
      !actorRow ||
      String(actorRow.status || '').toLowerCase() !== 'active' ||
      actorRow.bound_device_id !== actorDeviceId
    ) {
      return {
        ok: false,
        status: 401,
        message: 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។',
      };
    }

    const roleLower = String(actorRow.role || 'staff').toLowerCase();
    const isAdmin = roleLower === 'admin';
    const allowedRoles = options?.allowedRoles;
    if (allowedRoles && allowedRoles.length > 0 && !isAdmin) {
      let permitted = allowedRoles.includes(roleLower);
      const customRaw = options?.settingsMap?.User_Custom_Permissions_Json;
      if (customRaw && (options?.customViewKey || options?.customActionKey)) {
        try {
          const parsed = JSON.parse(customRaw) as Record<
            string,
            { views?: Record<string, boolean>; actions?: Record<string, boolean> }
          >;
          const override = parsed?.[actorEmpId];
          if (override) {
            if (
              options.customActionKey &&
              typeof override.actions?.[options.customActionKey] === 'boolean'
            ) {
              permitted = Boolean(override.actions[options.customActionKey]);
            } else if (
              options.customViewKey &&
              typeof override.views?.[options.customViewKey] === 'boolean'
            ) {
              permitted = Boolean(override.views[options.customViewKey]);
            }
          }
        } catch {
          // keep default role result
        }
      }

      if (!permitted) {
        return {
          ok: false,
          status: 403,
          message: 'គណនីរបស់អ្នកមិនមានសិទ្ធិប្រើមុខងារនេះទេ។',
        };
      }
    }

    return {
      ok: true,
      actor: {
        emp_id: String(actorRow.emp_id || actorEmpId),
        role: String(actorRow.role || 'Staff'),
        isAdmin,
      },
    };
  }

  app.post('/api/telegram/notify', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        botType?: 'attendance' | 'accounting';
        purpose?: string;
        message?: string;
        chatId?: string;
        token?: string;
        actorEmpId?: string;
        actorDeviceId?: string;
      };

      const auth = await verifyServerActor(req);
      if (!auth.ok) {
        res.status(auth.status).json({ success: false, message: auth.message });
        return;
      }

      const rateResult = await checkTelegramRateLimitPersistent({
        supabase: supabase as unknown as RateLimitSupabaseClientLike,
        hasServiceRole: HAS_SERVICE_ROLE,
        empId: auth.actor.emp_id,
        role: auth.actor.role,
        isAdmin: auth.actor.isAdmin,
      });
      if (!rateResult.allowed) {
        res.status(429).json({
          success: false,
          message: 'អ្នកបានផ្ញើសារជូនដំណឹងញឹកញាប់ពេក។ សូមរង់ចាំ ១ នាទីសិន។',
        });
        return;
      }

      const message = String(body.message || '').trim();
      if (!message) {
        res.status(400).json({ success: false, message: 'Message body is required.' });
        return;
      }
      if (message.length > 4096) {
        res.status(400).json({
          success: false,
          message: 'សារជូនដំណឹងវែងពេក (អតិបរមា ៤០៩៦ តួអក្សរ)។',
        });
        return;
      }

      const policyCheck = validateTelegramNotifyPolicy({
        actorEmpId: auth.actor.emp_id,
        actorRole: auth.actor.role,
        isAdmin: auth.actor.isAdmin,
        botType: body.botType,
        purpose: body.purpose,
        message,
      });
      if (!policyCheck.ok) {
        res.status(policyCheck.status).json({ success: false, message: policyCheck.message });
        return;
      }

      const settingsMap = await fetchSupabaseSettingsMap();
      const isAccounting = body.botType === 'accounting';

      const savedToken = (
        isAccounting
          ? settingsMap.Accounting_Telegram_Bot_Token
          : settingsMap.Telegram_Bot_Token
      ) || '';
      const savedChatId = (
        isAccounting ? settingsMap.Accounting_Telegram_Chat_ID : settingsMap.Telegram_Chat_ID
      ) || '';

      // Only bound active Admin can override token or chatId (e.g. unsaved settings test)
      const resolvedToken =
        auth.actor.isAdmin && body.token?.trim() ? body.token.trim() : savedToken;
      const resolvedChatId = (
        auth.actor.isAdmin && body.chatId?.trim() ? body.chatId.trim() : savedChatId
      ).trim();

      if (!resolvedToken.trim() && !HAS_SERVICE_ROLE) {
        res.status(503).json({
          success: false,
          code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
          message:
            'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅក្នុង Server Environment Variables ទេ — សូមបន្ថែម SUPABASE_SERVICE_ROLE_KEY ទើប Server អាចអាន Telegram Bot Token បាន។',
        });
        return;
      }

      if (!resolvedToken.trim() || !resolvedChatId) {
        res.status(400).json({
          success: false,
          message: isAccounting
            ? 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។'
            : 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
        });
        return;
      }

      const tgRes = await postTelegramMessage(resolvedToken.trim(), resolvedChatId, message);
      res.status(tgRes.success ? 200 : 502).json(tgRes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(500).json({ success: false, message: msg });
    }
  });

  app.post('/api/telegram/daily-report', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        token?: string;
        chatId?: string;
        storeName?: string;
        isManual?: boolean;
        actorEmpId?: string;
        actorDeviceId?: string;
      };
      const settingsMap = await fetchSupabaseSettingsMap();
      const auth = await verifyServerActor(req, {
        allowedRoles: ['admin', 'manager'],
        customViewKey: 'reports',
        settingsMap,
      });
      if (!auth.ok) {
        res.status(auth.status).json({ success: false, message: auth.message });
        return;
      }

      const savedToken = settingsMap.Telegram_Bot_Token || '';
      const token = (
        auth.actor.isAdmin && body.token?.trim() ? body.token.trim() : savedToken
      ).trim();
      const chatId = (
        auth.actor.isAdmin && body.chatId?.trim()
          ? body.chatId.trim()
          : settingsMap.Telegram_Chat_ID || ''
      ).trim();
      const storeName = (
        body.storeName?.trim() ||
        settingsMap.Store_Name ||
        'VK Store Phnom Penh'
      ).trim();

      if (!token || !chatId) {
        res.status(400).json({
          success: false,
          message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
        });
        return;
      }

      const tgRes = await sendDailyTelegramReportBundle({
        token,
        chatId,
        storeName,
        isManual: body.isManual ?? true,
        settingsMapOverride: settingsMap,
      });

      res.status(tgRes.success ? 200 : 502).json(tgRes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(500).json({ success: false, message: msg });
    }
  });

  app.post('/api/telegram/accounting-report', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        token?: string;
        chatId?: string;
        storeName?: string;
        dateStr?: string;
        isManual?: boolean;
        entries?: AccountingEntry[];
        actorEmpId?: string;
        actorDeviceId?: string;
      };
      const settingsMap = await fetchSupabaseSettingsMap();
      const auth = await verifyServerActor(req, {
        allowedRoles: ['admin', 'manager', 'finance'],
        customViewKey: 'accounting',
        settingsMap,
      });
      if (!auth.ok) {
        res.status(auth.status).json({ success: false, message: auth.message });
        return;
      }

      const savedToken = settingsMap.Accounting_Telegram_Bot_Token || '';
      const token = (
        auth.actor.isAdmin && body.token?.trim() ? body.token.trim() : savedToken
      ).trim();
      const chatId = (
        auth.actor.isAdmin && body.chatId?.trim()
          ? body.chatId.trim()
          : settingsMap.Accounting_Telegram_Chat_ID || ''
      ).trim();
      const storeName = (
        body.storeName?.trim() ||
        settingsMap.Store_Name ||
        'VK Store Phnom Penh'
      ).trim();

      if (!token || !chatId) {
        res.status(400).json({
          success: false,
          message: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
        });
        return;
      }

      const tgRes = await sendDailyAccountingReportBundle({
        token,
        chatId,
        storeName,
        exchangeRate: Math.max(1, Number(settingsMap.Exchange_Rate) || 4000),
        divisionLabels: {
          div1: settingsMap.Accounting_Div_1_Name?.trim() || 'VK',
          div2: settingsMap.Accounting_Div_2_Name?.trim() || 'VK អាវ',
          div3: settingsMap.Accounting_Div_3_Name?.trim() || 'VK ឡាន',
        },
        isManual: body.isManual ?? true,
        targetDate: body.dateStr,
        entriesOverride:
          !HAS_SERVICE_ROLE && Array.isArray(body.entries) ? body.entries : undefined,
      });

      res.status(tgRes.success ? 200 : 502).json(tgRes);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(500).json({ success: false, message: msg });
    }
  });

  app.get('/api/accounting/google-sheet-categories', async (req: Request, res: Response) => {
    try {
      const settingsMap = await fetchSupabaseSettingsMap();
      const auth = await verifyServerActor(req, {
        allowedRoles: ['admin', 'manager', 'finance'],
        customViewKey: 'accounting',
        settingsMap,
      });
      if (!auth.ok) {
        res.status(auth.status).json({ success: false, message: auth.message });
        return;
      }

      const rawInput = String(req.query.url || '').trim();
      if (!rawInput) {
        res.status(400).json({
          success: false,
          message: 'សូមបញ្ចូល Link ឬ ID របស់ Google Sheet ជាមុនសិន។',
        });
        return;
      }

      let csvUrl = '';
      const idMatch = rawInput.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      const gidMatch = rawInput.match(/[?&#]gid=([0-9]+)/);

      if (/output=csv|format=csv|tqx=out:csv/i.test(rawInput)) {
        if (!isAllowedGoogleSheetsCsvUrl(rawInput)) {
          res.status(400).json({
            success: false,
            message: 'អនុញ្ញាតតែ HTTPS Google Sheets CSV URL (docs.google.com) ប៉ុណ្ណោះ។',
          });
          return;
        }
        csvUrl = rawInput;
      } else if (idMatch) {
        const sheetId = idMatch[1];
        const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';
        csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv${gidPart}`;
      } else if (/^[a-zA-Z0-9-_]{20,}$/.test(rawInput)) {
        csvUrl = `https://docs.google.com/spreadsheets/d/${rawInput}/gviz/tq?tqx=out:csv`;
      } else {
        res.status(400).json({
          success: false,
          message: 'ទម្រង់ Link របស់ Google Sheet មិនត្រឹមត្រូវទេ។ សូមប្រើ Link ពេញ ឬ Published CSV URL។',
        });
        return;
      }

      if (!isAllowedGoogleSheetsCsvUrl(csvUrl)) {
        res.status(400).json({
          success: false,
          message: 'URL Google Sheet មិនត្រឹមត្រូវតាមស្តង់ដារសុវត្ថិភាពទេ។',
        });
        return;
      }

      const fetchResult = await fetchGoogleSheetCsvSafely(csvUrl);
      if (fetchResult.ok === false) {
        res.status(fetchResult.status).json({
          success: false,
          message: fetchResult.message,
        });
        return;
      }

      const text = fetchResult.text;
      if (/^\s*<!doctype\s+html/i.test(text) || /<html[\s>]/i.test(text.slice(0, 400))) {
        res.status(403).json({
          success: false,
          message:
            'Google Sheet នេះជាឯកសារឯកជន។ សូមបើក Share "Anyone with the link can view" ឬ File → Share → Publish to web (CSV)។',
        });
        return;
      }

      const parseCsvLine = (line: string): string[] => {
        const cells: string[] = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
              cur += '"';
              i += 1;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (ch === ',' && !inQuotes) {
            cells.push(cur.trim());
            cur = '';
          } else {
            cur += ch;
          }
        }
        cells.push(cur.trim());
        return cells;
      };

      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const incomeSet = new Set<string>();
      const expenseSet = new Set<string>();
      const allSet = new Set<string>();

      const headerTokens = new Set([
        'category',
        'categories',
        'name',
        'type',
        'ចំណាត់ថ្នាក់',
        'ប្រភេទ',
        'ឈ្មោះ',
      ]);

      lines.forEach((line, idx) => {
        const cols = parseCsvLine(line).map((c) => c.trim()).filter(Boolean);
        if (cols.length === 0) return;

        if (idx === 0 && cols.every((c) => headerTokens.has(c.toLowerCase()))) {
          return;
        }

        if (cols.length >= 2) {
          const firstLower = cols[0].toLowerCase();
          const secondLower = cols[1].toLowerCase();
          const isFirstType =
            /^(income|in|ចំណូល|expense|out|ចំណាយ)$/i.test(cols[0]) ||
            firstLower.includes('income') ||
            firstLower.includes('expense') ||
            cols[0].includes('ចំណូល') ||
            cols[0].includes('ចំណាយ');
          const isSecondType =
            /^(income|in|ចំណូល|expense|out|ចំណាយ)$/i.test(cols[1]) ||
            secondLower.includes('income') ||
            secondLower.includes('expense') ||
            cols[1].includes('ចំណូល') ||
            cols[1].includes('ចំណាយ');

          let typeRaw = '';
          let catName = cols[0];
          if (isFirstType && !isSecondType) {
            typeRaw = cols[0];
            catName = cols[1];
          } else if (isSecondType) {
            typeRaw = cols[1];
            catName = cols[0];
          }

          if (!catName) return;
          allSet.add(catName);
          const tl = typeRaw.toLowerCase();
          if (tl.includes('income') || tl === 'in' || typeRaw.includes('ចំណូល')) {
            incomeSet.add(catName);
          } else if (tl.includes('expense') || tl === 'out' || typeRaw.includes('ចំណាយ')) {
            expenseSet.add(catName);
          } else {
            incomeSet.add(catName);
            expenseSet.add(catName);
          }
        } else {
          const catName = cols[0];
          if (!catName) return;
          allSet.add(catName);
          incomeSet.add(catName);
          expenseSet.add(catName);
        }
      });

      const income = Array.from(incomeSet);
      const expense = Array.from(expenseSet);
      const all = Array.from(allSet);

      if (all.length === 0) {
        res.status(404).json({
          success: false,
          message: 'រកមិនឃើញឈ្មោះចំណាត់ថ្នាក់ (Category) នៅក្នុង Google Sheet នេះទេ។',
        });
        return;
      }

      res.json({
        success: true,
        income,
        expense,
        all,
        count: all.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Server error';
      res.status(500).json({ success: false, message: `បរាជ័យក្នុងការទាញ Google Sheets: ${msg}` });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    app.use(
      express.static(distDir, {
        setHeaders: (res: Response, filePath: string) => {
          const normalizedPath = path.resolve(filePath);
          if (normalizedPath.startsWith(assetsDir + path.sep)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (path.basename(normalizedPath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'), {
        cacheControl: false,
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
    });
  }

  let initialCheckTimer: ReturnType<typeof setTimeout> | null = null;
  let schedulerInterval: ReturnType<typeof setInterval> | null = null;
  let isShuttingDown = false;

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    initialCheckTimer = setTimeout(() => {
      void runScheduledDailyReportCheck();
      void runScheduledAccountingReportCheck();
    }, 5000);
    schedulerInterval = setInterval(() => {
      void runScheduledDailyReportCheck();
      void runScheduledAccountingReportCheck();
    }, 30_000);
  });

  const shutdown = (signal: 'SIGTERM' | 'SIGINT') => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);

    if (initialCheckTimer) {
      clearTimeout(initialCheckTimer);
      initialCheckTimer = null;
    }
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
      schedulerInterval = null;
    }

    const forceExitTimer = setTimeout(() => {
      console.warn('[Server] Forced exit after 10s graceful shutdown timeout.');
      process.exit(0);
    }, 10_000);
    forceExitTimer.unref();

    server.close((err) => {
      clearTimeout(forceExitTimer);
      if (err) {
        console.error('[Server] Error while closing HTTP server:', err);
        process.exit(1);
        return;
      }
      console.log('[Server] HTTP server closed cleanly.');
      process.exit(0);
    });

    server.closeIdleConnections?.();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void startServer();
