import type {
  AccountingDivisionId,
  AccountingEntry,
  AccountingEntryUpdate,
  AttendanceRecord,
  CompanyShiftConfig,
  CurrentUser,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffWeekday,
  Department,
  Employee,
  EmployeeLoan,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  LeaveRequest,
  LoanRepayment,
  PayrollItem,
  ShiftId,
  SystemSettings,
  UserPermissionOverrides,
} from '../types';
import type { TelegramNotifyPurpose } from './telegram';
import { supabase } from './store/client';
import { DEFAULT_SETTINGS } from './store/helpers';
import type { StoreContext, StoreState, SupabaseRow } from './store/internalTypes';
import { createInitialStoreState } from './store/internalTypes';
import * as accountingDomain from './store/domains/accounting';
import * as attendanceDomain from './store/domains/attendance';
import * as auditDomain from './store/domains/audit';
import * as authDomain from './store/domains/auth';
import * as dayOffDomain from './store/domains/dayOff';
import * as employeesDomain from './store/domains/employees';
import * as leavesDomain from './store/domains/leaves';
import * as loansDomain from './store/domains/loans';
import * as payrollDomain from './store/domains/payroll';
import * as rpcDomain from './store/domains/rpc';
import * as settingsDomain from './store/domains/settings';
import * as shiftsDomain from './store/domains/shifts';
import * as syncDomain from './store/domains/sync';
import * as telegramDomain from './store/domains/telegram';

export { supabase, DEFAULT_SETTINGS };

class AppStore {
  private readonly state: StoreState = createInitialStoreState(DEFAULT_SETTINGS);
  private readonly ctx: StoreContext;

  declare public isSupabaseConnected: boolean;
  declare public supabaseEmployeeCount: number | null;
  declare public loansSchemaMissing: boolean;

  constructor() {
    for (const key of ['isSupabaseConnected', 'supabaseEmployeeCount', 'loansSchemaMissing'] as const) {
      Object.defineProperty(this, key, {
        enumerable: true, configurable: true,
        get: () => this.state[key],
        set: (val: never) => { (this.state[key] as unknown) = val; },
      });
    }

    this.ctx = {
      state: this.state,
      notify: () => this.notify(),
      getActorCredential: () => this.getActorCredential(),
      getAuthHeaders: () => this.getAuthHeaders(),
      setLastLoginPhone: (p) => this.setLastLoginPhone(p),
      reportSupabaseWriteError: (c, d) => this.reportSupabaseWriteError(c, d),
      callPhase3Rpc: (fn, p) => this.callPhase3Rpc(fn, p),
      fetchScopedTableViaRpc: (p) => this.fetchScopedTableViaRpc(p),
      insertRowResilient: (t, f, c, o) => this.insertRowResilient(t, f, c, o),
      updateRowResilient: (t, m, f, c, o) => this.updateRowResilient(t, m, f, c, o),
      upsertSingleSettingInSupabase: (k, v) => this.upsertSingleSettingInSupabase(k, v),
      persistSession: (u, t) => this.persistSession(u, t),
      addAudit: (a, t, d, r) => this.addAudit(a, t, d, r),
      dispatchTelegramViaServer: (p) => this.dispatchTelegramViaServer(p),
      refreshSettingsFromSupabase: (f) => this.refreshSettingsFromSupabase(f),
      refreshEmployeesFromSupabase: (t) => this.refreshEmployeesFromSupabase(t),
      syncFromSupabase: () => this.syncFromSupabase(),
      hydrateEmployeesFromSettings: () => this.hydrateEmployeesFromSettings(),
      getCustomPermissionsMap: () => this.getCustomPermissionsMap(),
      sanitizeEmployeeCustomPermissions: (r, o) => this.sanitizeEmployeeCustomPermissions(r, o),
      persistEmployeeCustomPermissions: (id, o) => this.persistEmployeeCustomPermissions(id, o),
      persistEmployeeShiftAssignment: (id, m) => this.persistEmployeeShiftAssignment(id, m),
      persistAttendanceShiftTag: (id, s) => this.persistAttendanceShiftTag(id, s),
      mapSupabaseEmployeeRow: (e, lp) => this.mapSupabaseEmployeeRow(e, lp),
      mapSupabaseAttendanceRow: (a, l1, l2, st, sc, em) =>
        this.mapSupabaseAttendanceRow(a, l1, l2, st, sc, em),
      syncEmployeeDeviceBindingToSupabase: (e) => this.syncEmployeeDeviceBindingToSupabase(e),
      getShiftConfig: () => this.getShiftConfig(),
      getEmployeeShiftMode: (id) => this.getEmployeeShiftMode(id),
      getEmployeeWeeklySchedules: () => this.getEmployeeWeeklySchedules(),
      getEmployeeWeeklySchedule: (id) => this.getEmployeeWeeklySchedule(id),
      getDayOffConfig: () => this.getDayOffConfig(),
      getTodayAttendanceRecordsFor: (id) => this.getTodayAttendanceRecordsFor(id),
      updateSettings: (u) => this.updateSettings(u),
      addAccounting: (e) => this.addAccounting(e),
      updateAccounting: (id, u) => this.updateAccounting(id, u),
      applyLoanDeductionSettlement: (i, r, dt) => this.applyLoanDeductionSettlement(i, r, dt),
      persistLoanSettlementToSupabase: (s) => this.persistLoanSettlementToSupabase(s),
      sendDailyAttendanceReportNow: (o) => this.sendDailyAttendanceReportNow(o),
      sendDailyAccountingReportNow: (o) => this.sendDailyAccountingReportNow(o),
      setCurrentUser: (u) => this.setCurrentUser(u),
      updateEmployee: (id, u) => this.updateEmployee(id, u),
      directSwapEmployeeDayOff: (p) => this.directSwapEmployeeDayOff(p),
      validateDeviceForEmployee: (e) => this.validateDeviceForEmployee(e),
    };

    const proto = Object.getPrototypeOf(this) as Record<string, unknown>;
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (key !== 'constructor' && typeof proto[key] === 'function') {
        (this as unknown as Record<string, unknown>)[key] = (proto[key] as Function).bind(this);
      }
    }

    this.init();
    void this.syncFromSupabase();
  }

  private getActorCredential() { return rpcDomain.getActorCredential(this.ctx); }
  public getAuthHeaders() { return rpcDomain.getAuthHeaders(this.ctx); }
  public getLastLoginPhone() { return rpcDomain.getLastLoginPhone(); }
  private setLastLoginPhone(phone: string) { rpcDomain.setLastLoginPhone(phone); }
  public getSyncStatus() { return rpcDomain.getSyncStatus(this.ctx); }
  private reportSupabaseWriteError(context: string, detail?: string) {
    rpcDomain.reportSupabaseWriteError(this.ctx, context, detail);
  }
  private callPhase3Rpc(fnName: string, params: Record<string, unknown>) {
    return rpcDomain.callPhase3Rpc(fnName, params);
  }
  private fetchScopedTableViaRpc(params: {
    table: string; limit?: number; fromDate?: string; toDate?: string; filterId?: string;
  }) { return rpcDomain.fetchScopedTableViaRpc(this.ctx, params); }
  private insertRowResilient(
    table: string, fullPayload: Record<string, unknown>,
    corePayload?: Record<string, unknown>, options?: { ignoreMissingTable?: boolean; silentError?: boolean }
  ) { return rpcDomain.insertRowResilient(this.ctx, table, fullPayload, corePayload, options); }
  private updateRowResilient(
    table: string, match: Record<string, string>, fullPayload: Record<string, unknown>,
    corePayload?: Record<string, unknown>, options?: { ignoreMissingTable?: boolean; silentError?: boolean }
  ) { return rpcDomain.updateRowResilient(this.ctx, table, match, fullPayload, corePayload, options); }

  private getCustomPermissionsMap() { return settingsDomain.getCustomPermissionsMap(this.ctx); }
  private sanitizeEmployeeCustomPermissions(empRole: string, overrides?: UserPermissionOverrides | null) {
    return settingsDomain.sanitizeEmployeeCustomPermissions(empRole, overrides);
  }
  private upsertSingleSettingInSupabase(configName: string, configValue: string) {
    settingsDomain.upsertSingleSettingInSupabase(this.ctx, configName, configValue);
  }
  private persistEmployeeCustomPermissions(empId: string, overrides: UserPermissionOverrides | null) {
    settingsDomain.persistEmployeeCustomPermissions(this.ctx, empId, overrides);
  }
  private persistEmployeeShiftAssignment(empId: string, mode: EmployeeShiftMode | null) {
    settingsDomain.persistEmployeeShiftAssignment(this.ctx, empId, mode);
  }
  private persistAttendanceShiftTag(logId: string, shiftId: ShiftId) {
    settingsDomain.persistAttendanceShiftTag(this.ctx, logId, shiftId);
  }
  public getSettings() { return settingsDomain.getSettings(this.ctx); }
  public updateSettings(updates: Partial<SystemSettings>) { return settingsDomain.updateSettings(this.ctx, updates); }
  public refreshSettingsFromSupabase(force = true) { return settingsDomain.refreshSettingsFromSupabase(this.ctx, force); }

  private hydrateEmployeesFromSettings() { syncDomain.hydrateEmployeesFromSettings(this.ctx); }
  private mapSupabaseEmployeeRow(e: SupabaseRow, localPrev?: Employee) {
    return syncDomain.mapSupabaseEmployeeRow(this.ctx, e, localPrev);
  }
  public refreshEmployeesFromSupabase(throwOnError = false) {
    return syncDomain.refreshEmployeesFromSupabase(this.ctx, throwOnError);
  }
  private mapSupabaseAttendanceRow(
    a: SupabaseRow, localByLogId: Map<string, AttendanceRecord>, localByComposite: Map<string, AttendanceRecord>,
    shiftTagsMap: Record<string, ShiftId>, shiftConfig: CompanyShiftConfig, empMap: Map<string, Employee>
  ) {
    return syncDomain.mapSupabaseAttendanceRow(a, localByLogId, localByComposite, shiftTagsMap, shiftConfig, empMap);
  }
  public syncAttendanceForDateRange(fromDate: string, toDate: string, force = false) {
    return syncDomain.syncAttendanceForDateRange(this.ctx, fromDate, toDate, force);
  }
  public fetchAttendancePhotos(logId: string) { return syncDomain.fetchAttendancePhotos(this.ctx, logId); }
  public syncFromSupabase() { return syncDomain.syncFromSupabase(this.ctx); }

  private init() { authDomain.initStore(this.ctx); }
  private persistSession(user: CurrentUser | null, token?: string | null) {
    authDomain.persistSession(this.ctx, user, token);
  }
  public subscribe(listener: () => void): () => void {
    this.state.listeners.push(listener);
    return () => { this.state.listeners = this.state.listeners.filter((l) => l !== listener); };
  }
  private notify() { this.state.listeners.forEach((listener) => listener()); }
  public getCurrentUser() { return authDomain.getCurrentUser(this.ctx); }
  public setCurrentUser(user: CurrentUser | null) { authDomain.setCurrentUser(this.ctx, user); }
  public logout() { authDomain.logout(this.ctx); }
  public validateDeviceForEmployee(emp: Employee) { authDomain.validateDeviceForEmployee(this.ctx, emp); }
  private findEmployeeByPhoneOrEmail(identifier: string) {
    return authDomain.findEmployeeByPhoneOrEmail(this.ctx, identifier);
  }
  private syncEmployeeDeviceBindingToSupabase(emp: Employee) {
    return authDomain.syncEmployeeDeviceBindingToSupabase(emp);
  }
  public loginWithPhonePin(phoneInput: string, pinInput: string) {
    return authDomain.loginWithPhonePin(this.ctx, phoneInput, pinInput);
  }
  public checkSupabaseSetupStatus() { return authDomain.checkSupabaseSetupStatus(this.ctx); }
  public checkSupabaseEmployeesEmpty() { return authDomain.checkSupabaseEmployeesEmpty(this.ctx); }
  public bootstrapFirstAdmin(params: { name: string; phone: string; pin: string }) {
    return authDomain.bootstrapFirstAdmin(this.ctx, params);
  }
  public resetEmployeeDevice(id: string) { return authDomain.resetEmployeeDevice(this.ctx, id); }
  public getCurrentDeviceInfo() { return authDomain.getCurrentDeviceInfo(); }
  public changeOwnPin(currentPin: string, newPin: string) {
    return authDomain.changeOwnPin(this.ctx, currentPin, newPin);
  }
  public listOwnActiveSessions() {
    return authDomain.listOwnActiveSessions(this.ctx);
  }
  public revokeOwnSessionById(sessionId: string) {
    return authDomain.revokeOwnSessionById(this.ctx, sessionId);
  }
  public revokeOtherOwnSessions() {
    return authDomain.revokeOtherOwnSessions(this.ctx);
  }
  public refreshLocalCacheSafely() { return authDomain.refreshLocalCacheSafely(this.ctx); }

  public getShiftConfig() { return shiftsDomain.getShiftConfig(this.ctx); }
  public updateShiftConfig(config: CompanyShiftConfig) { return shiftsDomain.updateShiftConfig(this.ctx, config); }
  public getEmployeeShiftMode(empId: string) { return shiftsDomain.getEmployeeShiftMode(this.ctx, empId); }
  public getEmployeeWeeklySchedules() { return shiftsDomain.getEmployeeWeeklySchedules(this.ctx); }
  public getEmployeeWeeklySchedule(empId: string) { return shiftsDomain.getEmployeeWeeklySchedule(this.ctx, empId); }
  public saveEmployeeWeeklySchedule(empId: string, schedule: EmployeeWeeklySchedule) {
    return shiftsDomain.saveEmployeeWeeklySchedule(this.ctx, empId, schedule);
  }
  public copyEmployeeWeeklySchedule(
    sourceEmpId: string, targetEmpIds: string[], overrideSourceSchedule?: EmployeeWeeklySchedule
  ) {
    return shiftsDomain.copyEmployeeWeeklySchedule(this.ctx, sourceEmpId, targetEmpIds, overrideSourceSchedule);
  }

  public getAttendance() { return attendanceDomain.getAttendance(this.ctx); }
  public getTodayAttendanceRecordsFor(empId: string) { return attendanceDomain.getTodayAttendanceRecordsFor(this.ctx, empId); }
  public getTodayAttendanceFor(empId: string) { return attendanceDomain.getTodayAttendanceFor(this.ctx, empId); }
  public syncTodayAttendanceForEmployee(empId: string) {
    return attendanceDomain.syncTodayAttendanceForEmployee(this.ctx, empId);
  }
  private validateGpsAccuracyAndRadius(params: {
    actionLabel: 'Check-In' | 'Check-Out'; latitude?: number; longitude?: number;
    accuracyMeters?: number | null; distanceMeters?: number; withinRadius?: boolean; requireRealGps: boolean;
  }) { return attendanceDomain.validateGpsAccuracyAndRadius(this.ctx, params); }
  public verifyOfficeQr(rawText: string) { return attendanceDomain.verifyOfficeQr(this.ctx, rawText); }
  private assertOfficeQrVerified(qrToken?: string) { return attendanceDomain.assertOfficeQrVerified(this.ctx, qrToken); }
  public checkIn(params: {
    empId: string; shiftId?: ShiftId; latitude?: number; longitude?: number; accuracyMeters?: number | null;
    distanceMeters?: number; withinRadius?: boolean; customTime?: string; qrToken?: string; simulationMode?: boolean;
  }) { return attendanceDomain.checkIn(this.ctx, params); }
  public checkOut(params: {
    empId: string; logId?: string; shiftId?: ShiftId; latitude?: number; longitude?: number;
    accuracyMeters?: number | null; distanceMeters?: number; withinRadius?: boolean;
    customTime?: string; qrToken?: string; simulationMode?: boolean;
  }) { return attendanceDomain.checkOut(this.ctx, params); }

  public getEmployees() { return employeesDomain.getEmployees(this.ctx); }
  public addEmployee(employee: Omit<Employee, 'id'>) { return employeesDomain.addEmployee(this.ctx, employee); }
  public updateEmployee(id: string, updates: Partial<Employee>) {
    return employeesDomain.updateEmployee(this.ctx, id, updates);
  }
  public toggleEmployeeStatus(id: string) { return employeesDomain.toggleEmployeeStatus(this.ctx, id); }
  public deleteEmployee(id: string) { employeesDomain.deleteEmployee(this.ctx, id); }
  public getDepartments() { return employeesDomain.getDepartments(this.ctx); }
  public addDepartment(dept: Omit<Department, 'id'>) { return employeesDomain.addDepartment(this.ctx, dept); }
  public deleteDepartment(id: string) { employeesDomain.deleteDepartment(this.ctx, id); }

  public getLeaves() { return leavesDomain.getLeaves(this.ctx); }
  public addLeaveRequest(leave: Omit<LeaveRequest, 'id' | 'leave_id' | 'request_date' | 'status'>) {
    return leavesDomain.addLeaveRequest(this.ctx, leave);
  }
  public updateLeaveStatus(id: string, status: 'Approved' | 'Rejected', approverId: string) {
    leavesDomain.updateLeaveStatus(this.ctx, id, status, approverId);
  }

  public getPayroll() { return payrollDomain.getPayroll(this.ctx); }
  public getPayrollHistory() { return payrollDomain.getPayrollHistory(this.ctx); }
  public getPayrollModifications() { return payrollDomain.getPayrollModifications(this.ctx); }
  public buildPayrollDraftsPreview(monthYear: string, fromDate: string, toDate: string) {
    return payrollDomain.buildPayrollDraftsPreview(this.ctx, monthYear, fromDate, toDate);
  }
  public saveGeneratedPayrollDrafts(monthYear: string, drafts: PayrollItem[]) {
    return payrollDomain.saveGeneratedPayrollDrafts(this.ctx, monthYear, drafts);
  }
  public generatePayroll(monthYear: string, fromDate: string, toDate: string) {
    return payrollDomain.generatePayroll(this.ctx, monthYear, fromDate, toDate);
  }
  private upsertPayrollItemInSupabase(item: PayrollItem) { return payrollDomain.upsertPayrollItemInSupabase(this.ctx, item); }
  public sendPayrollToEmployee(id: string, senderEmpId?: string) {
    return payrollDomain.sendPayrollToEmployee(this.ctx, id, senderEmpId);
  }
  public sendAllPayrollToEmployees(monthYear?: string, senderEmpId?: string) {
    return payrollDomain.sendAllPayrollToEmployees(this.ctx, monthYear, senderEmpId);
  }
  public reviewPaySlip(id: string, decision: 'Approved' | 'Rejected', empId: string, comment?: string) {
    return payrollDomain.reviewPaySlip(this.ctx, id, decision, empId, comment);
  }
  public adjustPayrollItem(
    id: string,
    updates: {
      days_worked: number; calculated_salary: number; allowances: number; ot_pay: number;
      late_deduction?: number;
      nssf_deduction: number; tax_deduction: number; loan_deduction: number; other_deductions: number;
    },
    resendToEmployee: boolean = false, reason?: string
  ) { return payrollDomain.adjustPayrollItem(this.ctx, id, updates, resendToEmployee, reason); }
  public finalizePayroll(id: string) { return payrollDomain.finalizePayroll(this.ctx, id); }
  public finalizeMonthPayroll(monthYear: string, options?: { postToAccounting?: boolean; note?: string }) {
    return payrollDomain.finalizeMonthPayroll(this.ctx, monthYear, options);
  }

  public getAccounting() { return accountingDomain.getAccounting(this.ctx); }
  public addAccounting(entry: Omit<AccountingEntry, 'id' | 'entry_id' | 'status'>) {
    return accountingDomain.addAccounting(this.ctx, entry);
  }
  public updateAccounting(id: string, updates: AccountingEntryUpdate) {
    return accountingDomain.updateAccounting(this.ctx, id, updates);
  }
  public updateAccountingDivision(id: string, division: AccountingDivisionId) {
    accountingDomain.updateAccountingDivision(this.ctx, id, division);
  }
  public voidAccounting(id: string) { accountingDomain.voidAccounting(this.ctx, id); }

  private applyLoanDeductionSettlement(items: PayrollItem[], recorderId: string, recordedAtIso: string) {
    return loansDomain.applyLoanDeductionSettlement(this.ctx, items, recorderId, recordedAtIso);
  }
  private persistLoanSettlementToSupabase(settlement: {
    updatedLoans: EmployeeLoan[]; newRepayments: LoanRepayment[];
  }) { return loansDomain.persistLoanSettlementToSupabase(this.ctx, settlement); }
  public getEmployeeLoans() { return loansDomain.getEmployeeLoans(this.ctx); }
  public getLoanRepayments() { return loansDomain.getLoanRepayments(this.ctx); }
  public createEmployeeLoan(input: {
    emp_id: string; principal_amount: number; loan_date: string; start_month: string;
    monthly_deduction?: number; repayment_months?: number; note?: string;
  }) { return loansDomain.createEmployeeLoan(this.ctx, input); }
  public updateEmployeeLoan(loanId: string, updates: {
    monthly_deduction?: number; repayment_months?: number; start_month?: string; note?: string;
  }) { return loansDomain.updateEmployeeLoan(this.ctx, loanId, updates); }
  public setEmployeeLoanStatus(loanId: string, nextStatus: 'Active' | 'Paused') {
    return loansDomain.setEmployeeLoanStatus(this.ctx, loanId, nextStatus);
  }
  public recordManualLoanRepayment(input: { loan_id: string; amount: number; note?: string }) {
    return loansDomain.recordManualLoanRepayment(this.ctx, input);
  }

  public getAuditLog() { return auditDomain.getAuditLog(this.ctx); }
  public addAudit(action: string, target: string, details?: string, result: string = 'OK') {
    auditDomain.addAudit(this.ctx, action, target, details, result);
  }

  public dispatchTelegramViaServer(params: {
    botType?: 'attendance' | 'accounting'; purpose?: TelegramNotifyPurpose;
    message: string; chatId?: string; token?: string;
  }) { return telegramDomain.dispatchTelegramViaServer(this.ctx, params); }
  public sendDailyAttendanceReportNow(overrides?: {
    token?: string; chatId?: string; storeName?: string; isManual?: boolean;
    preRenderedPdfBlob?: Blob; preRenderedFilename?: string;
  }) { return telegramDomain.sendDailyAttendanceReportNow(this.ctx, overrides); }
  public checkAndRunScheduledDailyReport() { return telegramDomain.checkAndRunScheduledDailyReport(this.ctx); }
  public sendDailyAccountingReportNow(overrides?: {
    token?: string; chatId?: string; storeName?: string; dateStr?: string;
    monthFilter?: string; fromDate?: string; toDate?: string; allTime?: boolean;
    divisionFilter?: 'all' | AccountingDivisionId; typeFilter?: 'all' | 'income' | 'expense';
    isManual?: boolean; preRenderedPdfBlob?: Blob; preRenderedFilename?: string;
  }) { return telegramDomain.sendDailyAccountingReportNow(this.ctx, overrides); }
  public checkAndRunScheduledAccountingReport() { return telegramDomain.checkAndRunScheduledAccountingReport(this.ctx); }

  public getDayOffConfig() { return dayOffDomain.getDayOffConfig(this.ctx); }
  public getDayOffSwaps() { return dayOffDomain.getDayOffSwaps(this.ctx); }
  public updateDayOffPolicy(policy: {
    monthlyQuotaDays?: number; maxConcurrentOff?: number; selectionMode?: DayOffSelectionMode;
  }) { return dayOffDomain.updateDayOffPolicy(this.ctx, policy); }
  public setEmployeeWeeklyDayOff(empId: string, weekday: DayOffWeekday | null) {
    dayOffDomain.setEmployeeWeeklyDayOff(this.ctx, empId, weekday);
  }
  public toggleEmployeeDayOffOverride(empId: string, dateStr: string, note?: string) {
    return dayOffDomain.toggleEmployeeDayOffOverride(this.ctx, empId, dateStr, note);
  }
  public clearMonthDayOffOverrides(monthYear: string) {
    return dayOffDomain.clearMonthDayOffOverrides(this.ctx, monthYear);
  }
  private applyExplicitDayOffMode(
    overrides: DayOffScheduleConfig['overrides'], weeklyDefaults: DayOffScheduleConfig['weeklyDefaults'],
    empId: string, dateStr: string, mode: 'off' | 'work', note?: string
  ) { return dayOffDomain.applyExplicitDayOffMode(this.ctx, overrides, weeklyDefaults, empId, dateStr, mode, note); }
  public directSwapEmployeeDayOff(params: {
    empAId: string; dateA: string; empBId?: string; dateB: string; note?: string;
  }) { return dayOffDomain.directSwapEmployeeDayOff(this.ctx, params); }
  public getDayOffSubmissions() { return dayOffDomain.getDayOffSubmissions(this.ctx); }
  public submitMonthlyDayOffPreferences(params: { empId: string; monthYear: string; dates: string[]; note?: string; }) {
    return dayOffDomain.submitMonthlyDayOffPreferences(this.ctx, params);
  }
  public updateDayOffSubmissionDraftDates(params: { submissionId: string; approvedDates: string[] }) {
    dayOffDomain.updateDayOffSubmissionDraftDates(this.ctx, params);
  }
  private applySubmissionOverridesForMonth(
    overrides: DayOffScheduleConfig['overrides'], weeklyDefaults: DayOffScheduleConfig['weeklyDefaults'],
    empId: string, monthYear: string, offDates: string[], note: string
  ) {
    return dayOffDomain.applySubmissionOverridesForMonth(this.ctx, overrides, weeklyDefaults, empId, monthYear, offDates, note);
  }
  public publishDayOffSubmission(submissionId: string, reviewerEmpId: string) {
    return dayOffDomain.publishDayOffSubmission(this.ctx, submissionId, reviewerEmpId);
  }
  public publishAllMonthDayOffSubmissions(monthYear: string, reviewerEmpId: string) {
    return dayOffDomain.publishAllMonthDayOffSubmissions(this.ctx, monthYear, reviewerEmpId);
  }
  public submitDayOffSwapRequest(params: {
    requesterEmpId: string; fromDate: string; toDate: string; targetEmpId?: string; reason: string;
  }) { return dayOffDomain.submitDayOffSwapRequest(this.ctx, params); }
  public reviewDayOffSwapRequest(swapId: string, decision: 'Approved' | 'Rejected', reviewerEmpId: string) {
    dayOffDomain.reviewDayOffSwapRequest(this.ctx, swapId, decision, reviewerEmpId);
  }
}

export const store = new AppStore();
