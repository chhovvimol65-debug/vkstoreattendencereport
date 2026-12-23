import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSafeSupabaseClientArgs } from '../config/supabaseEnv.ts';
import {
  buildDailyAttendanceSummaryMessage,
  buildExecutiveDailyReportData,
  escapeTelegramHtml,
  getPhnomPenhDateAndTime,
} from '../services/dailyReport.ts';
import {
  renderExecutiveDailyPdfPages,
  type CanvasSurfaceFactory,
} from '../services/dailyReportPdf.ts';
import {
  buildAccountingDailyReportData,
  buildDailyAccountingTelegramMessage,
  type AccountingPdfPayload,
} from '../services/accountingReport.ts';
import { renderAccountingPdfPages } from '../services/accountingPdf.ts';
import { parseDayOffConfigFromSettings } from '../services/dayOff.ts';
import {
  getShiftLabel,
  normalizeEmployeeShiftMode,
  normalizeShiftId,
  parseAttendanceShiftTagsMap,
  parseCompanyShiftConfig,
  parseEmployeeShiftsMap,
  parseEmployeeWeeklySchedulesMap,
} from '../services/shifts.ts';
import { verifyCronRequest } from '../utils/cronAuth.ts';
import {
  fetchGoogleSheetCsvSafely,
  isAllowedGoogleSheetsCsvUrl,
} from '../utils/googleSheetUrl.ts';
import { validateTelegramNotifyPolicy } from '../utils/telegramPolicy.ts';
import {
  checkTelegramRateLimitPersistent,
  type RateLimitSupabaseClientLike,
} from '../utils/telegramRateLimit.ts';
import type {
  AccountingDivisionId,
  AccountingEntry,
  AttendanceRecord,
  Employee,
  LeaveRequest,
  ShiftId,
} from '../types/index.ts';

export interface ServerRequestLike extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

export interface ServerResponseLike extends ServerResponse {
  status?: (code: number) => ServerResponseLike;
  json?: (body: unknown) => void;
}

export const MISSING_SERVICE_ROLE_MSG =
  'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅក្នុង Server Environment Variables ទេ — សូមចូលទៅ Vercel → Project Settings → Environment Variables បន្ថែម SUPABASE_SERVICE_ROLE_KEY (យកពី Supabase → Project Settings → API → service_role) រួចចុច Redeploy។';

const FONT_FILES: Array<[string, string]> = [
  ['NotoSansKhmer-Regular.ttf', 'Noto Sans Khmer'],
  ['NotoSansKhmer-Bold.ttf', 'Noto Sans Khmer'],
  ['NotoSerifKhmer-Regular.ttf', 'Noto Serif Khmer'],
  ['NotoSerifKhmer-Bold.ttf', 'Noto Serif Khmer'],
];

export function resolveFontCandidates(fileName: string): string[] {
  return [
    path.resolve(process.cwd(), 'assets/fonts', fileName),
    `/usr/share/fonts/truetype/noto/${fileName}`,
  ];
}

let fontsRegistered = false;
let schedulerInFlightDate: string | null = null;
let accountingSchedulerInFlightDate: string | null = null;

export interface ServerSupabaseContext {
  isProduction: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
  hasServiceRole: boolean;
  supabaseConfigured: boolean;
  supabaseErrorMessage: string;
  supabase: SupabaseClient;
}

export function createServerSupabaseContext(): ServerSupabaseContext {
  const isProduction = process.env.NODE_ENV === 'production';
  const { url, anonKey, env } = getSafeSupabaseClientArgs();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const hasServiceRole = Boolean(serviceRoleKey);

  const clientKey = isProduction
    ? serviceRoleKey || 'missing-service-role-key'
    : serviceRoleKey || anonKey || 'missing-anon-key';

  const supabase = createClient(url || 'https://placeholder.supabase.co', clientKey);

  return {
    isProduction,
    supabaseUrl: url,
    supabaseAnonKey: anonKey,
    serviceRoleKey,
    hasServiceRole,
    supabaseConfigured: env.isConfigured,
    supabaseErrorMessage: env.errorMessage ?? '',
    supabase,
  };
}

export function sendJson(res: ServerResponseLike, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      statusRes.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function handleOptionsPreflight(req: ServerRequestLike, res: ServerResponseLike): boolean {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export async function parseJsonBody<T extends Record<string, unknown>>(
  req: ServerRequestLike
): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        return parsed && typeof parsed === 'object' ? (parsed as T) : ({} as T);
      } catch {
        return {} as T;
      }
    }
    if (typeof req.body === 'object') {
      return req.body as T;
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 512 * 1024;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes <= MAX_BYTES) {
        chunks.push(buf);
      }
    });
    req.on('end', () => {
      if (chunks.length === 0 || totalBytes > MAX_BYTES) {
        resolve({} as T);
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({} as T);
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as T) : ({} as T));
      } catch {
        resolve({} as T);
      }
    });
    req.on('error', () => resolve({} as T));
  });
}

function getQueryParam(req: ServerRequestLike, key: string): string {
  const fromQuery = req.query?.[key];
  if (Array.isArray(fromQuery)) {
    return String(fromQuery[0] ?? '').trim();
  }
  if (typeof fromQuery === 'string') {
    return fromQuery.trim();
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return (parsed.searchParams.get(key) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

function ensureBackendEnvReady(
  ctx: ServerSupabaseContext,
  res: ServerResponseLike,
  routeTag: string
): boolean {
  if (!ctx.supabaseConfigured) {
    console.error(`[${routeTag}][CONFIG] ${ctx.supabaseErrorMessage}`);
    sendJson(res, 503, {
      success: false,
      code: 'MISSING_SUPABASE_ENV',
      message: ctx.supabaseErrorMessage,
    });
    return false;
  }
  if (ctx.isProduction && !ctx.hasServiceRole) {
    console.error(
      `[${routeTag}][CRITICAL] Blocked request in production because SUPABASE_SERVICE_ROLE_KEY is missing.`
    );
    sendJson(res, 503, {
      success: false,
      code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
      message: MISSING_SERVICE_ROLE_MSG,
    });
    return false;
  }
  return true;
}

export async function fetchSupabaseSettingsMap(
  supabase: SupabaseClient
): Promise<Record<string, string>> {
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

export async function upsertSupabaseSetting(
  supabase: SupabaseClient,
  configName: string,
  configValue: string
): Promise<void> {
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

export interface VerifiedActor {
  emp_id: string;
  role: string;
  isAdmin: boolean;
}

function extractActorCredentials(
  req: ServerRequestLike,
  body: Record<string, unknown>
): { actorEmpId: string; actorDeviceId: string; bearerToken: string } {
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
      getQueryParam(req, 'actorEmpId') ??
      ''
  ).trim();
  const actorDeviceId = String(
    body.actorDeviceId ??
      (Array.isArray(headerDev) ? headerDev[0] : headerDev) ??
      getQueryParam(req, 'actorDeviceId') ??
      ''
  ).trim();

  return { actorEmpId, actorDeviceId, bearerToken };
}

function isMissingSessionRpcError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  const msg = err.message || '';
  return (
    err.code === 'PGRST202' ||
    (err.code === '42883' && /function .* does not exist/i.test(msg)) ||
    /could not find the function|function .* does not exist/i.test(msg)
  );
}

export async function verifyServerActor(
  ctx: ServerSupabaseContext,
  req: ServerRequestLike,
  body: Record<string, unknown> = {},
  options?: {
    allowedRoles?: string[];
    customViewKey?: string;
    customActionKey?: string;
    settingsMap?: Record<string, string>;
  }
): Promise<{ ok: true; actor: VerifiedActor } | { ok: false; status: number; message: string }> {
  const { actorEmpId, actorDeviceId, bearerToken } = extractActorCredentials(req, body);
  const actorToken = bearerToken || actorDeviceId;
  if (!actorEmpId || !actorToken) {
    return {
      ok: false,
      status: 401,
      message: 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។',
    };
  }

  const { data: sessionRpcData, error: sessionRpcErr } = await ctx.supabase.rpc(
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

  if (ctx.hasServiceRole) {
    const { data: empRows, error: empErr } = await ctx.supabase
      .from('employees')
      .select('emp_id, role, status, bound_device_id')
      .eq('emp_id', actorEmpId)
      .limit(1);
    if (!empErr && Array.isArray(empRows) && empRows.length > 0) {
      actorRow = empRows[0];
    }
  }

  if (!actorRow) {
    const { data: pubRows } = await ctx.supabase
      .from('employees_public')
      .select('emp_id, role, status, bound_device_id')
      .eq('emp_id', actorEmpId)
      .limit(1);
    if (Array.isArray(pubRows) && pubRows.length > 0) {
      actorRow = pubRows[0];
    } else {
      const { data: rpcRows } = await ctx.supabase.rpc('get_employees_public');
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
        // Keep role fallback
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

export function normalizeServerEmployeeRole(raw: unknown): Employee['role'] {
  const rawRole = String(raw || 'Staff').trim().toLowerCase();
  if (rawRole === 'admin') return 'Admin';
  if (rawRole === 'manager') return 'Manager';
  if (rawRole === 'finance') return 'Finance';
  return 'Staff';
}

export function normalizeServerAttendanceStatus(raw: unknown): AttendanceRecord['status'] {
  const rawStatus = String(raw || 'Present').trim().toLowerCase();
  if (rawStatus === 'late') return 'Late';
  if (rawStatus === 'half day' || rawStatus === 'half_day') return 'Half Day';
  if (rawStatus === 'on leave' || rawStatus === 'on_leave') return 'On Leave';
  return 'Present';
}

export async function fetchLiveAttendanceSnapshot(
  supabase: SupabaseClient,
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
          role: normalizeServerEmployeeRole(e.role),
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
          status: normalizeServerAttendanceStatus(a.status),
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

export async function fetchLiveAccountingEntries(
  supabase: SupabaseClient
): Promise<AccountingEntry[]> {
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

export async function postTelegramMessage(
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
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (data.ok) {
      return {
        success: true,
        message: 'បានផ្ញើសារជូនដំណឹងតាម Telegram ដោយជោគជ័យ!',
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

export async function postTelegramDocument(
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
      signal: AbortSignal.timeout(15_000),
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

async function createNodeCanvasSurfaceFactory(): Promise<CanvasSurfaceFactory> {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  if (!fontsRegistered) {
    fontsRegistered = true;
    for (const [fileName, family] of FONT_FILES) {
      const fontPath = resolveFontCandidates(fileName).find((candidate) => fs.existsSync(candidate));
      if (!fontPath) {
        console.warn(`[Fonts] Could not find bundled or system font: ${fileName}`);
        continue;
      }
      try {
        GlobalFonts.registerFromPath(fontPath, family);
      } catch (err) {
        console.warn(`[Fonts] Could not register ${fontPath}:`, err);
      }
    }
  }

  return (width: number, height: number) => {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    return {
      ctx,
      toJpegDataUrl: (quality = 0.92) => canvas.toDataURL('image/jpeg', quality),
    };
  };
}

async function createServerExecutivePdfBuffer(
  execData: ReturnType<typeof buildExecutiveDailyReportData>
): Promise<{ arrayBuffer: ArrayBuffer; filename: string }> {
  const surfaceFactory = await createNodeCanvasSurfaceFactory();
  const rendered = await renderExecutiveDailyPdfPages(execData, surfaceFactory, {
    fontFamilyKhmer: '"Noto Sans Khmer", "Noto Sans", "DejaVu Sans", sans-serif',
    fontFamilyMono: '"JetBrains Mono", "DejaVu Sans Mono", monospace',
  });
  return {
    arrayBuffer: rendered.pdf.output('arraybuffer'),
    filename: rendered.filename,
  };
}

async function createServerAccountingPdfBuffer(
  payload: AccountingPdfPayload,
  targetDate: string
): Promise<{ arrayBuffer: ArrayBuffer; filename: string }> {
  const surfaceFactory = await createNodeCanvasSurfaceFactory();
  const rendered = await renderAccountingPdfPages(payload, surfaceFactory, {
    fontFamilyKhmer: '"Noto Sans Khmer", "Noto Sans", "DejaVu Sans", sans-serif',
    fontFamilyMono: '"JetBrains Mono", "DejaVu Sans Mono", monospace',
  });
  return {
    arrayBuffer: rendered.pdf.output('arraybuffer'),
    filename: `Accounting-Report-${targetDate}.pdf`,
  };
}

export async function sendDailyTelegramReportBundle(params: {
  supabase: SupabaseClient;
  token: string;
  chatId: string;
  storeName: string;
  isManual: boolean;
  settingsMapOverride?: Record<string, string>;
}): Promise<{ success: boolean; message: string; sentDate: string; filename?: string }> {
  const clock = getPhnomPenhDateAndTime();
  const settingsMap = params.settingsMapOverride ?? (await fetchSupabaseSettingsMap(params.supabase));
  const snapshot = await fetchLiveAttendanceSnapshot(params.supabase, clock.dateStr, settingsMap);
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

  try {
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
  } catch (pdfErr: unknown) {
    const pdfMsg = pdfErr instanceof Error ? pdfErr.message : 'PDF render unavailable';
    return {
      success: false,
      message: `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${pdfMsg}`,
      sentDate: clock.dateStr,
    };
  }
}

export async function sendDailyAccountingReportBundle(params: {
  supabase: SupabaseClient;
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
  const entries = params.entriesOverride ?? (await fetchLiveAccountingEntries(params.supabase));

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

  try {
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
  } catch (pdfErr: unknown) {
    const pdfMsg = pdfErr instanceof Error ? pdfErr.message : 'PDF render unavailable';
    return {
      success: false,
      message: `បានផ្ញើសារសង្ខេបរួច តែផ្ញើ PDF បរាជ័យ: ${pdfMsg}`,
      sentDate: targetDate,
    };
  }
}

export type CronTaskOutcome = {
  status: 'sent' | 'skipped';
  reason: string;
  date: string;
  filename?: string;
};

export async function runScheduledDailyReportCheck(
  ctx: ServerSupabaseContext = createServerSupabaseContext()
): Promise<CronTaskOutcome> {
  const clock = getPhnomPenhDateAndTime();
  if (!ctx.supabaseConfigured) {
    return { status: 'skipped', reason: 'missing_supabase_env', date: clock.dateStr };
  }
  if (ctx.isProduction && !ctx.hasServiceRole) {
    return { status: 'skipped', reason: 'missing_service_role_key', date: clock.dateStr };
  }
  if (schedulerInFlightDate === clock.dateStr) {
    return { status: 'skipped', reason: 'in_flight', date: clock.dateStr };
  }

  try {
    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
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
      supabase: ctx.supabase,
      token,
      chatId,
      storeName: settingsMap.Store_Name || 'VK Store Phnom Penh',
      isManual: false,
      settingsMapOverride: settingsMap,
    });

    if (result.success) {
      await upsertSupabaseSetting(ctx.supabase, 'Daily_Report_Last_Sent_Date', clock.dateStr);
      await ctx.supabase.from('audit_log').insert({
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
    }

    console.warn('[DailyTelegramScheduler] Failed to send:', result.message);
    return {
      status: 'skipped',
      reason: 'send_failed',
      date: clock.dateStr,
      filename: result.filename,
    };
  } catch (err) {
    console.warn('[DailyTelegramScheduler] Check error:', err);
    return { status: 'skipped', reason: 'error', date: clock.dateStr };
  } finally {
    schedulerInFlightDate = null;
  }
}

export async function runScheduledAccountingReportCheck(
  ctx: ServerSupabaseContext = createServerSupabaseContext()
): Promise<CronTaskOutcome> {
  const clock = getPhnomPenhDateAndTime();
  if (!ctx.supabaseConfigured) {
    return { status: 'skipped', reason: 'missing_supabase_env', date: clock.dateStr };
  }
  if (ctx.isProduction && !ctx.hasServiceRole) {
    return { status: 'skipped', reason: 'missing_service_role_key', date: clock.dateStr };
  }
  if (accountingSchedulerInFlightDate === clock.dateStr) {
    return { status: 'skipped', reason: 'in_flight', date: clock.dateStr };
  }

  try {
    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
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
      supabase: ctx.supabase,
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
      await upsertSupabaseSetting(
        ctx.supabase,
        'Accounting_Daily_Report_Last_Sent_Date',
        clock.dateStr
      );
      await ctx.supabase.from('audit_log').insert({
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
    }

    console.warn('[AccountingTelegramScheduler] Failed to send:', result.message);
    return {
      status: 'skipped',
      reason: 'send_failed',
      date: clock.dateStr,
      filename: result.filename,
    };
  } catch (err) {
    console.warn('[AccountingTelegramScheduler] Check error:', err);
    return { status: 'skipped', reason: 'error', date: clock.dateStr };
  } finally {
    accountingSchedulerInFlightDate = null;
  }
}

export function handleHealthRequest(req: ServerRequestLike, res: ServerResponseLike): void {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  const ctx = createServerSupabaseContext();
  const clock = getPhnomPenhDateAndTime();
  sendJson(res, 200, {
    ok: true,
    phnomPenhDate: clock.dateStr,
    phnomPenhTime: clock.timeHHMM,
    hasServiceRole: ctx.hasServiceRole,
    supabaseConfigured: ctx.supabaseConfigured,
    cronConfigured: Boolean((process.env.CRON_SECRET || '').trim()),
  });
}

export async function handleCronTickRequest(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  const auth = verifyCronRequest(req.headers, process.env.CRON_SECRET);
  if (!auth.ok) {
    sendJson(res, auth.status, {
      success: false,
      code: auth.code,
      message: auth.message,
    });
    return;
  }

  const ctx = createServerSupabaseContext();
  if (!ensureBackendEnvReady(ctx, res, 'api/cron/tick')) return;

  const clock = getPhnomPenhDateAndTime();
  const [attendance, accounting] = await Promise.all([
    runScheduledDailyReportCheck(ctx),
    runScheduledAccountingReportCheck(ctx),
  ]);

  sendJson(res, 200, {
    ok: true,
    phnomPenhDate: clock.dateStr,
    phnomPenhTime: clock.timeHHMM,
    attendance,
    accounting,
  });
}

export async function handleTelegramNotifyRequest(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    const ctx = createServerSupabaseContext();
    if (!ensureBackendEnvReady(ctx, res, 'api/telegram/notify')) return;

    const body = await parseJsonBody<{
      botType?: 'attendance' | 'accounting';
      purpose?: string;
      message?: string;
      chatId?: string;
      token?: string;
      actorEmpId?: string;
      actorDeviceId?: string;
    }>(req);

    const auth = await verifyServerActor(ctx, req, body);
    if (!auth.ok) {
      sendJson(res, auth.status, { success: false, message: auth.message });
      return;
    }

    const rateResult = await checkTelegramRateLimitPersistent({
      supabase: ctx.supabase as unknown as RateLimitSupabaseClientLike,
      hasServiceRole: ctx.hasServiceRole,
      empId: auth.actor.emp_id,
      role: auth.actor.role,
      isAdmin: auth.actor.isAdmin,
    });
    if (!rateResult.allowed) {
      sendJson(res, 429, {
        success: false,
        message: 'អ្នកបានផ្ញើសារជូនដំណឹងញឹកញាប់ពេក។ សូមរង់ចាំ ១ នាទីសិន។',
      });
      return;
    }

    const message = String(body.message || '').trim();
    if (!message) {
      sendJson(res, 400, { success: false, message: 'Message body is required.' });
      return;
    }
    if (message.length > 4096) {
      sendJson(res, 400, {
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
      sendJson(res, policyCheck.status, { success: false, message: policyCheck.message });
      return;
    }

    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
    const isAccounting = body.botType === 'accounting';
    const savedToken =
      (isAccounting
        ? settingsMap.Accounting_Telegram_Bot_Token
        : settingsMap.Telegram_Bot_Token) || '';
    const savedChatId =
      (isAccounting
        ? settingsMap.Accounting_Telegram_Chat_ID
        : settingsMap.Telegram_Chat_ID) || '';

    const resolvedToken = (
      auth.actor.isAdmin && body.token?.trim() ? body.token.trim() : savedToken
    ).trim();
    const resolvedChatId = (
      auth.actor.isAdmin && body.chatId?.trim() ? body.chatId.trim() : savedChatId
    ).trim();

    if (!resolvedToken || !resolvedChatId) {
      sendJson(res, 400, {
        success: false,
        message: isAccounting
          ? 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។'
          : 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      });
      return;
    }

    const tgRes = await postTelegramMessage(resolvedToken, resolvedChatId, message);
    sendJson(res, tgRes.success ? 200 : 502, tgRes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    sendJson(res, 500, {
      success: false,
      message: `Telegram Proxy Server Error: ${msg}`,
    });
  }
}

export async function handleTelegramDailyReportRequest(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    const ctx = createServerSupabaseContext();
    if (!ensureBackendEnvReady(ctx, res, 'api/telegram/daily-report')) return;

    const body = await parseJsonBody<{
      token?: string;
      chatId?: string;
      storeName?: string;
      isManual?: boolean;
      actorEmpId?: string;
      actorDeviceId?: string;
    }>(req);

    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
    const auth = await verifyServerActor(ctx, req, body, {
      allowedRoles: ['admin', 'manager'],
      customViewKey: 'reports',
      settingsMap,
    });
    if (!auth.ok) {
      sendJson(res, auth.status, { success: false, message: auth.message });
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
      sendJson(res, 400, {
        success: false,
        message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      });
      return;
    }

    const tgRes = await sendDailyTelegramReportBundle({
      supabase: ctx.supabase,
      token,
      chatId,
      storeName,
      isManual: body.isManual ?? true,
      settingsMapOverride: settingsMap,
    });
    sendJson(res, tgRes.success ? 200 : 502, tgRes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    sendJson(res, 500, { success: false, message: msg });
  }
}

export async function handleTelegramAccountingReportRequest(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    const ctx = createServerSupabaseContext();
    if (!ensureBackendEnvReady(ctx, res, 'api/telegram/accounting-report')) return;

    const body = await parseJsonBody<{
      token?: string;
      chatId?: string;
      storeName?: string;
      dateStr?: string;
      isManual?: boolean;
      entries?: AccountingEntry[];
      actorEmpId?: string;
      actorDeviceId?: string;
    }>(req);

    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
    const auth = await verifyServerActor(ctx, req, body, {
      allowedRoles: ['admin', 'manager', 'finance'],
      customViewKey: 'accounting',
      settingsMap,
    });
    if (!auth.ok) {
      sendJson(res, auth.status, { success: false, message: auth.message });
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
      sendJson(res, 400, {
        success: false,
        message: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
      });
      return;
    }

    const tgRes = await sendDailyAccountingReportBundle({
      supabase: ctx.supabase,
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
        !ctx.hasServiceRole && Array.isArray(body.entries) ? body.entries : undefined,
    });
    sendJson(res, tgRes.success ? 200 : 502, tgRes);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    sendJson(res, 500, { success: false, message: msg });
  }
}

export function parseCategoriesFromGoogleSheetCsvText(text: string): {
  income: string[];
  expense: string[];
  all: string[];
} {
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

  return {
    income: Array.from(incomeSet),
    expense: Array.from(expenseSet),
    all: Array.from(allSet),
  };
}

export async function handleGoogleSheetCategoriesRequest(
  req: ServerRequestLike,
  res: ServerResponseLike
): Promise<void> {
  if (handleOptionsPreflight(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    const ctx = createServerSupabaseContext();
    if (!ensureBackendEnvReady(ctx, res, 'api/accounting/google-sheet-categories')) return;

    const settingsMap = await fetchSupabaseSettingsMap(ctx.supabase);
    const auth = await verifyServerActor(ctx, req, {}, {
      allowedRoles: ['admin', 'manager', 'finance'],
      customViewKey: 'accounting',
      settingsMap,
    });
    if (!auth.ok) {
      sendJson(res, auth.status, { success: false, message: auth.message });
      return;
    }

    const rawInput = getQueryParam(req, 'url');
    if (!rawInput) {
      sendJson(res, 400, {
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
        sendJson(res, 400, {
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
      sendJson(res, 400, {
        success: false,
        message: 'ទម្រង់ Link របស់ Google Sheet មិនត្រឹមត្រូវទេ។ សូមប្រើ Link ពេញ ឬ Published CSV URL។',
      });
      return;
    }

    if (!isAllowedGoogleSheetsCsvUrl(csvUrl)) {
      sendJson(res, 400, {
        success: false,
        message: 'URL Google Sheet មិនត្រឹមត្រូវតាមស្តង់ដារសុវត្ថិភាពទេ។',
      });
      return;
    }

    const fetchResult = await fetchGoogleSheetCsvSafely(csvUrl);
    if (fetchResult.ok === false) {
      sendJson(res, fetchResult.status, {
        success: false,
        message: fetchResult.message,
      });
      return;
    }

    const text = fetchResult.text;
    if (/^\s*<!doctype\s+html/i.test(text) || /<html[\s>]/i.test(text.slice(0, 400))) {
      sendJson(res, 403, {
        success: false,
        message:
          'Google Sheet នេះជាឯកសារឯកជន។ សូមបើក Share "Anyone with the link can view" ឬ File → Share → Publish to web (CSV)។',
      });
      return;
    }

    const parsed = parseCategoriesFromGoogleSheetCsvText(text);
    if (parsed.all.length === 0) {
      sendJson(res, 404, {
        success: false,
        message: 'រកមិនឃើញឈ្មោះចំណាត់ថ្នាក់ (Category) នៅក្នុង Google Sheet នេះទេ។',
      });
      return;
    }

    sendJson(res, 200, {
      success: true,
      income: parsed.income,
      expense: parsed.expense,
      all: parsed.all,
      count: parsed.all.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    sendJson(res, 500, {
      success: false,
      message: `បរាជ័យក្នុងការទាញ Google Sheets: ${msg}`,
    });
  }
}
