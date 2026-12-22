import test from 'node:test';
import assert from 'node:assert/strict';

function installMemoryStorages() {
  const createMemoryStorage = (): Storage => {
    const map = new Map<string, string>();
    return {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      getItem: (key: string) => map.get(key) ?? null,
      key: (index: number) => Array.from(map.keys())[index] ?? null,
      removeItem: (key: string) => {
        map.delete(key);
      },
      setItem: (key: string, value: string) => {
        map.set(key, String(value));
      },
    };
  };

  const g = globalThis as Record<string, unknown>;
  const ls = createMemoryStorage();
  const ss = createMemoryStorage();
  g.localStorage = ls;
  g.sessionStorage = ss;
  if (!g.window) {
    g.window = g;
  }
  return { ls, ss };
}

function seedStorageKeys(ls: Storage, ss: Storage): void {
  const arrayKeys = new Set([
    'sa_employees',
    'sa_departments',
    'sa_attendance',
    'sa_leaves',
    'sa_payroll',
    'sa_payroll_history',
    'sa_payroll_modifications',
    'sa_employee_loans',
    'sa_loan_repayments',
    'sa_accounting',
    'sa_audit_log',
  ]);
  const sessionSaKeys = [
    'sa_session_token',
    'sa_current_user',
    'sa_current_view',
    'sa_employees',
    'sa_departments',
    'sa_attendance',
    'sa_leaves',
    'sa_payroll',
    'sa_payroll_history',
    'sa_payroll_modifications',
    'sa_employee_loans',
    'sa_loan_repayments',
    'sa_accounting',
    'sa_accounting_divisions',
    'sa_accounting_qr_amounts',
    'sa_accounting_actual_cash',
    'sa_accounting_sheet_categories',
    'sa_settings',
    'sa_audit_log',
    'sa_app_preferences',
  ];
  for (const key of sessionSaKeys) {
    ls.setItem(key, JSON.stringify(arrayKeys.has(key) ? [] : { sample: key }));
  }
  ls.setItem('sa_session_token', JSON.stringify('tok_123456'));
  ls.setItem('sa_current_view', 'payroll');
  ss.setItem('sa_temp_cache', 'should_be_cleared');

  // Exempt / preserved & unrelated keys
  ls.setItem('sa_last_login_phone', '012345678');
  ls.setItem('sa_device_id', 'DEV-TEST-DEVICE-1234');
  ls.setItem('vk_ios_chrome_cam_banner_dismissed', '1');
  ls.setItem('other_key', 'keep_me');
  ss.setItem('other_session_key', 'keep_me_too');
}

test('clearSessionStorage removes all sa_* session/cache keys while keeping exempted & unrelated keys', async () => {
  const { ls, ss } = installMemoryStorages();
  seedStorageKeys(ls, ss);

  const { clearSessionStorage, PRESERVED_LOGOUT_STORAGE_KEYS } = await import(
    '../src/services/store/storage'
  );
  assert.ok(PRESERVED_LOGOUT_STORAGE_KEYS.has('sa_last_login_phone'));
  assert.ok(PRESERVED_LOGOUT_STORAGE_KEYS.has('sa_device_id'));
  assert.ok(PRESERVED_LOGOUT_STORAGE_KEYS.has('vk_ios_chrome_cam_banner_dismissed'));

  clearSessionStorage();

  assert.equal(ls.getItem('sa_session_token'), null);
  assert.equal(ls.getItem('sa_current_user'), null);
  assert.equal(ls.getItem('sa_current_view'), null);
  assert.equal(ls.getItem('sa_attendance'), null);
  assert.equal(ls.getItem('sa_audit_log'), null);
  assert.equal(ls.getItem('sa_payroll'), null);
  assert.equal(ls.getItem('sa_settings'), null);
  assert.equal(ls.getItem('sa_app_preferences'), null);
  assert.equal(ss.getItem('sa_temp_cache'), null);

  assert.equal(ls.getItem('sa_last_login_phone'), '012345678');
  assert.equal(ls.getItem('sa_device_id'), 'DEV-TEST-DEVICE-1234');
  assert.equal(ls.getItem('vk_ios_chrome_cam_banner_dismissed'), '1');
  assert.equal(ls.getItem('other_key'), 'keep_me');
  assert.equal(ss.getItem('other_session_key'), 'keep_me_too');
});

test('store.logout() and setCurrentUser(null) wipe cached sa_* data while preserving device & phone bindings', async () => {
  const { ls, ss } = installMemoryStorages();
  seedStorageKeys(ls, ss);

  const { store } = await import('../src/services/store');

  store.setCurrentUser({
    employee: {
      id: '1',
      emp_id: 'EMP001',
      name: 'Test Admin',
      gender: 'Male',
      department: 'Admin',
      position: 'Admin',
      role: 'Admin',
      base_salary: 0,
      salary_type: 'KHR',
      status: 'Active',
      phone: '+85512345678',
      username: 'EMP001',
      email: 'admin@example.com',
    },
  });
  assert.ok(ls.getItem('sa_current_user'), 'setCurrentUser(user) must persist sa_current_user');

  // Calling logout must clear sa_* keys while leaving preserved keys intact
  seedStorageKeys(ls, ss);
  store.logout();

  assert.equal(store.getCurrentUser(), null);
  assert.equal(ls.getItem('sa_session_token'), null);
  assert.equal(ls.getItem('sa_current_user'), null);
  assert.equal(ls.getItem('sa_current_view'), null);
  assert.equal(ls.getItem('sa_attendance'), null);
  assert.equal(ls.getItem('sa_audit_log'), null);
  assert.equal(ls.getItem('sa_payroll'), null);
  assert.equal(ls.getItem('sa_settings'), null);
  assert.equal(ls.getItem('sa_app_preferences'), null);
  assert.equal(ss.getItem('sa_temp_cache'), null);

  assert.equal(ls.getItem('sa_last_login_phone'), '012345678');
  assert.equal(ls.getItem('sa_device_id'), 'DEV-TEST-DEVICE-1234');
  assert.equal(ls.getItem('vk_ios_chrome_cam_banner_dismissed'), '1');
  assert.equal(ls.getItem('other_key'), 'keep_me');

  // Calling setCurrentUser(null) (expired/revoked session) also clears sa_* cache keys
  seedStorageKeys(ls, ss);
  store.setCurrentUser(null);
  assert.equal(ls.getItem('sa_current_user'), null);
  assert.equal(ls.getItem('sa_attendance'), null);
  assert.equal(ls.getItem('sa_last_login_phone'), '012345678');
  assert.equal(ls.getItem('sa_device_id'), 'DEV-TEST-DEVICE-1234');
});
