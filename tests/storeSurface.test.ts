import test from 'node:test';
import assert from 'node:assert/strict';

function ensureNodeBrowserStubs(): void {
  const g = globalThis as Record<string, unknown>;
  if (!g.localStorage) {
    const memory = new Map<string, string>();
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
  }
  if (!g.window) {
    g.window = g;
  }
}

const EXPECTED_STORE_PROTOTYPE_METHODS = [
  'addAccounting',
  'addAudit',
  'addDepartment',
  'addEmployee',
  'addLeaveRequest',
  'adjustPayrollItem',
  'applyExplicitDayOffMode',
  'applyLoanDeductionSettlement',
  'applySubmissionOverridesForMonth',
  'assertOfficeQrVerified',
  'bootstrapFirstAdmin',
  'buildPayrollDraftsPreview',
  'callPhase3Rpc',
  'changeOwnPin',
  'checkAndRunScheduledAccountingReport',
  'checkAndRunScheduledDailyReport',
  'checkIn',
  'checkOut',
  'checkSupabaseEmployeesEmpty',
  'checkSupabaseSetupStatus',
  'clearMonthDayOffOverrides',
  'constructor',
  'copyEmployeeWeeklySchedule',
  'createEmployeeLoan',
  'deleteDepartment',
  'deleteEmployee',
  'directSwapEmployeeDayOff',
  'dispatchTelegramViaServer',
  'fetchAttendancePhotos',
  'fetchScopedTableViaRpc',
  'finalizeMonthPayroll',
  'finalizePayroll',
  'findEmployeeByPhoneOrEmail',
  'generatePayroll',
  'getAccounting',
  'getActorCredential',
  'getAttendance',
  'getAuditLog',
  'getAuthHeaders',
  'getCurrentDeviceInfo',
  'getCurrentUser',
  'getCustomPermissionsMap',
  'getDayOffConfig',
  'getDayOffSubmissions',
  'getDayOffSwaps',
  'getDepartments',
  'getEmployeeLoans',
  'getEmployeeShiftMode',
  'getEmployeeWeeklySchedule',
  'getEmployeeWeeklySchedules',
  'getEmployees',
  'getLastLoginPhone',
  'getLeaves',
  'getLoanRepayments',
  'getPayroll',
  'getPayrollHistory',
  'getPayrollModifications',
  'getSettings',
  'getShiftConfig',
  'getSyncStatus',
  'getTodayAttendanceFor',
  'getTodayAttendanceRecordsFor',
  'hydrateEmployeesFromSettings',
  'init',
  'insertRowResilient',
  'listOwnActiveSessions',
  'loginWithPhonePin',
  'logout',
  'mapSupabaseAttendanceRow',
  'mapSupabaseEmployeeRow',
  'notify',
  'persistAttendanceShiftTag',
  'persistEmployeeCustomPermissions',
  'persistEmployeeShiftAssignment',
  'persistLoanSettlementToSupabase',
  'persistSession',
  'publishAllMonthDayOffSubmissions',
  'publishDayOffSubmission',
  'recordManualLoanRepayment',
  'refreshEmployeesFromSupabase',
  'refreshLocalCacheSafely',
  'refreshSettingsFromSupabase',
  'reportSupabaseWriteError',
  'resetEmployeeDevice',
  'reviewDayOffSwapRequest',
  'reviewPaySlip',
  'revokeOtherOwnSessions',
  'revokeOwnSessionById',
  'sanitizeEmployeeCustomPermissions',
  'saveEmployeeWeeklySchedule',
  'saveGeneratedPayrollDrafts',
  'sendAllPayrollToEmployees',
  'sendDailyAccountingReportNow',
  'sendDailyAttendanceReportNow',
  'sendPayrollToEmployee',
  'setCurrentUser',
  'setEmployeeLoanStatus',
  'setEmployeeWeeklyDayOff',
  'setLastLoginPhone',
  'submitDayOffSwapRequest',
  'submitMonthlyDayOffPreferences',
  'subscribe',
  'syncAttendanceForDateRange',
  'syncEmployeeDeviceBindingToSupabase',
  'syncFromSupabase',
  'syncTodayAttendanceForEmployee',
  'toggleEmployeeDayOffOverride',
  'toggleEmployeeStatus',
  'updateAccounting',
  'updateAccountingDivision',
  'updateDayOffPolicy',
  'updateDayOffSubmissionDraftDates',
  'updateEmployee',
  'updateEmployeeLoan',
  'updateLeaveStatus',
  'updateRowResilient',
  'updateSettings',
  'updateShiftConfig',
  'upsertPayrollItemInSupabase',
  'upsertSingleSettingInSupabase',
  'validateDeviceForEmployee',
  'validateGpsAccuracyAndRadius',
  'verifyOfficeQr',
  'voidAccounting',
];

test('store prototype surface and named exports remain unchanged', async () => {
  ensureNodeBrowserStubs();
  const storeModule = await import('../src/services/store');
  const { store, DEFAULT_SETTINGS, supabase } = storeModule;

  assert.ok(store, 'store singleton must be exported');
  assert.ok(supabase, 'supabase client must be exported');
  assert.ok(DEFAULT_SETTINGS && typeof DEFAULT_SETTINGS.Store_Name === 'string');

  const proto = Object.getPrototypeOf(store);
  const actualMethods = Object.getOwnPropertyNames(proto).sort();
  assert.deepEqual(actualMethods, EXPECTED_STORE_PROTOTYPE_METHODS);

  // Verify core non-network getters and callback subscriptions work safely
  const syncStatus = store.getSyncStatus();
  assert.equal(typeof syncStatus.isSyncing, 'boolean');
  assert.equal(store.getCurrentUser(), null);
  assert.equal(store.getSettings().Currency_Code, 'KHR');
  assert.equal(typeof store.getLastLoginPhone(), 'string');

  let notified = 0;
  const unsubscribe = store.subscribe(() => {
    notified += 1;
  });
  assert.equal(typeof unsubscribe, 'function');
  unsubscribe();
  assert.equal(notified, 0);
});

test('multi-device Admin policy allows Admin on any device and blocks non-Admin mismatch', async () => {
  ensureNodeBrowserStubs();
  const { store } = await import('../src/services/store');

  const adminEmp = {
    id: 'a-1',
    emp_id: 'EMP-1001',
    name: 'System Admin',
    gender: 'Male' as const,
    department: 'រដ្ឋបាល & ធនធានមនុស្ស',
    position: 'Admin',
    role: 'Admin' as const,
    base_salary: 0,
    salary_type: 'KHR' as const,
    status: 'Active' as const,
    phone: '+85512000001',
    username: 'admin',
    bound_device_id: 'DEV-OTHER-PHONE-999',
  };

  assert.doesNotThrow(() => store.validateDeviceForEmployee(adminEmp));

  const staffEmp = {
    ...adminEmp,
    id: 's-1',
    emp_id: 'EMP-2002',
    name: 'Regular Staff',
    role: 'Staff' as const,
  };

  assert.throws(
    () => store.validateDeviceForEmployee(staffEmp),
    /ចងភ្ជាប់ជាមួយឧបករណ៍ផ្សេង/
  );
});

test('MASTER_MIGRATION.sql and PATCH_MULTI_DEVICE_ADMIN.sql enforce Admin multi-device session RPCs, audit log order, and Admin no-scan guard', async () => {
  const { readFileSync } = await import('node:fs');
  const masterSql = readFileSync('supabase/MASTER_MIGRATION.sql', 'utf8');
  const patchSql = readFileSync('supabase/PATCH_MULTI_DEVICE_ADMIN.sql', 'utf8');

  for (const sql of [masterSql, patchSql]) {
    assert.match(sql, /ADD COLUMN IF NOT EXISTS device_label text;/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.app_list_own_sessions\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.app_revoke_own_session_by_id\(/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.app_revoke_other_own_sessions\(/);
    assert.match(
      sql,
      /public\.issue_app_session\(v_emp\.emp_id, v_clean_device_id, p_device_label\)/
    );
    assert.match(
      sql,
      /lower\(btrim\(coalesce\(v_emp\.role, 'staff'\)\)\) <> 'admin'/
    );
    assert.match(
      sql,
      /_insert_server_audit_log\(\s*v_emp\.emp_id,\s*v_emp\.name,\s*coalesce\(nullif\(btrim\(v_emp\.role\), ''\), 'Admin'\),\s*'REVOKE_DEVICE_SESSION'/
    );
    assert.match(
      sql,
      /REVOKE ALL ON FUNCTION public\.issue_app_session\(text, text, text\) FROM PUBLIC, anon, authenticated;/
    );
    assert.match(
      sql,
      /GRANT EXECUTE ON FUNCTION public\.app_list_own_sessions\(text, text\) TO anon, authenticated;/
    );
    assert.match(
      sql,
      /GRANT EXECUTE ON FUNCTION public\.app_revoke_own_session_by_id\(text, text, uuid\) TO anon, authenticated;/
    );
    assert.match(
      sql,
      /GRANT EXECUTE ON FUNCTION public\.app_revoke_other_own_sessions\(text, text\) TO anon, authenticated;/
    );
  }

  assert.match(
    masterSql,
    /lower\(btrim\(coalesce\(role, 'staff'\)\)\) = 'admin'[\s\S]{0,200}មិនតម្រូវឱ្យស្កេនវត្តមាន/
  );
  assert.match(
    masterSql,
    /CREATE OR REPLACE VIEW public\.employees_public\s+WITH \(security_invoker = true\)/
  );
  assert.match(
    masterSql,
    /REVOKE ALL ON public\.employees_public FROM PUBLIC, anon, authenticated;/
  );
});

