import type {
  AccountingDivisionId,
  Employee,
  LeaveRequest,
  SystemSettings,
  UserRole,
} from '../../types';
import { DEFAULT_MAX_CONCURRENT_DAY_OFF, DEFAULT_MONTHLY_DAY_OFF_QUOTA } from '../dayOff';
import { DEFAULT_COMPANY_SHIFT_CONFIG } from '../shifts';
import type { RpcActionResponse } from './internalTypes';

// Default initial settings
export const DEFAULT_SETTINGS: SystemSettings = {
  Store_Name: 'VK Store Phnom Penh',
  Store_Phone: '012 345 678',
  Store_Address: 'មហាវិថីព្រះនរោត្តម រាជធានីភ្នំពេញ កម្ពុជា',
  Store_Latitude: '11.556400',
  Store_Longitude: '104.928200',
  Allowed_Radius_Meters: '150',
  Max_GPS_Accuracy_Meters: '300',
  Office_QR_Secret: '',
  Office_QR_Allow_Static: 'false',
  Telegram_Bot_Token: '',
  Telegram_Chat_ID: '',
  Daily_Report_Enabled: 'false',
  Daily_Report_Time: '18:00',
  Daily_Report_Last_Sent_Date: '',
  Currency_Code: 'KHR',
  Currency_Symbol: '៛',
  Exchange_Rate: '4000',
  Payslip_Approval_Hours: '48',
  Payslip_Unlock_Extra_Hours: '24',
  Accounting_Div_1_Name: 'VK',
  Accounting_Div_2_Name: 'VK អាវ',
  Accounting_Div_3_Name: 'VK ឡាន',
  Accounting_Category_Sheet_Url: '',
  Accounting_Telegram_Bot_Token: '',
  Accounting_Telegram_Chat_ID: '',
  Accounting_Daily_Report_Enabled: 'false',
  Accounting_Daily_Report_Time: '18:00',
  Accounting_Daily_Report_Last_Sent_Date: '',
  Day_Off_Monthly_Quota: String(DEFAULT_MONTHLY_DAY_OFF_QUOTA),
  Day_Off_Max_Concurrent: String(DEFAULT_MAX_CONCURRENT_DAY_OFF),
  Day_Off_Selection_Mode: 'auto',
  Day_Off_Weekly_Defaults_Json: '{}',
  Day_Off_Overrides_Json: '[]',
  Day_Off_Swaps_Json: '[]',
  Day_Off_Monthly_Submissions_Json: '[]',
  User_Custom_Permissions_Json: '{}',
  Shift_Schedule_Config_Json: JSON.stringify(DEFAULT_COMPANY_SHIFT_CONFIG),
  Employee_Shifts_Json: '{}',
  Employee_Weekly_Schedules_Json: '{}',
  Attendance_Shift_Tags_Json: '{}',
};

export function normalizeDivision(val: unknown): AccountingDivisionId {
  const s = String(val ?? '').trim();
  if (s === 'div2' || s === 'VK អាវ') return 'div2';
  if (s === 'div3' || s === 'VK ឡាន') return 'div3';
  return 'div1';
}

export function asStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (val === null || val === undefined) return fallback;
  return String(val);
}

export function asOptStr(val: unknown, fallback?: string): string | undefined {
  if (val === null || val === undefined || val === '') return fallback;
  return typeof val === 'string' ? val : String(val);
}

export function asNullableStr(val: unknown, fallback: string | null = null): string | null {
  if (val === undefined) return fallback;
  if (val === null || val === '') return null;
  return typeof val === 'string' ? val : String(val);
}

export function parseRpcActionResponse(data: unknown): RpcActionResponse | null {
  if (!data || typeof data !== 'object') return null;
  return data as RpcActionResponse;
}

export function asUserRole(val: unknown, fallback: UserRole): UserRole {
  const normalized = String(val ?? '').trim().toLowerCase();
  if (normalized === 'admin') return 'Admin';
  if (normalized === 'manager') return 'Manager';
  if (normalized === 'finance') return 'Finance';
  if (normalized === 'staff') return 'Staff';
  return fallback;
}

export function asGender(val: unknown, fallback: Employee['gender']): Employee['gender'] {
  return val === 'Male' || val === 'Female' || val === 'Other' ? val : fallback;
}

export function asLeaveType(val: unknown): LeaveRequest['leave_type'] {
  return val === 'Annual' ||
    val === 'Sick' ||
    val === 'Unpaid' ||
    val === 'Maternity' ||
    val === 'Other'
    ? val
    : 'Sick';
}

export function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST204' ||
    err.code === '42703' ||
    /column .* does not exist|could not find .* column|schema cache/i.test(err.message || '')
  );
}

export function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    /could not find the table|relation .* does not exist/i.test(err.message || '')
  );
}

export function isMissingFunctionError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = err.message || '';
  return (
    err.code === 'PGRST202' ||
    (err.code === '42883' && /function .* does not exist/i.test(msg)) ||
    /could not find the function|function .* does not exist/i.test(msg)
  );
}

export function safeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function parseClockToSeconds(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hours = Number.parseInt(m[1], 10);
  const mins = Number.parseInt(m[2], 10);
  const secs = m[3] ? Number.parseInt(m[3], 10) : 0;
  const period = m[4]?.toUpperCase();
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59 || secs < 0 || secs > 59) return null;
  return hours * 3600 + mins * 60 + secs;
}

export function calculateWorkHours(checkInStr?: string | null, checkOutStr?: string | null): number {
  const start = parseClockToSeconds(checkInStr);
  const end = parseClockToSeconds(checkOutStr);
  if (start === null || end === null) return 0;
  let diff = end - start;
  if (diff < 0) diff += 24 * 3600;
  return Number((diff / 3600).toFixed(2));
}
