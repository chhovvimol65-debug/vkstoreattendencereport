import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  asGender,
  asLeaveType,
  asNullableStr,
  asOptStr,
  asStr,
  asUserRole,
  calculateWorkHours,
  isMissingColumnError,
  isMissingFunctionError,
  isMissingTableError,
  normalizeDivision,
  parseClockToSeconds,
  parseRpcActionResponse,
  safeUuid,
} from '../src/services/store/helpers';
import {
  loadFromStorage,
  removeFromStorage,
  sanitizeEmployeeForStorage,
  sanitizeValueForStorage,
  saveToStorage,
} from '../src/services/store/storage';
import type { CurrentUser, Employee } from '../src/types';

function installMemoryLocalStorage(): Map<string, string> {
  const memory = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.localStorage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, String(value));
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
    clear: () => {
      memory.clear();
    },
    key: (index: number) => Array.from(memory.keys())[index] ?? null,
    get length() {
      return memory.size;
    },
  };
  return memory;
}

test('store string and enum coercion helpers handle normal and edge inputs', () => {
  assert.equal(asStr('abc'), 'abc');
  assert.equal(asStr(123), '123');
  assert.equal(asStr(null, 'fb'), 'fb');
  assert.equal(asStr(undefined, 'fb'), 'fb');
  assert.equal(asStr('', 'fb'), '');

  assert.equal(asOptStr('ok'), 'ok');
  assert.equal(asOptStr(42), '42');
  assert.equal(asOptStr('', 'fb'), 'fb');
  assert.equal(asOptStr(null, 'fb'), 'fb');
  assert.equal(asOptStr(undefined), undefined);

  assert.equal(asNullableStr('abc'), 'abc');
  assert.equal(asNullableStr(99), '99');
  assert.equal(asNullableStr(null), null);
  assert.equal(asNullableStr(''), null);
  assert.equal(asNullableStr(undefined, 'def'), 'def');

  assert.equal(asUserRole('Admin', 'Staff'), 'Admin');
  assert.equal(asUserRole(' admin ', 'Staff'), 'Admin');
  assert.equal(asUserRole('MANAGER', 'Staff'), 'Manager');
  assert.equal(asUserRole('Finance', 'Staff'), 'Finance');
  assert.equal(asUserRole(' finance ', 'Staff'), 'Finance');
  assert.equal(asUserRole('staff', 'Admin'), 'Staff');
  assert.equal(asUserRole('Unknown', 'Staff'), 'Staff');
  assert.equal(asUserRole(null, 'Manager'), 'Manager');

  assert.equal(asGender('Female', 'Other'), 'Female');
  assert.equal(asGender('Invalid', 'Male'), 'Male');
  assert.equal(asGender(undefined, 'Other'), 'Other');

  assert.equal(asLeaveType('Annual'), 'Annual');
  assert.equal(asLeaveType('Maternity'), 'Maternity');
  assert.equal(asLeaveType('Invalid'), 'Sick');
  assert.equal(asLeaveType(null), 'Sick');

  assert.equal(normalizeDivision('div2'), 'div2');
  assert.equal(normalizeDivision('VK អាវ'), 'div2');
  assert.equal(normalizeDivision('VK ឡាន'), 'div3');
  assert.equal(normalizeDivision('something-else'), 'div1');
  assert.equal(normalizeDivision(null), 'div1');

  assert.equal(parseRpcActionResponse(null), null);
  assert.equal(parseRpcActionResponse('str'), null);
  assert.deepEqual(parseRpcActionResponse({ ok: true, code: 'OK' }), { ok: true, code: 'OK' });
});

test('clock parsing and work hours calculation handle AM/PM, 24h, overnight, and invalid values', () => {
  assert.equal(parseClockToSeconds('08:00:00 AM'), 8 * 3600);
  assert.equal(parseClockToSeconds('12:00 AM'), 0);
  assert.equal(parseClockToSeconds('12:30 PM'), 12 * 3600 + 30 * 60);
  assert.equal(parseClockToSeconds('17:15:30'), 17 * 3600 + 15 * 60 + 30);
  assert.equal(parseClockToSeconds('25:00'), null);
  assert.equal(parseClockToSeconds(''), null);
  assert.equal(parseClockToSeconds(null), null);
  assert.equal(parseClockToSeconds('bad-time'), null);

  assert.equal(calculateWorkHours('08:00 AM', '05:00 PM'), 9);
  assert.equal(calculateWorkHours('22:00', '06:00'), 8);
  assert.equal(calculateWorkHours(null, '05:00 PM'), 0);
  assert.equal(calculateWorkHours('invalid', '05:00 PM'), 0);
});

test('Supabase error classification and safeUuid behave consistently', () => {
  assert.equal(isMissingColumnError({ code: 'PGRST204', message: '' }), true);
  assert.equal(isMissingColumnError({ code: '42703', message: '' }), true);
  assert.equal(isMissingColumnError({ message: 'column foo does not exist' }), true);
  assert.equal(isMissingColumnError({ message: 'permission denied' }), false);
  assert.equal(isMissingColumnError(null), false);

  assert.equal(isMissingTableError({ code: 'PGRST205', message: '' }), true);
  assert.equal(isMissingTableError({ code: '42P01', message: '' }), true);
  assert.equal(isMissingTableError({ message: 'relation "x" does not exist' }), true);
  assert.equal(isMissingTableError(undefined), false);

  assert.equal(isMissingFunctionError({ code: 'PGRST202', message: '' }), true);
  assert.equal(isMissingFunctionError({ code: '42883', message: 'function x does not exist' }), true);
  assert.equal(isMissingFunctionError({ code: '42883', message: 'operator does not exist' }), false);
  assert.equal(isMissingFunctionError(null), false);

  const uuid = safeUuid();
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

test('storage sanitization strips secrets/pins and preserves sa_* localStorage keys', () => {
  const mem = installMemoryLocalStorage();

  const sanitizedSettings = sanitizeValueForStorage('settings', {
    ...DEFAULT_SETTINGS,
    Office_QR_Secret: 'qr-secret',
    Telegram_Bot_Token: 'tg-token',
    Accounting_Telegram_Bot_Token: 'acc-token',
  });
  assert.equal(sanitizedSettings.Office_QR_Secret, '');
  assert.equal(sanitizedSettings.Telegram_Bot_Token, '');
  assert.equal(sanitizedSettings.Accounting_Telegram_Bot_Token, '');
  assert.equal(sanitizedSettings.Store_Name, DEFAULT_SETTINGS.Store_Name);

  const rawEmp: Employee = {
    id: '1',
    emp_id: 'E01',
    name: 'Test',
    gender: 'Male',
    department: 'Sales',
    position: 'Staff',
    role: 'Staff',
    base_salary: 200,
    salary_type: 'USD',
    status: 'Active',
    phone: '+85512345678',
    username: 'e01',
    login_pin: '123456',
  };
  const safeEmp = sanitizeEmployeeForStorage(rawEmp);
  assert.equal(safeEmp.has_pin, true);
  assert.equal('login_pin' in safeEmp, false);

  const userPayload: CurrentUser = { employee: rawEmp, token: 'tok' };
  saveToStorage('current_user', userPayload);
  assert.ok(mem.has('sa_current_user'));
  const loaded = loadFromStorage<CurrentUser | null>('current_user', null);
  assert.equal(loaded?.employee.has_pin, true);
  assert.equal(loaded?.employee.login_pin, undefined);

  removeFromStorage('current_user');
  assert.equal(loadFromStorage('current_user', null), null);
});
