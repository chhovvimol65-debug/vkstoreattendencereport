import type {
  AccountingDivisionId,
  AccountingEntry,
  AccountingEntryUpdate,
  AttendanceRecord,
  AuditLogEntry,
  CompanyShiftConfig,
  CurrentUser,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffSwapRequest,
  DayOffPreferenceSubmission,
  DayOffWeekday,
  Department,
  Employee,
  EmployeeLoan,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  LeaveRequest,
  LoanRepayment,
  PayrollArchive,
  PayrollItem,
  PayrollModification,
  ShiftId,
  SystemSettings,
  UserPermissionOverrides,
} from '../../types';
import type { TelegramNotifyPurpose } from '../telegram';

export type SupabaseRow = Record<string, unknown>;
export type SupabaseErrorLike = { code?: string; message: string } | null;

export interface RpcActionResponse {
  ok?: boolean;
  code?: string;
  message?: string;
  rows?: SupabaseRow[];
  record?: SupabaseRow;
  [key: string]: unknown;
}

export interface StoreState {
  employees: Employee[];
  departments: Department[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  payroll: PayrollItem[];
  payrollHistory: PayrollArchive[];
  payrollModifications: PayrollModification[];
  employeeLoans: EmployeeLoan[];
  loanRepayments: LoanRepayment[];
  accounting: AccountingEntry[];
  settings: SystemSettings;
  auditLog: AuditLogEntry[];
  currentUser: CurrentUser | null;
  listeners: (() => void)[];
  lastSettingsSyncedAt: number;
  attendanceRangeSyncCache: Map<string, number>;
  verifiedQrPayloads: Map<string, number>;
  isSyncing: boolean;
  syncError: string | null;
  syncGeneration: number;
  activeSyncPromise: Promise<void> | null;
  activeSyncActorId: string | null;
  sessionToken: string | null;
  dailyReportLockDate: string | null;
  accountingReportLockDate: string | null;
  isSupabaseConnected: boolean;
  supabaseEmployeeCount: number | null;
  loansSchemaMissing: boolean;
}

export function createInitialStoreState(defaultSettings: SystemSettings): StoreState {
  return {
    employees: [],
    departments: [],
    attendance: [],
    leaves: [],
    payroll: [],
    payrollHistory: [],
    payrollModifications: [],
    employeeLoans: [],
    loanRepayments: [],
    accounting: [],
    settings: defaultSettings,
    auditLog: [],
    currentUser: null,
    listeners: [],
    lastSettingsSyncedAt: 0,
    attendanceRangeSyncCache: new Map(),
    verifiedQrPayloads: new Map(),
    isSyncing: false,
    syncError: null,
    syncGeneration: 0,
    activeSyncPromise: null,
    activeSyncActorId: null,
    sessionToken: null,
    dailyReportLockDate: null,
    accountingReportLockDate: null,
    isSupabaseConnected: true,
    supabaseEmployeeCount: null,
    loansSchemaMissing: false,
  };
}

export interface StoreContext {
  state: StoreState;
  notify: () => void;
  getActorCredential: () => string;
  getAuthHeaders: () => Record<string, string>;
  setLastLoginPhone: (phone: string) => void;
  reportSupabaseWriteError: (context: string, detail?: string) => void;
  callPhase3Rpc: (
    fnName: string,
    params: Record<string, unknown>
  ) => Promise<{
    ok: boolean;
    code?: string;
    missingFn?: boolean;
    missingTable?: boolean;
    data?: RpcActionResponse;
    message?: string;
  }>;
  fetchScopedTableViaRpc: (params: {
    table: string;
    limit?: number;
    fromDate?: string;
    toDate?: string;
    filterId?: string;
  }) => Promise<{
    usedRpc: boolean;
    rows: SupabaseRow[] | null;
    error: SupabaseErrorLike;
    missingTable?: boolean;
  }>;
  insertRowResilient: (
    table: string,
    fullPayload: Record<string, unknown>,
    corePayload?: Record<string, unknown>,
    options?: { ignoreMissingTable?: boolean; silentError?: boolean }
  ) => Promise<{ data: unknown; error: SupabaseErrorLike }>;
  updateRowResilient: (
    table: string,
    match: Record<string, string>,
    fullPayload: Record<string, unknown>,
    corePayload?: Record<string, unknown>,
    options?: { ignoreMissingTable?: boolean; silentError?: boolean }
  ) => Promise<{ data: unknown; error: SupabaseErrorLike }>;
  upsertSingleSettingInSupabase: (configName: string, configValue: string) => void;
  persistSession: (user: CurrentUser | null, token?: string | null) => void;
  addAudit: (action: string, target: string, details?: string, result?: string) => void;
  dispatchTelegramViaServer: (params: {
    botType?: 'attendance' | 'accounting';
    purpose?: TelegramNotifyPurpose;
    message: string;
    chatId?: string;
    token?: string;
  }) => Promise<{ success: boolean; message: string }>;
  refreshSettingsFromSupabase: (force?: boolean) => Promise<SystemSettings>;
  refreshEmployeesFromSupabase: (throwOnError?: boolean) => Promise<Employee[]>;
  syncFromSupabase: () => Promise<void>;
  hydrateEmployeesFromSettings: () => void;
  getCustomPermissionsMap: () => Record<string, UserPermissionOverrides>;
  sanitizeEmployeeCustomPermissions: (
    empRole: string,
    overrides?: UserPermissionOverrides | null
  ) => UserPermissionOverrides | null;
  persistEmployeeCustomPermissions: (
    empId: string,
    overrides: UserPermissionOverrides | null
  ) => void;
  persistEmployeeShiftAssignment: (empId: string, mode: EmployeeShiftMode | null) => void;
  persistAttendanceShiftTag: (logId: string, shiftId: ShiftId) => void;
  mapSupabaseEmployeeRow: (e: SupabaseRow, localPrev?: Employee) => Employee;
  mapSupabaseAttendanceRow: (
    a: SupabaseRow,
    localByLogId: Map<string, AttendanceRecord>,
    localByComposite: Map<string, AttendanceRecord>,
    shiftTagsMap: Record<string, ShiftId>,
    shiftConfig: CompanyShiftConfig,
    empMap: Map<string, Employee>
  ) => AttendanceRecord;
  syncEmployeeDeviceBindingToSupabase: (emp: Employee) => Promise<void>;
  getShiftConfig: () => CompanyShiftConfig;
  getEmployeeShiftMode: (empId: string) => EmployeeShiftMode;
  getEmployeeWeeklySchedules: () => Record<string, EmployeeWeeklySchedule>;
  getEmployeeWeeklySchedule: (empId: string) => EmployeeWeeklySchedule | null;
  getDayOffConfig: () => DayOffScheduleConfig;
  getTodayAttendanceRecordsFor: (empId: string) => AttendanceRecord[];
  updateSettings: (updates: Partial<SystemSettings>) => SystemSettings;
  addAccounting: (entry: Omit<AccountingEntry, 'id' | 'entry_id' | 'status'>) => AccountingEntry;
  updateAccounting: (id: string, updates: AccountingEntryUpdate) => AccountingEntry | undefined;
  applyLoanDeductionSettlement: (
    items: PayrollItem[],
    recorderId: string,
    recordedAtIso: string
  ) => { updatedLoans: EmployeeLoan[]; newRepayments: LoanRepayment[] };
  persistLoanSettlementToSupabase: (settlement: {
    updatedLoans: EmployeeLoan[];
    newRepayments: LoanRepayment[];
  }) => Promise<void>;
  sendDailyAttendanceReportNow: (overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
  sendDailyAccountingReportNow: (overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    dateStr?: string;
    monthFilter?: string;
    fromDate?: string;
    toDate?: string;
    allTime?: boolean;
    divisionFilter?: 'all' | AccountingDivisionId;
    typeFilter?: 'all' | 'income' | 'expense';
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
  setCurrentUser: (user: CurrentUser | null) => void;
  updateEmployee: (id: string, updates: Partial<Employee>) => Employee;
  directSwapEmployeeDayOff: (params: {
    empAId: string;
    dateA: string;
    empBId?: string;
    dateB: string;
    note?: string;
  }) => { success: boolean; message: string };
  validateDeviceForEmployee: (emp: Employee) => void;
}

export type {
  AccountingDivisionId,
  AccountingEntry,
  AccountingEntryUpdate,
  AttendanceRecord,
  AuditLogEntry,
  CompanyShiftConfig,
  CurrentUser,
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffSwapRequest,
  DayOffWeekday,
  Department,
  Employee,
  EmployeeLoan,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  LeaveRequest,
  LoanRepayment,
  PayrollArchive,
  PayrollItem,
  PayrollModification,
  ShiftId,
  SystemSettings,
  UserPermissionOverrides,
};
