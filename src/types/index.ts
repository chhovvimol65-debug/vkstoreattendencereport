export type UserRole = 'Admin' | 'Manager' | 'Finance' | 'Staff';

export interface UserPermissionOverrides {
  views?: Record<string, boolean>;
  actions?: Record<string, boolean>;
}

export type ShiftId = string; // 'shift1' | 'shift2' | 'shift3' ...
export type EmployeeShiftMode = 'shift1' | 'shift2' | 'both';
export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface WorkShiftDefinition {
  id: ShiftId;
  name: string;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
}

export interface DailyShiftSlot {
  id: ShiftId;
  name: string;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
}

export interface EmployeeDaySchedule {
  isWorkingDay: boolean;
  shifts: DailyShiftSlot[];
}

export interface FlexibleShiftConfig {
  enabled: boolean;
  requiredHoursPerDay: number; // e.g. 8 hours (1..16)
  coreStartTime: string; // HH:MM (24h), e.g. '10:00'
  coreEndTime: string; // HH:MM (24h), e.g. '15:00'
  allowSplitSessions?: boolean;
}

export interface EmployeeWeeklySchedule {
  emp_id: string;
  enabled: boolean;
  graceMinutes?: number;
  flexibleShift?: FlexibleShiftConfig;
  days: Record<WeekdayKey, EmployeeDaySchedule>;
  updated_at?: string;
  updated_by?: string;
}

export interface CompanyShiftConfig {
  shift1: WorkShiftDefinition;
  shift2: WorkShiftDefinition;
  graceMinutes: number;
  checkInCutoffMinutes?: number;
  nextShiftOpenBeforeMinutes?: number;
}

export interface Employee {
  id: string;
  emp_id: string;
  name: string;
  gender: 'Male' | 'Female' | 'Other';
  department: string;
  position: string;
  role: UserRole;
  base_salary: number;
  salary_type: 'KHR' | 'USD';
  status: 'Active' | 'Inactive' | 'Suspended';
  phone: string;
  username: string;
  email?: string;
  login_pin?: string | null;
  has_pin?: boolean;
  auth_user_id?: string;
  bound_device_id?: string | null;
  bound_device_label?: string | null;
  device_bound_at?: string | null;
  is_device_bound?: boolean;
  custom_permissions?: UserPermissionOverrides | null;
  shift_assignment?: EmployeeShiftMode;
  created_at?: string;
}

export interface ActiveSessionInfo {
  id: string;
  device_label: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface AttendanceRecord {
  id: string;
  log_id: string;
  emp_id: string;
  emp_name?: string;
  date: string; // YYYY-MM-DD
  check_in: string; // HH:MM:SS AM/PM
  check_out?: string | null;
  work_hours?: number | null;
  status: 'Present' | 'Late' | 'Half Day' | 'On Leave';
  latitude?: number | null;
  longitude?: number | null;
  distance_meters?: number | null;
  gps_accuracy_meters?: number | null;
  within_radius?: boolean;
  device_id?: string | null;
  device_label?: string | null;
  check_in_photo?: string | null;
  check_out_photo?: string | null;
  verification_method?: string | null;
  shift_id?: ShiftId;
  shift_label?: string;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  late_minutes?: number | null;
  early_leave_minutes?: number | null;
}

export interface Department {
  id: string;
  dept_id: string;
  dept_name: string;
  description: string;
  manager_name?: string;
  created_at?: string;
}

export interface LeaveRequest {
  id: string;
  leave_id: string;
  emp_id: string;
  emp_name: string;
  department?: string;
  leave_type: 'Annual' | 'Sick' | 'Unpaid' | 'Maternity' | 'Other';
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  request_date: string;
  approved_by?: string | null;
}

export interface PayrollItem {
  id: string;
  payroll_id: string;
  emp_id: string;
  emp_name: string;
  department: string;
  month_year: string; // YYYY-MM
  from_date: string;
  to_date: string;
  days_worked: number;
  scan_days?: number;
  paid_leave_days?: number;
  paid_day_off_days?: number;
  unpaid_day_off_days?: number;
  total_hours: number;
  base_salary: number;
  calculated_salary: number;
  allowances: number;
  ot_pay: number;
  late_minutes_total?: number;
  late_deduction?: number;
  nssf_deduction: number;
  tax_deduction: number;
  loan_deduction: number;
  other_deductions: number;
  net_salary: number;
  status: 'Draft' | 'Finalized';
  payment_status: 'Pending' | 'Paid';
  review_status: 'Pending' | 'Approved' | 'Rejected';
  sent_to_employee?: boolean;
  sent_at?: string | null;
  sent_by?: string | null;
  reviewed_at?: string | null;
  employee_comment?: string | null;
}

export interface PayrollArchive {
  id: string;
  archive_id: string;
  emp_id: string;
  name: string;
  department: string;
  month_year: string;
  from_date: string;
  to_date: string;
  days_worked: number;
  scan_days?: number;
  paid_leave_days?: number;
  paid_day_off_days?: number;
  unpaid_day_off_days?: number;
  total_hours: number;
  base_salary: number;
  calculated_salary: number;
  allowances: number;
  ot_pay: number;
  late_minutes_total?: number;
  late_deduction?: number;
  nssf_deduction?: number;
  tax_deduction?: number;
  loan_deduction: number;
  other_deductions: number;
  net_salary: number;
  review_status: string;
  finalized_date: string;
  status: string;
}

export interface PayrollFieldChange {
  field: string;
  label: string;
  old_value: number;
  new_value: number;
  unit?: 'KHR' | 'days';
}

export interface PayrollModification {
  id: string;
  payroll_id: string;
  emp_id: string;
  emp_name: string;
  department: string;
  month_year: string;
  modified_at: string;
  modified_by_id: string;
  modified_by_name: string;
  modified_by_role: string;
  reason?: string | null;
  resent_to_employee: boolean;
  net_before: number;
  net_after: number;
  changes: PayrollFieldChange[];
}

export type EmployeeLoanStatus = 'Active' | 'Paid' | 'Paused';

export interface EmployeeLoan {
  id: string;
  loan_id: string;
  emp_id: string;
  emp_name: string;
  department: string;
  principal_amount: number;
  loan_date: string; // YYYY-MM-DD
  start_month: string; // YYYY-MM
  monthly_deduction: number;
  repayment_months: number;
  paid_amount: number;
  remaining_balance: number;
  status: EmployeeLoanStatus;
  note?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string;
}

export type LoanRepaymentType = 'payroll_deduction' | 'manual_payment';

export interface LoanRepayment {
  id: string;
  repayment_id: string;
  loan_id: string;
  emp_id: string;
  payroll_id?: string | null;
  month_year?: string | null;
  amount: number;
  balance_before: number;
  balance_after: number;
  payment_type: LoanRepaymentType;
  note?: string | null;
  recorded_by?: string | null;
  recorded_at: string;
}

export type AccountingDivisionId = 'div1' | 'div2' | 'div3';

export interface AccountingEntry {
  id: string;
  entry_id: string;
  type: 'income' | 'expense';
  division?: AccountingDivisionId;
  date: string;
  category: string;
  amount: number;
  actual_cash_amount?: number;
  qr_amount?: number;
  currency: 'KHR' | 'USD';
  description: string;
  created_by: string;
  status: 'Active' | 'Void';
}

export interface AccountingEntryUpdate {
  division?: AccountingDivisionId;
  date?: string;
  category?: string;
  amount?: number;
  actual_cash_amount?: number | null;
  qr_amount?: number;
  currency?: 'KHR' | 'USD';
  description?: string;
}

export type DayOffWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DayOffOverride {
  emp_id: string;
  date: string; // YYYY-MM-DD
  mode: 'off' | 'work';
  note?: string;
  updated_by?: string;
  updated_at?: string;
}

export interface DayOffSwapRequest {
  id: string;
  swap_id: string;
  requester_emp_id: string;
  requester_name: string;
  department?: string;
  from_date: string; // YYYY-MM-DD
  to_date: string; // YYYY-MM-DD
  target_emp_id?: string;
  target_name?: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  request_date: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export interface DayOffPreferenceSubmission {
  id: string;
  emp_id: string;
  emp_name: string;
  department?: string;
  month_year: string; // YYYY-MM
  requested_dates: string[]; // YYYY-MM-DD chosen by employee
  approved_dates: string[]; // editable by Admin before publishing
  status: 'Pending' | 'Finalized';
  note?: string;
  submitted_at: string;
  updated_at?: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export type DayOffSelectionMode = 'auto' | 'open' | 'closed';

export interface DayOffScheduleConfig {
  monthlyQuotaDays: number;
  maxConcurrentOff: number;
  selectionMode: DayOffSelectionMode;
  weeklyDefaults: Record<string, DayOffWeekday | null>;
  overrides: DayOffOverride[];
}

export interface SystemSettings {
  Store_Name: string;
  Store_Phone: string;
  Store_Address: string;
  Store_Latitude: string;
  Store_Longitude: string;
  Allowed_Radius_Meters: string;
  Max_GPS_Accuracy_Meters: string;
  Office_QR_Secret: string;
  Office_QR_Allow_Static?: string;
  Telegram_Bot_Token: string;
  Telegram_Chat_ID: string;
  Daily_Report_Enabled: string;
  Daily_Report_Time: string;
  Daily_Report_Last_Sent_Date: string;
  Currency_Code: 'KHR' | 'USD';
  Currency_Symbol: '៛' | '$';
  Exchange_Rate: string;
  Payslip_Approval_Hours: string;
  Payslip_Unlock_Extra_Hours: string;
  Accounting_Div_1_Name?: string;
  Accounting_Div_2_Name?: string;
  Accounting_Div_3_Name?: string;
  Accounting_Category_Sheet_Url?: string;
  Accounting_Telegram_Bot_Token?: string;
  Accounting_Telegram_Chat_ID?: string;
  Accounting_Daily_Report_Enabled?: string;
  Accounting_Daily_Report_Time?: string;
  Accounting_Daily_Report_Last_Sent_Date?: string;
  Day_Off_Monthly_Quota?: string;
  Day_Off_Max_Concurrent?: string;
  Day_Off_Selection_Mode?: string;
  Day_Off_Weekly_Defaults_Json?: string;
  Day_Off_Overrides_Json?: string;
  Day_Off_Swaps_Json?: string;
  Day_Off_Monthly_Submissions_Json?: string;
  User_Custom_Permissions_Json?: string;
  Shift_Schedule_Config_Json?: string;
  Employee_Shifts_Json?: string;
  Employee_Weekly_Schedules_Json?: string;
  Attendance_Shift_Tags_Json?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target: string;
  result: string;
  details?: string;
}

export interface CurrentUser {
  employee: Employee;
  email?: string;
  token?: string;
}
