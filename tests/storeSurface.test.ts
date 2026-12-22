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
