import type { CurrentUser, Employee, SystemSettings } from '../../types';

// Helper to access LocalStorage with fallback
export function loadFromStorage<T>(key: string, defaultValue: T): T {
  try {
    const item = localStorage.getItem(`sa_${key}`);
    return item ? JSON.parse(item) : defaultValue;
  } catch {
    return defaultValue;
  }
}

export const SECRET_SETTING_KEYS = new Set([
  'Office_QR_Secret',
  'Telegram_Bot_Token',
  'Accounting_Telegram_Bot_Token',
]);

export function sanitizeEmployeeForStorage(emp: Employee): Employee {
  const hasPin = Boolean(
    emp.has_pin || (emp.login_pin && /^\d{6}$/.test(String(emp.login_pin).trim()))
  );
  const copy: Employee = { ...emp, has_pin: hasPin };
  delete copy.login_pin;
  return copy;
}

export function sanitizeValueForStorage<T>(key: string, value: T): T {
  if (key === 'settings' && value && typeof value === 'object') {
    const s = { ...(value as unknown as SystemSettings) };
    s.Office_QR_Secret = '';
    s.Telegram_Bot_Token = '';
    s.Accounting_Telegram_Bot_Token = '';
    return s as unknown as T;
  }
  if (key === 'employees' && Array.isArray(value)) {
    return (value as unknown as Employee[]).map(sanitizeEmployeeForStorage) as unknown as T;
  }
  if (key === 'current_user' && value && typeof value === 'object') {
    const u = value as unknown as CurrentUser;
    if (u.employee) {
      return {
        ...u,
        employee: sanitizeEmployeeForStorage(u.employee),
      } as unknown as T;
    }
  }
  return value;
}

export function saveToStorage<T>(key: string, value: T): void {
  const safeValue = sanitizeValueForStorage(key, value);
  const serialized = JSON.stringify(safeValue);
  try {
    localStorage.setItem(`sa_${key}`, serialized);
  } catch (e) {
    if (key === 'current_user' || key === 'session_token') {
      try {
        localStorage.removeItem('sa_attendance');
        localStorage.removeItem('sa_audit_log');
        localStorage.setItem(`sa_${key}`, serialized);
        return;
      } catch {
        // Ignore secondary quota errors
      }
    }
    console.warn(`LocalStorage write error for ${key}:`, e);
  }
}

export function removeFromStorage(key: string): void {
  try {
    localStorage.removeItem(`sa_${key}`);
  } catch {
    // Ignore storage removal errors
  }
}

export const PRESERVED_LOGOUT_STORAGE_KEYS = new Set([
  'sa_last_login_phone',
  'sa_device_id',
  'vk_ios_chrome_cam_banner_dismissed',
]);

function clearMatchingSaKeys(storage: Storage | undefined): void {
  if (!storage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith('sa_') && !PRESERVED_LOGOUT_STORAGE_KEYS.has(k)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage access/iteration restrictions
  }
}

export function clearSessionStorage(): void {
  if (typeof localStorage !== 'undefined') {
    clearMatchingSaKeys(localStorage);
  }
  if (typeof sessionStorage !== 'undefined') {
    clearMatchingSaKeys(sessionStorage);
  }
}
