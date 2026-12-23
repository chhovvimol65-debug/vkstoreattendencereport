import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { updateAccounting } from '../src/services/store/domains/accounting';
import { DEFAULT_SETTINGS } from '../src/services/store/helpers';
import { createInitialStoreState, type StoreContext } from '../src/services/store/internalTypes';
import type { AccountingEntry, Employee } from '../src/types';

function createStorageStub(): Map<string, string> {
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

function makeEmployee(role: Employee['role']): Employee {
  return {
    id: 'emp-row-1',
    emp_id: 'EMP-1001',
    name: 'Test Actor',
    gender: 'Male',
    department: 'គណនេយ្យ',
    position: role,
    role,
    base_salary: 0,
    salary_type: 'KHR',
    status: 'Active',
    phone: '+85512000001',
    username: 'actor',
  };
}

function createMockCtx(options: {
  role?: Employee['role'];
  entries: AccountingEntry[];
  rpcCalls: Array<{ fnName: string; params: Record<string, unknown> }>;
  audits: Array<{ action: string; target: string; details?: string }>;
}): StoreContext {
  const state = createInitialStoreState(DEFAULT_SETTINGS);
  state.accounting = options.entries.map((e) => ({ ...e }));
  state.currentUser = options.role
    ? {
        employee: makeEmployee(options.role),
        token: 'DEV-TEST',
      }
    : null;

  return {
    state,
    notify: () => {},
    getActorCredential: () => 'DEV-TEST',
    getAuthHeaders: () => ({}),
    setLastLoginPhone: () => {},
    reportSupabaseWriteError: () => {},
    callPhase3Rpc: async (fnName, params) => {
      options.rpcCalls.push({ fnName, params });
      return { ok: true };
    },
    fetchScopedTableViaRpc: async () => ({ usedRpc: true, rows: [], error: null }),
    insertRowResilient: async () => ({ data: [], error: null }),
    updateRowResilient: async () => ({ data: [], error: null }),
    upsertSingleSettingInSupabase: () => {},
    persistSession: () => {},
    addAudit: (action, target, details) => {
      options.audits.push({ action, target, details });
    },
    dispatchTelegramViaServer: async () => ({ success: true, message: 'ok' }),
    refreshSettingsFromSupabase: async () => state.settings,
    refreshEmployeesFromSupabase: async () => state.employees,
    syncFromSupabase: async () => {},
    hydrateEmployeesFromSettings: () => {},
    getCustomPermissionsMap: () => ({}),
    sanitizeEmployeeCustomPermissions: () => null,
    persistEmployeeCustomPermissions: () => {},
    persistEmployeeShiftAssignment: () => {},
    persistAttendanceShiftTag: () => {},
    mapSupabaseEmployeeRow: (e) => e as unknown as Employee,
    mapSupabaseAttendanceRow: (a) => a as never,
    syncEmployeeDeviceBindingToSupabase: async () => {},
    getShiftConfig: () => ({} as never),
    getEmployeeShiftMode: () => 'single' as never,
    getEmployeeWeeklySchedules: () => ({}),
    getEmployeeWeeklySchedule: () => null,
    getDayOffConfig: () => ({} as never),
    getTodayAttendanceRecordsFor: () => [],
    updateSettings: () => state.settings,
    addAccounting: (e) => ({ ...e, id: 'new', entry_id: 'INC-NEW', status: 'Active' }),
    updateAccounting: () => undefined,
    applyLoanDeductionSettlement: () => ({ updatedLoans: [], newRepayments: [] }),
    persistLoanSettlementToSupabase: async () => {},
    sendDailyAttendanceReportNow: async () => ({ success: true, message: 'ok', sentDate: '' }),
    sendDailyAccountingReportNow: async () => ({ success: true, message: 'ok', sentDate: '' }),
    setCurrentUser: () => {},
    updateEmployee: () => makeEmployee('Admin'),
    directSwapEmployeeDayOff: () => ({ success: true, message: 'ok' }),
    validateDeviceForEmployee: () => {},
  };
}

test('updateAccounting updates active income entry, syncs/clears localStorage caches, logs audit, and calls update_income RPC', async () => {
  const storage = createStorageStub();
  storage.set(
    'sa_accounting_qr_amounts',
    JSON.stringify({ 'INC-4576': 500000, ACC_1: 500000 })
  );
  storage.set(
    'sa_accounting_actual_cash',
    JSON.stringify({ 'INC-4576': 500000, ACC_1: 500000 })
  );

  const rpcCalls: Array<{ fnName: string; params: Record<string, unknown> }> = [];
  const audits: Array<{ action: string; target: string; details?: string }> = [];
  const ctx = createMockCtx({
    role: 'Admin',
    entries: [
      {
        id: 'ACC_1',
        entry_id: 'INC-4576',
        type: 'income',
        division: 'div1',
        date: '2026-12-23',
        category: 'ការលក់ប្រចាំថ្ងៃ',
        amount: 1000000,
        actual_cash_amount: 500000,
        qr_amount: 500000,
        currency: 'KHR',
        description: 'old note',
        created_by: 'EMP-1001',
        status: 'Active',
      },
    ],
    rpcCalls,
    audits,
  });

  const updated = updateAccounting(ctx, 'ACC_1', {
    division: 'div2',
    date: '2026-12-24',
    category: 'ការលក់អាវ',
    amount: 1200000,
    actual_cash_amount: 1200000,
    qr_amount: 0,
    currency: 'KHR',
    description: 'corrected full cash',
  });

  assert.ok(updated);
  assert.equal(updated.division, 'div2');
  assert.equal(updated.date, '2026-12-24');
  assert.equal(updated.category, 'ការលក់អាវ');
  assert.equal(updated.amount, 1200000);
  assert.equal(updated.actual_cash_amount, 1200000);
  assert.equal(updated.qr_amount, 0);
  assert.equal(updated.description, 'corrected full cash');

  const qrCache = JSON.parse(storage.get('sa_accounting_qr_amounts') || '{}');
  assert.equal(qrCache['INC-4576'], undefined);
  assert.equal(qrCache.ACC_1, undefined);

  const cashCache = JSON.parse(storage.get('sa_accounting_actual_cash') || '{}');
  assert.equal(cashCache['INC-4576'], 1200000);

  const divCache = JSON.parse(storage.get('sa_accounting_divisions') || '{}');
  assert.equal(divCache['INC-4576'], 'div2');

  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'UPDATE_INCOME');
  assert.equal(audits[0].target, 'INC-4576');

  await Promise.resolve();
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].fnName, 'app_write_accounting');
  assert.equal(rpcCalls[0].params.p_action, 'update_income');
});

test('updateAccounting dispatches update_expense and blocks unauthorized or Void entries', async () => {
  createStorageStub();
  const rpcCalls: Array<{ fnName: string; params: Record<string, unknown> }> = [];
  const audits: Array<{ action: string; target: string; details?: string }> = [];

  const expEntry: AccountingEntry = {
    id: 'ACC_EXP_1',
    entry_id: 'EXP-1001',
    type: 'expense',
    division: 'div1',
    date: '2026-12-23',
    category: 'សម្ភារការិយាល័យ',
    amount: 40000,
    currency: 'KHR',
    description: 'Paper',
    created_by: 'EMP-1001',
    status: 'Active',
  };

  const staffCtx = createMockCtx({
    role: 'Staff',
    entries: [expEntry],
    rpcCalls,
    audits,
  });
  assert.throws(
    () => updateAccounting(staffCtx, 'ACC_EXP_1', { amount: 50000 }),
    /គ្មានសិទ្ធិ|មិនមានសិទ្ធិ/
  );

  const financeCtx = createMockCtx({
    role: 'Finance',
    entries: [expEntry, { ...expEntry, id: 'ACC_VOID', entry_id: 'EXP-VOID', status: 'Void' }],
    rpcCalls,
    audits,
  });
  assert.throws(
    () => updateAccounting(financeCtx, 'ACC_VOID', { amount: 10000 }),
    /Void/
  );

  const updated = updateAccounting(financeCtx, 'ACC_EXP_1', {
    amount: 55,
    currency: 'USD',
    description: 'Printer ink',
  });
  assert.ok(updated);
  assert.equal(updated.amount, 55);
  assert.equal(updated.currency, 'USD');

  await Promise.resolve();
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].params.p_action, 'update_expense');
});

test('MASTER_MIGRATION.sql app_write_accounting includes update_income and update_expense guards', () => {
  const sql = readFileSync('supabase/MASTER_MIGRATION.sql', 'utf8');
  assert.match(sql, /IF p_action = 'update_income' THEN/);
  assert.match(sql, /IF p_action = 'update_expense' THEN/);
  assert.match(sql, /coalesce\(status, 'Active'\) <> 'Void'/);
});
