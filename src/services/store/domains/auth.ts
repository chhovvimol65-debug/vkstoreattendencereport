import type {
  AccountingEntry,
  ActiveSessionInfo,
  CurrentUser,
  Employee,
} from '../../../types';
import { MISSING_SUPABASE_ENV_MESSAGE } from '../../../config/supabaseEnv';
import {
  canUserDo,
  getDeviceLabel,
  getOrCreateDeviceId,
  isValidPhoneE164,
  normalizeCambodiaPhone,
  requiresStrictAttendance,
} from '../../../utils/helpers';
import { getShiftLabel, parseAttendanceShiftTagsMap } from '../../shifts';
import { SUPABASE_ENV, supabase } from '../client';
import {
  DEFAULT_SETTINGS,
  isMissingColumnError,
  isMissingFunctionError,
  normalizeDivision,
  parseRpcActionResponse,
} from '../helpers';
import type { StoreContext } from '../internalTypes';
import {
  clearSessionStorage,
  loadFromStorage,
  removeFromStorage,
  sanitizeEmployeeForStorage,
  saveToStorage,
} from '../storage';

export function initStore(ctx: StoreContext): void {
  ctx.state.employees = loadFromStorage('employees', []);
  ctx.state.departments = loadFromStorage('departments', []);
  ctx.state.attendance = loadFromStorage('attendance', []);
  ctx.state.leaves = loadFromStorage('leaves', []);
  ctx.state.payroll = loadFromStorage('payroll', []);
  ctx.state.payrollHistory = loadFromStorage('payroll_history', []);
  ctx.state.payrollModifications = loadFromStorage('payroll_modifications', []);
  ctx.state.employeeLoans = loadFromStorage('employee_loans', []);
  ctx.state.loanRepayments = loadFromStorage('loan_repayments', []);
  ctx.state.accounting = loadFromStorage<AccountingEntry[]>('accounting', []).map(
    (item) => ({
      ...item,
      division: normalizeDivision(item.division),
      actual_cash_amount:
        item.type === 'income' && item.actual_cash_amount != null
          ? Math.max(0, Number(item.actual_cash_amount) || 0)
          : undefined,
      qr_amount: item.type === 'income' ? Math.max(0, Number(item.qr_amount) || 0) : 0,
    })
  );
  ctx.state.settings = {
    ...DEFAULT_SETTINGS,
    ...loadFromStorage('settings', DEFAULT_SETTINGS),
  };
  ctx.state.auditLog = loadFromStorage('audit_log', []);
  ctx.hydrateEmployeesFromSettings();
  const shiftTagsMap = parseAttendanceShiftTagsMap(ctx.state.settings);
  const shiftConfig = ctx.getShiftConfig();
  ctx.state.attendance = ctx.state.attendance.map((rec) => {
    const taggedShift = rec.shift_id || shiftTagsMap[rec.log_id];
    if (!taggedShift) return rec;
    return {
      ...rec,
      shift_id: taggedShift,
      shift_label: rec.shift_label || getShiftLabel(taggedShift, shiftConfig),
    };
  });

  const persistedUser = loadFromStorage<CurrentUser | null>('current_user', null);
  const persistedToken = loadFromStorage<string | null>('session_token', null);
  if (persistedUser && persistedUser.employee && persistedUser.employee.emp_id) {
    const cachedEmp = ctx.state.employees.find(
      (e) => e.emp_id === persistedUser.employee.emp_id
    );
    const baseEmp = cachedEmp
      ? {
          ...cachedEmp,
          bound_device_id:
            cachedEmp.bound_device_id || persistedUser.employee.bound_device_id || null,
        }
      : persistedUser.employee;
    ctx.state.currentUser = {
      ...persistedUser,
      employee: sanitizeEmployeeForStorage(baseEmp),
    };
    ctx.state.sessionToken =
      typeof persistedToken === 'string' && persistedToken.trim()
        ? persistedToken.trim()
        : null;
  } else {
    ctx.state.sessionToken = null;
    ctx.state.currentUser = null;
  }
}

export function persistSession(
  ctx: StoreContext,
  user: CurrentUser | null,
  token?: string | null
): void {
  if (token !== undefined) {
    ctx.state.sessionToken = token && token.trim() ? token.trim() : null;
    if (ctx.state.sessionToken) {
      saveToStorage('session_token', ctx.state.sessionToken);
    } else {
      removeFromStorage('session_token');
    }
  }
  ctx.state.currentUser = user;
  if (user) {
    saveToStorage('current_user', user);
  } else {
    clearSessionStorage();
  }
}

export function getCurrentUser(ctx: StoreContext): CurrentUser | null {
  return ctx.state.currentUser;
}

export function setCurrentUser(ctx: StoreContext, user: CurrentUser | null): void {
  persistSession(ctx, user, user ? undefined : null);
  ctx.notify();
  if (user) {
    void ctx.syncFromSupabase();
  }
}

export function logout(ctx: StoreContext): void {
  const actorEmpId = ctx.state.currentUser?.employee?.emp_id;
  const activeToken = ctx.state.sessionToken;
  const actor = actorEmpId || 'USER';
  if (ctx.state.currentUser) {
    ctx.addAudit('LOGOUT', actor, 'បានចាកចេញពីប្រព័ន្ធ');
  }

  if (actorEmpId && activeToken) {
    void supabase.rpc('app_revoke_session', {
      p_actor_emp_id: actorEmpId,
      p_actor_token: activeToken,
    });
  }
  ctx.state.sessionToken = null;

  ctx.state.employees = [];
  ctx.state.departments = [];
  ctx.state.attendance = [];
  ctx.state.leaves = [];
  ctx.state.payroll = [];
  ctx.state.payrollHistory = [];
  ctx.state.payrollModifications = [];
  ctx.state.employeeLoans = [];
  ctx.state.loanRepayments = [];
  ctx.state.accounting = [];
  ctx.state.auditLog = [];
  ctx.state.settings = {
    ...ctx.state.settings,
    Office_QR_Secret: '',
    Telegram_Bot_Token: '',
    Accounting_Telegram_Bot_Token: '',
  };
  ctx.state.attendanceRangeSyncCache.clear();
  ctx.state.verifiedQrPayloads.clear();
  ctx.state.loansSchemaMissing = false;
  ctx.state.syncGeneration += 1;
  ctx.state.isSyncing = false;
  ctx.state.syncError = null;
  ctx.state.activeSyncPromise = null;
  ctx.state.activeSyncActorId = null;

  clearSessionStorage();

  setCurrentUser(ctx, null);
  supabase.auth.signOut().catch((err) => {
    console.warn('Supabase signOut error:', err);
  });
}

export function validateDeviceForEmployee(ctx: StoreContext, emp: Employee): void {
  if ((emp.role || '').trim().toLowerCase() === 'admin') {
    return;
  }

  const deviceId = getOrCreateDeviceId();

  if (emp.bound_device_id && emp.bound_device_id !== deviceId) {
    throw new Error(
      `គណនី ${emp.name} (${emp.emp_id}) ត្រូវបានចងភ្ជាប់ជាមួយឧបករណ៍ផ្សេង (${emp.bound_device_label || emp.bound_device_id}) រួចហើយ។ សូមទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។`
    );
  }

  if (requiresStrictAttendance(emp.role)) {
    const otherBoundUser = ctx.state.employees.find(
      (other) =>
        other.emp_id !== emp.emp_id &&
        requiresStrictAttendance(other.role) &&
        other.bound_device_id === deviceId
    );
    if (otherBoundUser) {
      throw new Error(
        `ឧបករណ៍នេះត្រូវបានចងភ្ជាប់ជាមួយគណនី ${otherBoundUser.name} (${otherBoundUser.emp_id}) រួចហើយ។ មិនអាចប្រើឧបករណ៍តែមួយសម្រាប់បុគ្គលិកផ្សេងទៀតបានទេ។`
      );
    }
  }
}

export function findEmployeeByPhoneOrEmail(ctx: StoreContext, identifier: string): number {
  const trimmed = (identifier || '').trim();
  if (!trimmed) return -1;
  if (trimmed.includes('@')) {
    const emailLower = trimmed.toLowerCase();
    return ctx.state.employees.findIndex((e) => e.email?.toLowerCase() === emailLower);
  }
  const normalizedPhone = normalizeCambodiaPhone(trimmed);
  if (!normalizedPhone) return -1;
  return ctx.state.employees.findIndex(
    (e) => normalizeCambodiaPhone(e.phone || '') === normalizedPhone
  );
}

export async function syncEmployeeDeviceBindingToSupabase(emp: Employee): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      bound_device_id: emp.bound_device_id ?? null,
      bound_device_label: emp.bound_device_label ?? null,
      device_bound_at: emp.device_bound_at ?? null,
    };
    if (emp.auth_user_id) {
      payload.auth_user_id = emp.auth_user_id;
    }
    const { error } = await supabase
      .from('employees')
      .update(payload)
      .eq('emp_id', emp.emp_id);
    if (error) {
      const code = (error as { code?: string }).code;
      const msg = error.message || '';
      if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
        return;
      }
      if (isMissingColumnError(error)) {
        console.warn(
          'Supabase `employees` missing device-binding columns. Run /supabase/MASTER_MIGRATION.sql in Supabase SQL Editor:',
          msg
        );
      } else {
        console.warn('Supabase device binding sync error:', msg);
      }
    }
  } catch (err) {
    console.warn('Supabase device binding sync warning:', err);
  }
}

export async function loginWithPhonePin(
  ctx: StoreContext,
  phoneInput: string,
  pinInput: string
): Promise<CurrentUser> {
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }

  const normalizedPhone = normalizeCambodiaPhone(phoneInput);
  if (!isValidPhoneE164(normalizedPhone)) {
    throw new Error(
      'សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678 ឬ +85512345678)។'
    );
  }

  const cleanPin = (pinInput || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanPin)) {
    throw new Error('សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ឱ្យបានត្រឹមត្រូវ។');
  }

  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  const { data: rpcData, error: rpcErr } = await supabase.rpc('verify_employee_pin_login', {
    p_phone: normalizedPhone,
    p_pin: cleanPin,
    p_device_id: deviceId,
    p_device_label: deviceLabel,
  });

  if (!rpcErr && rpcData) {
    const result = rpcData as {
      ok?: boolean;
      code?: string;
      message?: string;
      was_unbound?: boolean;
      session_token?: string;
      employee?: Record<string, unknown>;
    };
    if (!result.ok || !result.employee) {
      if (result.code === 'DB_EMPTY') {
        ctx.state.supabaseEmployeeCount = 0;
      }
      throw new Error(result.message || 'មានបញ្ហាក្នុងការផ្ទៀងផ្ទាត់គណនី។');
    }

    const verifiedEmp = ctx.mapSupabaseEmployeeRow(result.employee);
    const nextToken =
      typeof result.session_token === 'string' && result.session_token.trim()
        ? result.session_token.trim()
        : null;
    ctx.setLastLoginPhone(normalizedPhone);
    ctx.state.isSupabaseConnected = true;
    if (ctx.state.supabaseEmployeeCount === 0) {
      ctx.state.supabaseEmployeeCount = null;
    }

    const existingIdx = ctx.state.employees.findIndex((e) => e.emp_id === verifiedEmp.emp_id);
    if (existingIdx >= 0) {
      ctx.state.employees[existingIdx] = verifiedEmp;
    } else {
      ctx.state.employees = [...ctx.state.employees, verifiedEmp];
    }
    saveToStorage('employees', ctx.state.employees);

    const user: CurrentUser = {
      employee: verifiedEmp,
      email: verifiedEmp.email || undefined,
    };

    persistSession(ctx, user, nextToken);
    ctx.state.isSyncing = true;
    ctx.state.syncError = null;
    ctx.addAudit(
      result.was_unbound ? 'PIN_LOGIN_DEVICE_BIND' : 'PIN_LOGIN',
      verifiedEmp.emp_id,
      `ចូលប្រើតាម Phone + 6-Digit PIN (${normalizedPhone} · ${deviceLabel})`
    );
    ctx.notify();

    void ctx.syncFromSupabase();
    return user;
  }

  if (rpcErr && !isMissingFunctionError(rpcErr)) {
    throw new Error(`មិនអាចតភ្ជាប់ទៅ Supabase Database បានទេ (${rpcErr.message})។`);
  }

  throw new Error(
    'ប្រព័ន្ធផ្ទៀងផ្ទាត់ PIN សុវត្ថិភាព (verify_employee_pin_login RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូមឱ្យ Admin Run ឯកសារ SQL Migration ក្នុង Supabase SQL Editor ជាមុនសិន។'
  );
}

export async function checkSupabaseSetupStatus(ctx: StoreContext): Promise<{
  isDbEmpty: boolean;
  missingSchemaColumns: boolean;
  projectRef: string;
  configError?: string | null;
}> {
  const projectRef = SUPABASE_ENV.projectRef;
  if (!SUPABASE_ENV.isConfigured) {
    return {
      isDbEmpty: false,
      missingSchemaColumns: false,
      projectRef,
      configError: SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE,
    };
  }

  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc('check_app_bootstrap_status');
    if (!rpcErr && rpcData) {
      const res = rpcData as {
        is_db_empty?: boolean;
        missing_schema_columns?: boolean;
        employee_count?: number;
      };
      if (typeof res.employee_count === 'number') {
        ctx.state.supabaseEmployeeCount = res.employee_count;
      }
      return {
        isDbEmpty: Boolean(res.is_db_empty),
        missingSchemaColumns: Boolean(res.missing_schema_columns),
        projectRef,
      };
    }

    if (rpcErr && isMissingFunctionError(rpcErr)) {
      return { isDbEmpty: false, missingSchemaColumns: true, projectRef };
    }

    return { isDbEmpty: false, missingSchemaColumns: false, projectRef };
  } catch {
    return { isDbEmpty: false, missingSchemaColumns: false, projectRef };
  }
}

export async function checkSupabaseEmployeesEmpty(ctx: StoreContext): Promise<boolean> {
  const status = await checkSupabaseSetupStatus(ctx);
  return status.isDbEmpty;
}

export async function bootstrapFirstAdmin(
  ctx: StoreContext,
  params: {
    name: string;
    phone: string;
    pin: string;
  }
): Promise<CurrentUser> {
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }

  const cleanName = (params.name || '').trim();
  if (!cleanName) {
    throw new Error('សូមបញ្ចូលឈ្មោះ Admin ជាមុនសិន។');
  }

  const normalizedPhone = normalizeCambodiaPhone(params.phone);
  if (!isValidPhoneE164(normalizedPhone)) {
    throw new Error('សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (ឧ. 017 253 063)។');
  }

  const cleanPin = (params.pin || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanPin)) {
    throw new Error('សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (0-9)។');
  }

  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  const { data: rpcData, error: rpcErr } = await supabase.rpc('bootstrap_first_admin', {
    p_name: cleanName,
    p_phone: params.phone.trim(),
    p_pin: cleanPin,
    p_device_id: deviceId,
    p_device_label: deviceLabel,
  });

  if (!rpcErr && rpcData) {
    const res = rpcData as {
      ok?: boolean;
      message?: string;
      session_token?: string;
      employee?: Record<string, unknown>;
    };
    if (!res.ok || !res.employee) {
      throw new Error(res.message || 'មិនអាចបង្កើតគណនី Admin ដំបូងបានទេ។');
    }
    const createdEmp = ctx.mapSupabaseEmployeeRow(res.employee);
    const nextToken =
      typeof res.session_token === 'string' && res.session_token.trim()
        ? res.session_token.trim()
        : null;
    ctx.setLastLoginPhone(normalizedPhone);
    ctx.state.supabaseEmployeeCount = 1;
    ctx.state.employees = [createdEmp];
    saveToStorage('employees', ctx.state.employees);

    const user: CurrentUser = { employee: createdEmp };
    persistSession(ctx, user, nextToken);
    ctx.state.isSyncing = true;
    ctx.state.syncError = null;
    ctx.addAudit(
      'BOOTSTRAP_FIRST_ADMIN',
      createdEmp.emp_id,
      `បានបង្កើតគណនី Admin ដំបូងក្នុង Supabase (${normalizedPhone} · ${deviceLabel})`
    );
    ctx.notify();
    void ctx.syncFromSupabase();
    return user;
  }

  if (rpcErr && !isMissingFunctionError(rpcErr)) {
    throw new Error(`មិនអាចបង្កើតគណនី Admin ក្នុង Supabase បានទេ (${rpcErr.message})។`);
  }

  throw new Error(
    'ប្រព័ន្ធបង្កើត Admin ដំបូង (bootstrap_first_admin RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូម Run ឯកសារ SQL Migration ក្នុង Supabase SQL Editor ជាមុនសិន។'
  );
}

export function resetEmployeeDevice(ctx: StoreContext, id: string): Employee {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'emp_reset_device')) {
    throw new Error('អ្នកមិនមានសិទ្ធិ Reset ឧបករណ៍បុគ្គលិកទេ។');
  }

  const index = ctx.state.employees.findIndex((e) => e.id === id);
  if (index === -1) {
    throw new Error('រកមិនឃើញបុគ្គលិកនេះទេ');
  }

  const prev = ctx.state.employees[index];
  const updated: Employee = {
    ...prev,
    bound_device_id: null,
    bound_device_label: null,
    device_bound_at: null,
    is_device_bound: false,
  };

  ctx.state.employees[index] = updated;
  saveToStorage('employees', ctx.state.employees);

  if (ctx.state.currentUser?.employee?.id === updated.id) {
    persistSession(ctx, { ...ctx.state.currentUser, employee: updated });
  }

  ctx.addAudit(
    'RESET_EMPLOYEE_DEVICE',
    updated.emp_id,
    `Admin បាន Reset ការចងឧបករណ៍របស់ ${updated.name} (មុន: ${prev.bound_device_label || 'N/A'})`
  );
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const { data, error } = await supabase.rpc('admin_reset_employee_device', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_target_emp_id: updated.emp_id,
      });
      const rpcData = parseRpcActionResponse(data);
      if (!error && rpcData?.ok) return;
      if (error && isMissingFunctionError(error)) {
        await syncEmployeeDeviceBindingToSupabase(updated);
        return;
      }
      const msg =
        rpcData?.message || error?.message || 'មិនអាច Reset ឧបករណ៍ក្នុង Supabase បានទេ។';
      console.warn('Supabase resetEmployeeDevice RPC warning:', msg);
      ctx.reportSupabaseWriteError('Reset Device', msg);
      void ctx.refreshEmployeesFromSupabase(false);
    }
  })();

  return updated;
}

export function getCurrentDeviceInfo(): { deviceId: string; deviceLabel: string } {
  return {
    deviceId: getOrCreateDeviceId(),
    deviceLabel: getDeviceLabel(),
  };
}

export async function changeOwnPin(
  ctx: StoreContext,
  currentPin: string,
  newPin: string
): Promise<{ message: string }> {
  const emp = ctx.state.currentUser?.employee;
  if (!emp) {
    throw new Error('សូមចូលប្រើប្រាស់គណនីជាមុនសិន។');
  }
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }
  if (!ctx.state.sessionToken) {
    throw new Error(
      'សម័យប្រើប្រាស់របស់អ្នកមិនទាន់មាន Session Token ទេ។ សូមចាកចេញ រួចចូលប្រើម្តងទៀតដើម្បីប្តូរលេខកូដ PIN។'
    );
  }

  const cleanCurrent = (currentPin || '').replace(/\D/g, '');
  const cleanNew = (newPin || '').replace(/\D/g, '');

  if (!/^\d{6}$/.test(cleanCurrent)) {
    throw new Error('សូមបញ្ចូលលេខកូដ PIN បច្ចុប្បន្ន ៦ ខ្ទង់ឱ្យបានត្រឹមត្រូវ។');
  }
  if (!/^\d{6}$/.test(cleanNew)) {
    throw new Error('លេខកូដ PIN ថ្មីត្រូវតែមាន ៦ ខ្ទង់ជាលេខប៉ុណ្ណោះ។');
  }
  if (cleanNew === cleanCurrent) {
    throw new Error('លេខកូដ PIN ថ្មីត្រូវតែខុសពីលេខកូដ PIN បច្ចុប្បន្ន។');
  }

  const { data, error } = await supabase.rpc('change_own_employee_pin', {
    p_actor_emp_id: emp.emp_id,
    p_actor_token: ctx.state.sessionToken,
    p_current_pin: cleanCurrent,
    p_new_pin: cleanNew,
  });

  if (error) {
    if (isMissingFunctionError(error)) {
      throw new Error(
        'មុខងារប្តូរ PIN ដោយខ្លួនឯង (change_own_employee_pin RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូមឱ្យ Admin Run ឯកសារ supabase/MASTER_MIGRATION.sql ក្នុង Supabase SQL Editor ជាមុនសិន។'
      );
    }
    throw new Error(`មិនអាចប្តូរលេខកូដ PIN បានទេ (${error.message})។`);
  }

  const rpcRes = parseRpcActionResponse(data);
  if (!rpcRes?.ok) {
    throw new Error(
      rpcRes?.message || 'មិនអាចប្តូរលេខកូដ PIN បានទេ។ សូមពិនិត្យ PIN បច្ចុប្បន្នម្តងទៀត។'
    );
  }

  const updatedEmp: Employee = { ...emp, has_pin: true };
  const empIdx = ctx.state.employees.findIndex((item) => item.emp_id === emp.emp_id);
  if (empIdx >= 0) {
    ctx.state.employees[empIdx] = updatedEmp;
    saveToStorage('employees', ctx.state.employees);
  }
  persistSession(ctx, { ...ctx.state.currentUser, employee: updatedEmp });
  ctx.addAudit(
    'CHANGE_OWN_PIN',
    emp.emp_id,
    'បានផ្លាស់ប្តូរលេខកូដ PIN ផ្ទាល់ខ្លួនដោយជោគជ័យ'
  );
  ctx.notify();

  return {
    message: rpcRes.message || 'បានផ្លាស់ប្តូរលេខកូដ PIN ថ្មីដោយជោគជ័យ។',
  };
}

export async function refreshLocalCacheSafely(ctx: StoreContext): Promise<void> {
  [
    'employees',
    'departments',
    'attendance',
    'leaves',
    'payroll',
    'payroll_history',
    'payroll_modifications',
    'employee_loans',
    'loan_repayments',
    'accounting',
    'audit_log',
  ].forEach(removeFromStorage);

  ctx.state.lastSettingsSyncedAt = 0;
  ctx.state.attendanceRangeSyncCache.clear();
  await ctx.syncFromSupabase();
}

export async function listOwnActiveSessions(ctx: StoreContext): Promise<ActiveSessionInfo[]> {
  const emp = ctx.state.currentUser?.employee;
  const token = ctx.state.sessionToken;
  if (!emp || !token) {
    throw new Error('សូមចូលប្រើប្រាស់គណនីឡើងវិញ ដើម្បីមើលបញ្ជីឧបករណ៍ដែលកំពុងសកម្ម។');
  }
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }

  const { data, error } = await supabase.rpc('app_list_own_sessions', {
    p_actor_emp_id: emp.emp_id,
    p_actor_token: token,
  });

  if (error) {
    if (isMissingFunctionError(error)) {
      throw new Error(
        'មុខងារគ្រប់គ្រងឧបករណ៍សកម្ម (app_list_own_sessions RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូម Run ឯកសារ supabase/MASTER_MIGRATION.sql ក្នុង Supabase SQL Editor ជាមុនសិន។'
      );
    }
    throw new Error(`មិនអាចទាញបញ្ជីឧបករណ៍សកម្មបានទេ (${error.message})។`);
  }

  const payload = (data && typeof data === 'object' ? data : {}) as {
    ok?: boolean;
    message?: string;
    sessions?: Array<{
      id?: string;
      device_label?: string | null;
      created_at?: string;
      last_used_at?: string;
      expires_at?: string;
      is_current?: boolean;
    }>;
  };

  if (!payload.ok) {
    throw new Error(payload.message || 'មិនអាចទាញបញ្ជីឧបករណ៍សកម្មបានទេ។');
  }

  return Array.isArray(payload.sessions)
    ? payload.sessions
        .filter((s) => Boolean(s && s.id))
        .map((s) => ({
          id: String(s.id),
          device_label: (s.device_label || 'ឧបករណ៍មិនស្គាល់').trim(),
          created_at: s.created_at || '',
          last_used_at: s.last_used_at || '',
          expires_at: s.expires_at || '',
          is_current: Boolean(s.is_current),
        }))
    : [];
}

export async function revokeOwnSessionById(
  ctx: StoreContext,
  sessionId: string
): Promise<void> {
  const emp = ctx.state.currentUser?.employee;
  const token = ctx.state.sessionToken;
  if (!emp || !token) {
    throw new Error('សូមចូលប្រើប្រាស់គណនីឡើងវិញ ដើម្បីបិទសម័យប្រើប្រាស់។');
  }
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }
  if (!sessionId || !sessionId.trim()) {
    throw new Error('មិនបានបញ្ជាក់លេខសម្គាល់ឧបករណ៍ទេ។');
  }

  const { data, error } = await supabase.rpc('app_revoke_own_session_by_id', {
    p_actor_emp_id: emp.emp_id,
    p_actor_token: token,
    p_session_id: sessionId.trim(),
  });

  if (error) {
    if (isMissingFunctionError(error)) {
      throw new Error(
        'មុខងារបិទសម័យប្រើប្រាស់ (app_revoke_own_session_by_id RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូម Run ឯកសារ supabase/MASTER_MIGRATION.sql ក្នុង Supabase SQL Editor ជាមុនសិន។'
      );
    }
    throw new Error(`មិនអាចបិទសម័យប្រើប្រាស់បានទេ (${error.message})។`);
  }

  const rpcRes = parseRpcActionResponse(data);
  if (!rpcRes?.ok) {
    throw new Error(rpcRes?.message || 'មិនអាចបិទសម័យប្រើប្រាស់លើឧបករណ៍នេះបានទេ។');
  }
}

export async function revokeOtherOwnSessions(ctx: StoreContext): Promise<number> {
  const emp = ctx.state.currentUser?.employee;
  const token = ctx.state.sessionToken;
  if (!emp || !token) {
    throw new Error('សូមចូលប្រើប្រាស់គណនីឡើងវិញ ដើម្បីបិទសម័យប្រើប្រាស់។');
  }
  if (!SUPABASE_ENV.isConfigured) {
    throw new Error(SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE);
  }

  const { data, error } = await supabase.rpc('app_revoke_other_own_sessions', {
    p_actor_emp_id: emp.emp_id,
    p_actor_token: token,
  });

  if (error) {
    if (isMissingFunctionError(error)) {
      throw new Error(
        'មុខងារបិទឧបករណ៍ផ្សេងៗទាំងអស់ (app_revoke_other_own_sessions RPC) មិនទាន់ត្រូវបានដំឡើងក្នុង Supabase ទេ។ សូម Run ឯកសារ supabase/MASTER_MIGRATION.sql ក្នុង Supabase SQL Editor ជាមុនសិន។'
      );
    }
    throw new Error(`មិនអាចបិទសម័យប្រើប្រាស់ឧបករណ៍ផ្សេងៗបានទេ (${error.message})។`);
  }

  const payload = (data && typeof data === 'object' ? data : {}) as {
    ok?: boolean;
    message?: string;
    revoked_count?: number;
  };
  if (!payload.ok) {
    throw new Error(payload.message || 'មិនអាចបិទសម័យប្រើប្រាស់ឧបករណ៍ផ្សេងៗបានទេ។');
  }
  return typeof payload.revoked_count === 'number' ? payload.revoked_count : 0;
}
