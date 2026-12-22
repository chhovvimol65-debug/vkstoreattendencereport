import { saveBlobWithPicker } from './fileSave';
import {
  CurrentUser,
  Employee,
  UserPermissionOverrides,
  UserRole,
} from '../types';

/**
 * Calculates geographical distance between two points in meters using Haversine formula
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Format numbers as money with thousand separators
 */
export function formatMoney(
  amount: number | string | undefined | null,
  currency: 'KHR' | 'USD' = 'KHR',
  exchangeRate: number = 4000
): string {
  const num = Number(amount) || 0;
  if (currency === 'USD') {
    const usd = num / (exchangeRate || 4000);
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${Math.round(num).toLocaleString('en-US')} ៛`;
}

/**
 * Format clock time (e.g. 08:30:15 AM)
 */
export function formatClockTime(date: Date = new Date()): string {
  let h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${m}:${s} ${ampm}`;
}

/**
 * Returns today's ISO date string: YYYY-MM-DD
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format date in Khmer locale
 */
export function formatKhmerDate(dateInput: string | Date): string {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    return d.toLocaleDateString('km-KH', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return String(dateInput);
  }
}

/**
 * Generates a clean human-readable ID
 */
export function generateUid(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${rand}`;
}

/**
 * Role-Based Access Control Matrix
 */
export const ROLE_ACCESS: Record<
  string,
  {
    views: Record<string, boolean>;
    actions: Record<string, boolean>;
  }
> = {
  admin: {
    views: {
      dashboard: true,
      scanner: true,
      leaves: true,
      dayoff: true,
      employees: true,
      departments: true,
      reports: true,
      my_reports: true,
      payroll: true,
      payslip: false,
      accounting: true,
      settings: true,
      personal_settings: true,
      auditlog: true,
    },
    actions: {
      emp_add: true,
      emp_edit: true,
      emp_delete: true,
      emp_toggle: true,
      emp_reset_device: true,
      dept_add: true,
      dept_edit: true,
      dept_delete: true,
      leave_create: true,
      leave_approve: true,
      dayoff_manage: true,
      dayoff_swap_request: true,
      payroll_generate: true,
      payroll_send: true,
      payroll_adjust: true,
      payroll_mod_history: true,
      payroll_finalize: true,
      loans_manage: true,
      payslip_review: true,
      accounting_write: true,
      settings_save: true,
      export: true,
    },
  },
  manager: {
    views: {
      dashboard: true,
      scanner: true,
      leaves: true,
      dayoff: true,
      employees: true,
      departments: true,
      reports: true,
      my_reports: true,
      payroll: false,
      payslip: true,
      accounting: false,
      settings: false,
      personal_settings: true,
      auditlog: false,
    },
    actions: {
      emp_add: true,
      emp_edit: true,
      emp_delete: false,
      emp_toggle: true,
      emp_reset_device: false,
      dept_add: true,
      dept_edit: true,
      dept_delete: false,
      leave_create: true,
      leave_approve: true,
      dayoff_manage: true,
      dayoff_swap_request: true,
      payroll_generate: false,
      payroll_send: false,
      payroll_adjust: false,
      payroll_mod_history: false,
      payroll_finalize: false,
      loans_manage: false,
      payslip_review: true,
      accounting_write: false,
      settings_save: false,
      export: true,
    },
  },
  finance: {
    views: {
      dashboard: true,
      scanner: true,
      leaves: true,
      dayoff: true,
      employees: false,
      departments: false,
      reports: false,
      my_reports: true,
      payroll: true,
      payslip: true,
      accounting: true,
      settings: false,
      personal_settings: true,
      auditlog: false,
    },
    actions: {
      emp_add: false,
      emp_edit: false,
      emp_delete: false,
      emp_toggle: false,
      emp_reset_device: false,
      dept_add: false,
      dept_edit: false,
      dept_delete: false,
      leave_create: true,
      leave_approve: false,
      dayoff_manage: false,
      dayoff_swap_request: true,
      payroll_generate: true,
      payroll_send: true,
      payroll_adjust: false,
      payroll_mod_history: true,
      payroll_finalize: false,
      loans_manage: false,
      payslip_review: true,
      accounting_write: true,
      settings_save: false,
      export: true,
    },
  },
  staff: {
    views: {
      dashboard: true,
      scanner: true,
      leaves: true,
      dayoff: true,
      employees: false,
      departments: false,
      reports: false,
      my_reports: true,
      payroll: false,
      payslip: true,
      accounting: false,
      settings: false,
      personal_settings: true,
      auditlog: false,
    },
    actions: {
      emp_add: false,
      emp_edit: false,
      emp_delete: false,
      emp_toggle: false,
      emp_reset_device: false,
      dept_add: false,
      dept_edit: false,
      dept_delete: false,
      leave_create: true,
      leave_approve: false,
      dayoff_manage: false,
      dayoff_swap_request: true,
      payroll_generate: false,
      payroll_send: false,
      payroll_adjust: false,
      payroll_mod_history: false,
      payroll_finalize: false,
      loans_manage: false,
      payslip_review: true,
      accounting_write: false,
      settings_save: false,
      export: true,
    },
  },
};

export type PermissionSubject =
  | UserRole
  | string
  | Employee
  | CurrentUser
  | null
  | undefined;

export interface PermissionMatrixViewItem {
  id: string;
  label: string;
  actions?: Array<{
    id: string;
    label: string;
  }>;
}

export interface PermissionMatrixGroup {
  id: 'operations' | 'hr' | 'finance' | 'system';
  title: string;
  views: PermissionMatrixViewItem[];
  extraActions?: Array<{
    id: string;
    label: string;
  }>;
}

export const PERMISSION_MATRIX_GROUPS: PermissionMatrixGroup[] = [
  {
    id: 'operations',
    title: 'វត្តមាន និងប្រតិបត្តិការ (Operations)',
    views: [
      { id: 'dashboard', label: 'ផ្ទាំងគ្រប់គ្រង (Dashboard)' },
      { id: 'scanner', label: 'កត់ត្រាវត្តមាន QR (QR Scanner)' },
      {
        id: 'leaves',
        label: 'សុំច្បាប់ឈប់សម្រាក (Leaves)',
        actions: [{ id: 'leave_approve', label: 'អនុម័ត / បដិសេធច្បាប់' }],
      },
      {
        id: 'dayoff',
        label: 'កាលវិភាគ Day Off (Day Off)',
        actions: [{ id: 'dayoff_manage', label: 'គ្រប់គ្រង និងកែ Day Off ក្រុម' }],
      },
      { id: 'reports', label: 'របាយការណ៍វត្តមាន (Reports)' },
    ],
  },
  {
    id: 'hr',
    title: 'ធនធានមនុស្ស (HR)',
    views: [
      {
        id: 'employees',
        label: 'គ្រប់គ្រងបុគ្គលិក (Employees)',
        actions: [
          { id: 'emp_add', label: 'បន្ថែមបុគ្គលិក' },
          { id: 'emp_edit', label: 'កែសម្រួលបុគ្គលិក' },
          { id: 'emp_toggle', label: 'បិទ / បើកគណនី' },
          { id: 'emp_delete', label: 'លុបបុគ្គលិក' },
          { id: 'emp_reset_device', label: 'Reset ឧបករណ៍' },
        ],
      },
      {
        id: 'departments',
        label: 'គ្រប់គ្រងនាយកដ្ឋាន (Departments)',
        actions: [
          { id: 'dept_add', label: 'បន្ថែមនាយកដ្ឋាន' },
          { id: 'dept_delete', label: 'លុបនាយកដ្ឋាន' },
        ],
      },
    ],
  },
  {
    id: 'finance',
    title: 'ប្រាក់ខែ និងគណនេយ្យ (Finance)',
    views: [
      {
        id: 'payroll',
        label: 'គណនាប្រាក់ខែ (Payroll)',
        actions: [
          { id: 'payroll_generate', label: 'គណនាប្រាក់ខែ' },
          { id: 'payroll_send', label: 'ផ្ញើ Pay Slip ទៅបុគ្គលិក' },
          { id: 'payroll_adjust', label: 'កែតម្រូវប្រាក់ខែ' },
          { id: 'payroll_mod_history', label: 'ប្រវត្តិកែតម្រូវប្រាក់ខែ' },
          { id: 'payroll_finalize', label: 'បិទបញ្ជីប្រាក់ខែ' },
          { id: 'loans_manage', label: 'គ្រប់គ្រងប្រាក់កម្ចីបុគ្គលិក' },
        ],
      },
      { id: 'payslip', label: 'Pay Slip ផ្ទាល់ខ្លួន (My Pay Slip)' },
      {
        id: 'accounting',
        label: 'គណនេយ្យ (Accounting)',
        actions: [{ id: 'accounting_write', label: 'កត់ត្រា / Void ចំណូល-ចំណាយ' }],
      },
    ],
  },
  {
    id: 'system',
    title: 'ប្រព័ន្ធ និងឯកសារ (System)',
    views: [
      {
        id: 'settings',
        label: 'ការកំណត់ប្រព័ន្ធ (Settings)',
        actions: [{ id: 'settings_save', label: 'រក្សាទុកការកំណត់ប្រព័ន្ធ' }],
      },
      { id: 'auditlog', label: 'កំណត់ត្រាសកម្មភាព (Audit Log)' },
    ],
    extraActions: [{ id: 'export', label: 'Export ទិន្នន័យ Excel (Export Excel)' }],
  },
];

function extractSubjectRoleAndOverrides(subject: PermissionSubject): {
  role: string;
  custom?: UserPermissionOverrides | null;
} {
  if (!subject) return { role: 'Staff' };
  if (typeof subject === 'string') return { role: subject || 'Staff' };
  if ('employee' in subject && subject.employee) {
    return {
      role: subject.employee.role || 'Staff',
      custom: subject.employee.custom_permissions,
    };
  }
  const emp = subject as Employee;
  return {
    role: emp.role || 'Staff',
    custom: emp.custom_permissions,
  };
}

export function getRoleDefaultPermissions(role: UserRole | string): {
  views: Record<string, boolean>;
  actions: Record<string, boolean>;
} {
  const r = (role || 'Staff').toLowerCase();
  const base = ROLE_ACCESS[r] || ROLE_ACCESS.staff;
  return {
    views: { ...base.views },
    actions: { ...base.actions },
  };
}

export function resolveUserPermissions(subject: PermissionSubject): {
  views: Record<string, boolean>;
  actions: Record<string, boolean>;
} {
  const { role, custom } = extractSubjectRoleAndOverrides(subject);
  const base = getRoleDefaultPermissions(role);
  return {
    views: {
      ...base.views,
      ...(custom?.views || {}),
    },
    actions: {
      ...base.actions,
      ...(custom?.actions || {}),
    },
  };
}

export function computeCustomPermissionDelta(
  role: UserRole | string,
  selectedViews: Record<string, boolean>,
  selectedActions: Record<string, boolean>
): UserPermissionOverrides | null {
  const base = getRoleDefaultPermissions(role);
  const viewsDiff: Record<string, boolean> = {};
  const actionsDiff: Record<string, boolean> = {};

  const allViewIds = new Set<string>([
    ...Object.keys(base.views),
    ...Object.keys(selectedViews),
  ]);
  allViewIds.forEach((viewId) => {
    const baseVal = Boolean(base.views[viewId]);
    const nextVal = Boolean(selectedViews[viewId]);
    if (nextVal !== baseVal) {
      viewsDiff[viewId] = nextVal;
    }
  });

  const allActionIds = new Set<string>([
    ...Object.keys(base.actions),
    ...Object.keys(selectedActions),
  ]);
  allActionIds.forEach((actionId) => {
    const baseVal = Boolean(base.actions[actionId]);
    const nextVal = Boolean(selectedActions[actionId]);
    if (nextVal !== baseVal) {
      actionsDiff[actionId] = nextVal;
    }
  });

  const hasViewDiff = Object.keys(viewsDiff).length > 0;
  const hasActionDiff = Object.keys(actionsDiff).length > 0;
  if (!hasViewDiff && !hasActionDiff) return null;

  return {
    ...(hasViewDiff ? { views: viewsDiff } : {}),
    ...(hasActionDiff ? { actions: actionsDiff } : {}),
  };
}

export function summarizePermissionDelta(
  emp: Pick<Employee, 'role' | 'custom_permissions'>
): { added: number; removed: number; totalCustom: number } {
  const custom = emp.custom_permissions;
  if (!custom) return { added: 0, removed: 0, totalCustom: 0 };

  const base = getRoleDefaultPermissions(emp.role);
  let added = 0;
  let removed = 0;

  if (custom.views) {
    for (const [k, v] of Object.entries(custom.views)) {
      const baseVal = Boolean(base.views[k]);
      const nextVal = Boolean(v);
      if (nextVal && !baseVal) added += 1;
      else if (!nextVal && baseVal) removed += 1;
    }
  }
  if (custom.actions) {
    for (const [k, v] of Object.entries(custom.actions)) {
      const baseVal = Boolean(base.actions[k]);
      const nextVal = Boolean(v);
      if (nextVal && !baseVal) added += 1;
      else if (!nextVal && baseVal) removed += 1;
    }
  }

  return { added, removed, totalCustom: added + removed };
}

export function parseCustomPermissionsMapJson(
  raw?: string | null
): Record<string, UserPermissionOverrides> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const cleaned: Record<string, UserPermissionOverrides> = {};
    for (const [empId, val] of Object.entries(parsed)) {
      if (!empId || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const obj = val as Record<string, unknown>;
      const views: Record<string, boolean> = {};
      const actions: Record<string, boolean> = {};
      if (obj.views && typeof obj.views === 'object' && !Array.isArray(obj.views)) {
        for (const [k, v] of Object.entries(obj.views as Record<string, unknown>)) {
          if (typeof v === 'boolean') views[k] = v;
        }
      }
      if (obj.actions && typeof obj.actions === 'object' && !Array.isArray(obj.actions)) {
        for (const [k, v] of Object.entries(obj.actions as Record<string, unknown>)) {
          if (typeof v === 'boolean') actions[k] = v;
        }
      }
      if (Object.keys(views).length > 0 || Object.keys(actions).length > 0) {
        cleaned[empId] = {
          ...(Object.keys(views).length > 0 ? { views } : {}),
          ...(Object.keys(actions).length > 0 ? { actions } : {}),
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function canUserView(subject: PermissionSubject, viewName: string): boolean {
  if ((viewName === 'personal_settings' || viewName === 'my_reports') && subject) return true;
  const resolved = resolveUserPermissions(subject);
  return Boolean(resolved.views[viewName]);
}

export function canUserDo(subject: PermissionSubject, action: string): boolean {
  const resolved = resolveUserPermissions(subject);
  return Boolean(resolved.actions[action]);
}

export function getFirstAllowedView(subject: PermissionSubject): string {
  const priorityOrder = [
    'dashboard',
    'scanner',
    'leaves',
    'dayoff',
    'payslip',
    'employees',
    'departments',
    'reports',
    'payroll',
    'accounting',
    'settings',
    'auditlog',
  ];
  return priorityOrder.find((viewId) => canUserView(subject, viewId)) || 'scanner';
}

/**
 * Staff, Finance, and Manager must verify Office QR + Real GPS + Single-Device Binding.
 * Admin is exempt for management/testing.
 */
export function requiresStrictAttendance(role: UserRole | string): boolean {
  return (role || 'Staff').toLowerCase() !== 'admin';
}

/**
 * Export table or array of objects to Excel file (.xlsx)
 */
export function exportToExcel(
  data: Record<string, unknown>[],
  filename: string,
  sheetName: string = 'ទិន្នន័យ'
): void {
  void (async () => {
    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS = ExcelJSModule.default ?? (ExcelJSModule as unknown as typeof import('exceljs'));
      const workbook = new ExcelJS.Workbook();
      const safeSheetName = (sheetName || 'ទិន្នន័យ').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
      const sheet = workbook.addWorksheet(safeSheetName);

      if (Array.isArray(data) && data.length > 0) {
        const headerSet = new Set<string>();
        data.forEach((row) => {
          Object.keys(row || {}).forEach((k) => headerSet.add(k));
        });
        const headers = Array.from(headerSet);

        const headerRow = sheet.addRow(headers);
        headerRow.font = { bold: true };

        data.forEach((row) => {
          sheet.addRow(headers.map((h) => row?.[h] ?? ''));
        });

        headers.forEach((h, idx) => {
          let maxLen = h.length;
          data.forEach((row) => {
            const valStr = String(row?.[h] ?? '');
            if (valStr.length > maxLen) maxLen = valStr.length;
          });
          sheet.getColumn(idx + 1).width = Math.min(48, Math.max(12, maxLen + 4));
        });
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      await saveBlobWithPicker(blob, {
        suggestedName: `${filename}.xlsx`,
        description: 'Excel Workbook (*.xlsx)',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extensions: ['.xlsx'],
      });
    } catch (error) {
      console.error('Failed to export Excel:', error);
    }
  })();
}

/**
 * Generates and persists a stable per-browser device identifier for Single-Device Binding
 */
export function getOrCreateDeviceId(): string {
  const STORAGE_KEY = 'sa_device_id';
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing && existing.trim().length > 6) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12).toUpperCase()
        : `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const deviceId = `DEV-${randomPart}`;
    localStorage.setItem(STORAGE_KEY, deviceId);
    return deviceId;
  } catch {
    return 'DEV-SESSION-ONLY';
  }
}

/**
 * Returns a concise human-readable label for the current browser/device
 */
export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';

  let os = 'Desktop';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os} · ${browser}`;
}

/**
 * Normalizes Cambodian or international phone numbers into E.164 format (e.g. "012 345 678" -> "+85512345678")
 */
export function normalizeCambodiaPhone(input: string): string {
  const raw = (input || '').trim();
  if (!raw) return '';

  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  if (hasPlus) {
    // Handle accidental "+855012..." -> "+85512..."
    if (digits.startsWith('8550') && digits.length >= 11) {
      return `+855${digits.slice(4)}`;
    }
    return `+${digits}`;
  }

  if (digits.startsWith('00855')) {
    const rest = digits.slice(5);
    return `+855${rest.startsWith('0') ? rest.slice(1) : rest}`;
  }

  if (digits.startsWith('855')) {
    const rest = digits.slice(3);
    return `+855${rest.startsWith('0') ? rest.slice(1) : rest}`;
  }

  if (digits.startsWith('0')) {
    return `+855${digits.slice(1)}`;
  }

  return `+855${digits}`;
}

/**
 * Validates normalized E.164 phone number format
 */
export function isValidPhoneE164(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test((phone || '').trim());
}

