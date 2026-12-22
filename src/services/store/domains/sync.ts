import type {
  AccountingDivisionId,
  AccountingEntry,
  AttendanceRecord,
  CompanyShiftConfig,
  Employee,
  EmployeeLoanStatus,
  PayrollFieldChange,
  ShiftId,
  UserPermissionOverrides,
} from '../../../types';
import { MISSING_SUPABASE_ENV_MESSAGE } from '../../../config/supabaseEnv';
import { canUserDo, canUserView, generateUid, getTodayDateString } from '../../../utils/helpers';
import {
  getShiftLabel,
  normalizeEmployeeShiftMode,
  normalizeShiftId,
  parseAttendanceShiftTagsMap,
  parseEmployeeShiftsMap,
} from '../../shifts';
import { SUPABASE_ENV, supabase } from '../client';
import {
  asGender,
  asLeaveType,
  asNullableStr,
  asOptStr,
  asStr,
  asUserRole,
  isMissingColumnError,
  isMissingFunctionError,
  isMissingTableError,
  normalizeDivision,
} from '../helpers';
import type { StoreContext, SupabaseErrorLike, SupabaseRow } from '../internalTypes';
import { loadFromStorage, saveToStorage } from '../storage';

export const ATTENDANCE_SYNC_COLUMNS =
  'id,log_id,emp_id,emp_name,date,check_in,check_out,work_hours,status,latitude,longitude,lat,lng,distance_meters,gps_accuracy_meters,is_within_perimeter,within_radius,device_id,device_label,verification_method,shift_id,shift_label,scheduled_start,scheduled_end,late_minutes,early_leave_minutes';

export function hydrateEmployeesFromSettings(ctx: StoreContext): void {
  const customMap = ctx.getCustomPermissionsMap();
  const shiftsMap = parseEmployeeShiftsMap(ctx.state.settings);
  ctx.state.employees = ctx.state.employees.map((emp) => {
    const nextCustom = customMap[emp.emp_id] ?? emp.custom_permissions ?? null;
    const nextShift =
      shiftsMap[emp.emp_id] ??
      normalizeEmployeeShiftMode(emp.shift_assignment) ??
      'shift1';
    return {
      ...emp,
      custom_permissions: ctx.sanitizeEmployeeCustomPermissions(emp.role, nextCustom),
      shift_assignment: nextShift,
    };
  });
  saveToStorage('employees', ctx.state.employees);

  if (ctx.state.currentUser?.employee) {
    const prevEmp = ctx.state.currentUser.employee;
    const fresh = ctx.state.employees.find((e) => e.emp_id === prevEmp.emp_id);
    if (fresh) {
      const hydratedFresh: Employee =
        fresh.is_device_bound &&
        !fresh.bound_device_id &&
        prevEmp.bound_device_id
          ? { ...fresh, bound_device_id: prevEmp.bound_device_id }
          : fresh;
      ctx.persistSession({ ...ctx.state.currentUser, employee: hydratedFresh });
    }
  }
}

export function mapSupabaseEmployeeRow(
  ctx: StoreContext,
  e: SupabaseRow,
  localPrev?: Employee
): Employee {
  const empCode = asStr(e.emp_id) || asStr(e.id);
  const customMap = ctx.getCustomPermissionsMap();
  const shiftsMap = parseEmployeeShiftsMap(ctx.state.settings);
  const empRole = asUserRole(e.role, localPrev?.role || 'Staff');
  const rowCustomPerm =
    e.custom_permissions && typeof e.custom_permissions === 'object'
      ? (e.custom_permissions as UserPermissionOverrides)
      : undefined;
  const rawCustom =
    customMap[empCode] ??
    (e.custom_permissions !== undefined ? rowCustomPerm ?? null : localPrev?.custom_permissions) ??
    null;
  const resolvedShift =
    shiftsMap[empCode] ??
    normalizeEmployeeShiftMode(e.shift_assignment) ??
    normalizeEmployeeShiftMode(localPrev?.shift_assignment) ??
    'shift1';
  const emailStr = asStr(e.email) || localPrev?.email || '';
  const emailPrefix = asOptStr(e.email)?.split('@')[0];
  return {
    id: asStr(e.id) || localPrev?.id || empCode,
    emp_id: empCode,
    name: asStr(e.name) || asStr(e.khmer_name) || localPrev?.name || 'បុគ្គលិក',
    gender: asGender(e.gender, localPrev?.gender || 'Male'),
    department: asStr(e.department) || localPrev?.department || 'រដ្ឋបាល & ធនធានមនុស្ស',
    position: asStr(e.position) || localPrev?.position || '',
    role: empRole,
    base_salary: Number(e.base_salary) || 0,
    salary_type: e.salary_type === 'USD' ? 'USD' : 'KHR',
    status: e.status === 'active' || e.status === 'Active' ? 'Active' : 'Inactive',
    phone: asStr(e.phone) || localPrev?.phone || '',
    username: asStr(e.username) || localPrev?.username || empCode || emailPrefix || empCode,
    email: emailStr,
    login_pin:
      e.login_pin !== undefined
        ? e.login_pin
          ? String(e.login_pin).trim()
          : null
        : undefined,
    has_pin:
      e.has_pin !== undefined
        ? Boolean(e.has_pin)
        : e.login_pin !== undefined
          ? Boolean(e.login_pin && /^\d{6}$/.test(String(e.login_pin).trim()))
          : Boolean(
              localPrev?.has_pin ||
                (localPrev?.login_pin && /^\d{6}$/.test(String(localPrev.login_pin).trim()))
            ),
    auth_user_id:
      e.auth_user_id !== undefined ? asOptStr(e.auth_user_id) : localPrev?.auth_user_id,
    bound_device_id:
      e.bound_device_id !== undefined
        ? asNullableStr(e.bound_device_id)
        : (localPrev?.bound_device_id ?? null),
    bound_device_label:
      e.bound_device_label !== undefined
        ? asNullableStr(e.bound_device_label)
        : (localPrev?.bound_device_label ?? null),
    device_bound_at:
      e.device_bound_at !== undefined
        ? asNullableStr(e.device_bound_at)
        : (localPrev?.device_bound_at ?? null),
    is_device_bound:
      e.is_device_bound !== undefined
        ? Boolean(e.is_device_bound)
        : Boolean(
            e.bound_device_id !== undefined
              ? e.bound_device_id
              : localPrev?.is_device_bound ?? localPrev?.bound_device_id
          ),
    custom_permissions: ctx.sanitizeEmployeeCustomPermissions(empRole, rawCustom),
    shift_assignment: resolvedShift,
  };
}

function isUnauthorizedSyncError(err: SupabaseErrorLike): boolean {
  if (!err) return false;
  if (err.code === 'UNAUTHORIZED') return true;
  return /សម័យប្រើប្រាស់មិនត្រឹមត្រូវ|ឧបករណ៍មិនត្រូវគ្នា|unauthorized/i.test(err.message || '');
}

function buildSessionExpiredMessage(hasSessionToken: boolean): string {
  if (!hasSessionToken) {
    return 'សម័យប្រើប្រាស់មិនទាន់មាន Session Token ត្រឹមត្រូវទេ។ សូមចុច "ចូលប្រើឡើងវិញ" ដើម្បីចូលគណនីម្តងទៀត។';
  }
  return 'សម័យប្រើប្រាស់បានផុតកំណត់ ឬឧបករណ៍មិនត្រូវគ្នា។ សូមចុច "ចូលប្រើឡើងវិញ" ដើម្បីបន្តប្រើប្រាស់។';
}

async function refreshEmployeesInternal(
  ctx: StoreContext,
  throwOnError = false
): Promise<{ employees: Employee[]; error: SupabaseErrorLike }> {
  try {
    const actorEmp = ctx.state.currentUser?.employee;
    if (!actorEmp) {
      if (throwOnError) {
        throw new Error('សូមចូលប្រើប្រាស់គណនីជាមុនសិន ដើម្បីទាញទិន្នន័យបុគ្គលិក។');
      }
      return { employees: ctx.state.employees, error: null };
    }

    let empRows: SupabaseRow[] | null = null;
    let empErr: SupabaseErrorLike = null;

    const scopedRes = await ctx.fetchScopedTableViaRpc({ table: 'employees', limit: 500 });
    if (scopedRes.usedRpc && !scopedRes.error && Array.isArray(scopedRes.rows)) {
      empRows = scopedRes.rows;
    } else if (
      !scopedRes.usedRpc ||
      (scopedRes.error && /Unsupported table scope/i.test(scopedRes.error.message || ''))
    ) {
      const rpcRes = await supabase.rpc('get_employees_public');
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        empRows = rpcRes.data as SupabaseRow[];
      } else {
        const pubRes = await supabase.from('employees_public').select('*');
        if (!pubRes.error && Array.isArray(pubRes.data)) {
          empRows = pubRes.data as SupabaseRow[];
        } else if (
          (rpcRes.error && isMissingFunctionError(rpcRes.error)) ||
          isMissingTableError(pubRes.error)
        ) {
          const fallback = await supabase.from('employees').select('*');
          empRows = (fallback.data as SupabaseRow[] | null) ?? null;
          empErr = fallback.error;
        } else {
          empErr = pubRes.error || rpcRes.error;
        }
      }
    } else {
      empErr = scopedRes.error;
    }

    if (empErr) {
      ctx.state.isSupabaseConnected = false;
      if (throwOnError) {
        if (isUnauthorizedSyncError(empErr)) {
          throw new Error(buildSessionExpiredMessage(Boolean(ctx.state.sessionToken)));
        }
        throw new Error(
          `មិនអាចទាញទិន្នន័យបុគ្គលិកពី Supabase Database បានទេ (${empErr.message})។ សូមពិនិត្យការកំណត់ RLS Policy ឬអ៊ីនធឺណិត។`
        );
      }
      return { employees: ctx.state.employees, error: empErr };
    }

    ctx.state.isSupabaseConnected = true;
    ctx.state.supabaseEmployeeCount = Array.isArray(empRows) ? empRows.length : null;
    if (Array.isArray(empRows)) {
      if (empRows.length > 0) {
        const localEmpMap = new Map(ctx.state.employees.map((item) => [item.emp_id, item]));
        ctx.state.employees = empRows.map((e: SupabaseRow) => {
          const empCode = asStr(e.emp_id) || asStr(e.id);
          return mapSupabaseEmployeeRow(ctx, e, localEmpMap.get(empCode));
        });
      } else {
        ctx.state.employees = [];
      }
      saveToStorage('employees', ctx.state.employees);

      if (ctx.state.currentUser?.employee) {
        const prevEmp = ctx.state.currentUser.employee;
        const fresh = ctx.state.employees.find((e) => e.emp_id === prevEmp.emp_id);
        if (fresh) {
          const hydratedFresh: Employee =
            fresh.is_device_bound &&
            !fresh.bound_device_id &&
            prevEmp.bound_device_id
              ? { ...fresh, bound_device_id: prevEmp.bound_device_id }
              : fresh;
          ctx.persistSession({ ...ctx.state.currentUser, employee: hydratedFresh });
        }
      }
      ctx.notify();
    }
    return { employees: ctx.state.employees, error: null };
  } catch (err) {
    if (throwOnError) throw err;
    console.warn('Supabase live employee refresh warning:', err);
    return {
      employees: ctx.state.employees,
      error: { message: err instanceof Error ? err.message : 'Employee refresh error' },
    };
  }
}

export async function refreshEmployeesFromSupabase(
  ctx: StoreContext,
  throwOnError = false
): Promise<Employee[]> {
  const res = await refreshEmployeesInternal(ctx, throwOnError);
  return res.employees;
}

export function mapSupabaseAttendanceRow(
  a: SupabaseRow,
  localByLogId: Map<string, AttendanceRecord>,
  localByComposite: Map<string, AttendanceRecord>,
  shiftTagsMap: Record<string, ShiftId>,
  shiftConfig: CompanyShiftConfig,
  empMap: Map<string, Employee>
): AttendanceRecord {
  const empCode = asStr(a.emp_id) || asStr(a.employee_id);
  const rowLogId = asStr(a.log_id) || asStr(a.id);
  const rawShift = a.shift_id || shiftTagsMap[rowLogId];
  const resolvedShiftId: ShiftId | undefined = normalizeShiftId(rawShift) ?? undefined;
  const dateStr = asStr(a.date);
  const localPrev =
    (rowLogId ? localByLogId.get(rowLogId) : undefined) ||
    localByComposite.get(`${empCode}_${dateStr}_${resolvedShiftId || 'shift1'}`);
  const finalShiftId = resolvedShiftId ?? localPrev?.shift_id;
  const finalShiftLabel =
    asOptStr(a.shift_label) ||
    localPrev?.shift_label ||
    (finalShiftId ? getShiftLabel(finalShiftId, shiftConfig) : undefined);
  const empRef = empMap.get(empCode);
  const rawStatus = asStr(a.status).trim().toLowerCase();
  const mappedStatus: AttendanceRecord['status'] =
    rawStatus === 'late'
      ? 'Late'
      : rawStatus === 'half day' || rawStatus === 'half_day'
        ? 'Half Day'
        : rawStatus === 'on leave' || rawStatus === 'on_leave'
          ? 'On Leave'
          : 'Present';
  return {
    id: asStr(a.id) || asStr(a.log_id) || localPrev?.id || generateUid('ATT'),
    log_id: asStr(a.log_id) || asStr(a.id) || localPrev?.log_id || generateUid('LOG'),
    emp_id: empCode,
    emp_name: asStr(a.emp_name) || asStr(a.employee_name) || empRef?.name || localPrev?.emp_name || empCode,
    date: dateStr,
    check_in: asStr(a.check_in) || asStr(a.check_in_time),
    check_out: asOptStr(a.check_out) || asOptStr(a.check_out_time) || null,
    work_hours: a.work_hours != null ? Number(a.work_hours) : null,
    status: mappedStatus,
    latitude:
      a.latitude != null
        ? Number(a.latitude)
        : a.lat != null
          ? Number(a.lat)
          : null,
    longitude:
      a.longitude != null
        ? Number(a.longitude)
        : a.lng != null
          ? Number(a.lng)
          : null,
    distance_meters: a.distance_meters != null ? Number(a.distance_meters) : null,
    gps_accuracy_meters:
      a.gps_accuracy_meters != null
        ? Number(a.gps_accuracy_meters)
        : (localPrev?.gps_accuracy_meters ?? null),
    within_radius:
      a.within_radius !== undefined
        ? Boolean(a.within_radius)
        : a.is_within_perimeter !== undefined
          ? Boolean(a.is_within_perimeter)
          : true,
    device_id:
      a.device_id !== undefined ? asNullableStr(a.device_id) : (localPrev?.device_id ?? null),
    device_label:
      a.device_label !== undefined
        ? asNullableStr(a.device_label)
        : (localPrev?.device_label ?? null),
    check_in_photo:
      a.check_in_photo !== undefined
        ? asNullableStr(a.check_in_photo)
        : (localPrev?.check_in_photo ?? null),
    check_out_photo:
      a.check_out_photo !== undefined
        ? asNullableStr(a.check_out_photo)
        : (localPrev?.check_out_photo ?? null),
    verification_method:
      a.verification_method !== undefined
        ? asNullableStr(a.verification_method)
        : (localPrev?.verification_method ?? null),
    shift_id: finalShiftId,
    shift_label: finalShiftLabel,
    scheduled_start:
      a.scheduled_start !== undefined
        ? asNullableStr(a.scheduled_start)
        : (localPrev?.scheduled_start ?? null),
    scheduled_end:
      a.scheduled_end !== undefined
        ? asNullableStr(a.scheduled_end)
        : (localPrev?.scheduled_end ?? null),
    late_minutes:
      a.late_minutes != null
        ? Number(a.late_minutes)
        : (localPrev?.late_minutes ?? null),
    early_leave_minutes:
      a.early_leave_minutes != null
        ? Number(a.early_leave_minutes)
        : (localPrev?.early_leave_minutes ?? null),
  };
}

export async function syncAttendanceForDateRange(
  ctx: StoreContext,
  fromDate: string,
  toDate: string,
  force = false
): Promise<AttendanceRecord[]> {
  if (!fromDate || !toDate || fromDate > toDate) {
    return [...ctx.state.attendance];
  }
  const actor = ctx.state.currentUser?.employee;
  if (!actor) return [...ctx.state.attendance];

  const scopeAllAttendance =
    canUserView(actor, 'dashboard') ||
    canUserView(actor, 'reports') ||
    canUserDo(actor, 'payroll_generate') ||
    canUserDo(actor, 'dayoff_manage') ||
    canUserView(actor, 'settings');
  const cacheKey = `${fromDate}_${toDate}_${scopeAllAttendance ? 'ALL' : actor.emp_id}`;
  const lastFetched = ctx.state.attendanceRangeSyncCache.get(cacheKey) || 0;
  if (!force && lastFetched > 0 && Date.now() - lastFetched < 60_000) {
    return [...ctx.state.attendance];
  }

  try {
    let attRows: SupabaseRow[] | null = null;
    let attErr: SupabaseErrorLike = null;

    const rpcRes = await ctx.fetchScopedTableViaRpc({
      table: 'attendance',
      limit: 2000,
      fromDate,
      toDate,
    });
    if (rpcRes.usedRpc) {
      attRows = rpcRes.rows;
      attErr = rpcRes.error;
    } else {
      const buildQuery = (columns: string) => {
        let q = supabase
          .from('attendance')
          .select(columns)
          .gte('date', fromDate)
          .lte('date', toDate)
          .order('date', { ascending: false })
          .limit(2000);
        if (!scopeAllAttendance) {
          q = q.eq('emp_id', actor.emp_id);
        }
        return q;
      };

      const first = await buildQuery(ATTENDANCE_SYNC_COLUMNS);
      attRows = (first.data as SupabaseRow[] | null) ?? null;
      attErr = first.error;
      if (attErr && isMissingColumnError(attErr)) {
        const fallback = await buildQuery('*');
        attRows = (fallback.data as SupabaseRow[] | null) ?? null;
        attErr = fallback.error;
      }
    }

    if (!attErr && Array.isArray(attRows)) {
      ctx.state.attendanceRangeSyncCache.set(cacheKey, Date.now());
      const localByLogId = new Map(ctx.state.attendance.map((rec) => [rec.log_id, rec]));
      const localByComposite = new Map(
        ctx.state.attendance.map((rec) => [
          `${rec.emp_id}_${rec.date}_${normalizeShiftId(rec.shift_id) || 'shift1'}`,
          rec,
        ])
      );
      const shiftTagsMap = parseAttendanceShiftTagsMap(ctx.state.settings);
      const shiftConfig = ctx.getShiftConfig();
      const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));

      const mapped = attRows.map((a: SupabaseRow) =>
        mapSupabaseAttendanceRow(
          a,
          localByLogId,
          localByComposite,
          shiftTagsMap,
          shiftConfig,
          empMap
        )
      );

      const mergedByKey = new Map<string, AttendanceRecord>();
      for (const rec of ctx.state.attendance) {
        const key = `${rec.emp_id}_${rec.date}_${normalizeShiftId(rec.shift_id) || 'shift1'}`;
        mergedByKey.set(key, rec);
      }
      for (const rec of mapped) {
        const key = `${rec.emp_id}_${rec.date}_${normalizeShiftId(rec.shift_id) || 'shift1'}`;
        mergedByKey.set(key, rec);
      }
      ctx.state.attendance = Array.from(mergedByKey.values()).sort((a, b) =>
        (b.date || '').localeCompare(a.date || '')
      );
      saveToStorage('attendance', ctx.state.attendance);
      ctx.notify();
    }
  } catch (err) {
    console.warn('Supabase attendance range fetch warning:', err);
  }
  return [...ctx.state.attendance];
}

export async function fetchAttendancePhotos(
  ctx: StoreContext,
  logId: string
): Promise<{ check_in_photo: string | null; check_out_photo: string | null }> {
  const cached = ctx.state.attendance.find((r) => r.log_id === logId);
  if (cached && (cached.check_in_photo || cached.check_out_photo)) {
    return {
      check_in_photo: cached.check_in_photo ?? null,
      check_out_photo: cached.check_out_photo ?? null,
    };
  }
  try {
    let row: SupabaseRow | null = null;
    const rpcRes = await ctx.fetchScopedTableViaRpc({
      table: 'attendance_photos',
      limit: 1,
      filterId: logId,
    });
    if (rpcRes.usedRpc) {
      row = rpcRes.rows?.[0] || null;
    } else {
      const { data, error } = await supabase
        .from('attendance')
        .select('check_in_photo, check_out_photo')
        .eq('log_id', logId)
        .maybeSingle();
      if (!error) row = (data as SupabaseRow | null) ?? null;
    }
    if (row) {
      const photos = {
        check_in_photo: asNullableStr(row.check_in_photo),
        check_out_photo: asNullableStr(row.check_out_photo),
      };
      const idx = ctx.state.attendance.findIndex((r) => r.log_id === logId);
      if (idx !== -1) {
        ctx.state.attendance[idx] = {
          ...ctx.state.attendance[idx],
          ...photos,
        };
        saveToStorage('attendance', ctx.state.attendance);
        ctx.notify();
      }
      return photos;
    }
  } catch (err) {
    console.warn('Supabase attendance photo fetch warning:', err);
  }
  return {
    check_in_photo: cached?.check_in_photo ?? null,
    check_out_photo: cached?.check_out_photo ?? null,
  };
}

export async function syncFromSupabase(ctx: StoreContext): Promise<void> {
  if (!SUPABASE_ENV.isConfigured) {
    ctx.state.isSupabaseConnected = false;
    ctx.state.isSyncing = false;
    ctx.state.syncError = SUPABASE_ENV.errorMessage || MISSING_SUPABASE_ENV_MESSAGE;
    ctx.notify();
    return;
  }

  const currentActorId = ctx.state.currentUser?.employee?.emp_id ?? null;
  if (ctx.state.activeSyncPromise && ctx.state.activeSyncActorId === currentActorId) {
    return ctx.state.activeSyncPromise;
  }

  const gen = ++ctx.state.syncGeneration;
  ctx.state.activeSyncActorId = currentActorId;
  ctx.state.isSyncing = true;
  ctx.state.syncError = null;
  ctx.notify();

  const runSync = async () => {
    const syncErrors: string[] = [];
    try {
      await ctx.refreshSettingsFromSupabase(true);

      if (ctx.state.syncGeneration !== gen) return;

      const actor = ctx.state.currentUser?.employee;
      if (!actor) {
        return;
      }

      const empRefresh = await refreshEmployeesInternal(ctx, false);
      if (isUnauthorizedSyncError(empRefresh.error)) {
        ctx.state.isSupabaseConnected = false;
        ctx.state.syncError = buildSessionExpiredMessage(Boolean(ctx.state.sessionToken));
        return;
      }
      if (!ctx.state.isSupabaseConnected) {
        syncErrors.push(
          empRefresh.error?.message ? `employees (${empRefresh.error.message})` : 'employees'
        );
      }

      if (ctx.state.syncGeneration !== gen) return;

      const canViewAllAttendance =
        canUserView(actor, 'dashboard') ||
        canUserView(actor, 'reports') ||
        canUserDo(actor, 'payroll_generate') ||
        canUserDo(actor, 'dayoff_manage') ||
        canUserView(actor, 'settings');
      const canViewAllLeaves =
        canUserDo(actor, 'leave_approve') ||
        canUserView(actor, 'dashboard') ||
        canUserView(actor, 'reports') ||
        canUserView(actor, 'settings');
      const canViewAllPayroll = canUserView(actor, 'payroll');
      const canViewModHistory = canUserDo(actor, 'payroll_mod_history');
      const canViewAccounting = canUserView(actor, 'accounting') || canUserView(actor, 'settings');
      const canViewAudit = canUserView(actor, 'auditlog');

      // 3. Sync Departments
      const deptRpc = await ctx.fetchScopedTableViaRpc({ table: 'departments', limit: 200 });
      const { data: deptRows, error: deptErr } = deptRpc.usedRpc
        ? { data: deptRpc.rows, error: deptRpc.error }
        : await supabase.from('departments').select('*');
      if (isUnauthorizedSyncError(deptErr)) {
        ctx.state.isSupabaseConnected = false;
        ctx.state.syncError = buildSessionExpiredMessage(Boolean(ctx.state.sessionToken));
        return;
      }
      if (deptErr) {
        syncErrors.push(`departments (${deptErr.message})`);
      } else if (Array.isArray(deptRows)) {
        ctx.state.departments = (deptRows as SupabaseRow[]).map((d: SupabaseRow) => ({
          id: asStr(d.id) || asStr(d.dept_id),
          dept_id: asStr(d.dept_id),
          dept_name: asStr(d.dept_name),
          description: asStr(d.description),
          manager_name: asOptStr(d.manager_name),
          created_at: asOptStr(d.created_at),
        }));
        saveToStorage('departments', ctx.state.departments);
      }

      // 4. Sync Attendance
      let attRows: SupabaseRow[] | null = null;
      let attErr: SupabaseErrorLike = null;
      const attRpc = await ctx.fetchScopedTableViaRpc({
        table: 'attendance',
        limit: canViewAllAttendance ? 500 : 180,
      });
      if (attRpc.usedRpc) {
        attRows = attRpc.rows;
        attErr = attRpc.error;
      } else {
        const buildAttQuery = (columns: string) => {
          let q = supabase
            .from('attendance')
            .select(columns)
            .order('date', { ascending: false })
            .limit(canViewAllAttendance ? 500 : 180);
          if (!canViewAllAttendance) {
            q = q.eq('emp_id', actor.emp_id);
          }
          return q;
        };
        const firstAtt = await buildAttQuery(ATTENDANCE_SYNC_COLUMNS);
        attRows = (firstAtt.data as SupabaseRow[] | null) ?? null;
        attErr = firstAtt.error;
        if (attErr && isMissingColumnError(attErr)) {
          const fallback = await buildAttQuery('*');
          attRows = (fallback.data as SupabaseRow[] | null) ?? null;
          attErr = fallback.error;
        }
      }
      if (attErr) {
        syncErrors.push(`attendance (${attErr.message})`);
      } else if (Array.isArray(attRows)) {
        const localByLogId = new Map(ctx.state.attendance.map((rec) => [rec.log_id, rec]));
        const localByComposite = new Map(
          ctx.state.attendance.map((rec) => [
            `${rec.emp_id}_${rec.date}_${normalizeShiftId(rec.shift_id) || 'shift1'}`,
            rec,
          ])
        );
        const shiftTagsMap = parseAttendanceShiftTagsMap(ctx.state.settings);
        const shiftConfig = ctx.getShiftConfig();
        const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));
        ctx.state.attendance = attRows.map((a: SupabaseRow) =>
          mapSupabaseAttendanceRow(
            a,
            localByLogId,
            localByComposite,
            shiftTagsMap,
            shiftConfig,
            empMap
          )
        );
        saveToStorage('attendance', ctx.state.attendance);
      }

      // 5. Sync Leave Requests
      const leaveRpc = await ctx.fetchScopedTableViaRpc({
        table: 'leave_requests',
        limit: canViewAllLeaves ? 300 : 120,
      });
      let leaveRows: SupabaseRow[] | null = null;
      let leaveErr: SupabaseErrorLike = null;
      if (leaveRpc.usedRpc) {
        leaveRows = leaveRpc.rows;
        leaveErr = leaveRpc.error;
      } else {
        let leaveQuery = supabase
          .from('leave_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(canViewAllLeaves ? 300 : 120);
        if (!canViewAllLeaves) {
          leaveQuery = leaveQuery.eq('emp_id', actor.emp_id);
        }
        const res = await leaveQuery;
        leaveRows = (res.data as SupabaseRow[] | null) ?? null;
        leaveErr = res.error;
      }
      if (leaveErr) {
        syncErrors.push(`leave_requests (${leaveErr.message})`);
      } else if (Array.isArray(leaveRows)) {
        const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));
        ctx.state.leaves = leaveRows.map((l: SupabaseRow) => {
          const empCode = asStr(l.emp_id) || asStr(l.employee_id);
          const empRef = empMap.get(empCode);
          return {
            id: asStr(l.id) || asStr(l.leave_id),
            leave_id: asStr(l.leave_id) || asStr(l.id),
            emp_id: empCode,
            emp_name: asStr(l.emp_name) || asStr(l.employee_name) || empRef?.name || empCode,
            department: asStr(l.department) || empRef?.department || 'ទូទៅ',
            leave_type: asLeaveType(l.leave_type ?? l.type),
            start_date: asStr(l.start_date),
            end_date: asStr(l.end_date),
            total_days: Number(l.total_days ?? l.days ?? 1),
            reason: asStr(l.reason),
            status:
              l.status === 'approved' || l.status === 'Approved'
                ? 'Approved'
                : l.status === 'rejected' || l.status === 'Rejected'
                  ? 'Rejected'
                  : 'Pending',
            request_date: l.created_at ? String(l.created_at).slice(0, 10) : getTodayDateString(),
            approved_by: asNullableStr(l.approved_by),
          };
        });
        saveToStorage('leaves', ctx.state.leaves);
      }

      // 6. Sync Payroll
      const payRpc = await ctx.fetchScopedTableViaRpc({
        table: 'payroll',
        limit: canViewAllPayroll ? 400 : 60,
      });
      let payRows: SupabaseRow[] | null = null;
      let payErr: SupabaseErrorLike = null;
      if (payRpc.usedRpc) {
        payRows = payRpc.rows;
        payErr = payRpc.error;
      } else {
        let payQuery = supabase
          .from('payroll')
          .select('*')
          .order('month_year', { ascending: false })
          .limit(canViewAllPayroll ? 400 : 60);
        if (!canViewAllPayroll) {
          payQuery = payQuery.eq('emp_id', actor.emp_id);
        }
        const res = await payQuery;
        payRows = (res.data as SupabaseRow[] | null) ?? null;
        payErr = res.error;
      }
      if (!payErr && Array.isArray(payRows)) {
        const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));
        const localPayMap = new Map(ctx.state.payroll.map((p) => [p.payroll_id, p]));
        ctx.state.payroll = payRows.map((p: SupabaseRow) => {
          const empId = asStr(p.emp_id);
          const payrollId = asStr(p.payroll_id) || asStr(p.id);
          const emp = empMap.get(empId);
          const localPrev = localPayMap.get(payrollId);
          const monthYear = asStr(p.month_year);
          return {
            id: asStr(p.id) || asStr(p.payroll_id),
            payroll_id: payrollId,
            emp_id: empId,
            emp_name: asStr(p.emp_name) || emp?.name || localPrev?.emp_name || empId,
            department: asStr(p.department) || emp?.department || localPrev?.department || 'ទូទៅ',
            month_year: monthYear,
            from_date: asStr(p.from_date) || `${monthYear}-01`,
            to_date: asStr(p.to_date) || `${monthYear}-28`,
            days_worked: Number(p.days_worked) || 0,
            scan_days:
              p.scan_days != null ? Number(p.scan_days) : localPrev?.scan_days,
            paid_leave_days:
              p.paid_leave_days != null
                ? Number(p.paid_leave_days)
                : localPrev?.paid_leave_days,
            paid_day_off_days:
              p.paid_day_off_days != null
                ? Number(p.paid_day_off_days)
                : localPrev?.paid_day_off_days,
            unpaid_day_off_days:
              p.unpaid_day_off_days != null
                ? Number(p.unpaid_day_off_days)
                : localPrev?.unpaid_day_off_days,
            total_hours: Number(p.total_hours) || (Number(p.days_worked) || 0) * 8,
            base_salary: Number(p.base_salary) || 0,
            calculated_salary:
              p.calculated_salary != null ? Number(p.calculated_salary) : Number(p.base_salary) || 0,
            allowances: Number(p.allowances) || 0,
            ot_pay: Number(p.ot_pay) || 0,
            late_minutes_total:
              p.late_minutes_total != null
                ? Number(p.late_minutes_total)
                : (localPrev?.late_minutes_total ?? 0),
            late_deduction:
              p.late_deduction != null
                ? Number(p.late_deduction)
                : (localPrev?.late_deduction ?? 0),
            nssf_deduction: Number(p.nssf_deduction) || 0,
            tax_deduction: Number(p.tax_deduction) || 0,
            loan_deduction: Number(p.loan_deduction) || 0,
            other_deductions: Number(p.other_deductions) || 0,
            net_salary: Number(p.net_salary) || 0,
            status: p.status === 'Finalized' ? 'Finalized' : 'Draft',
            payment_status: p.payment_status === 'Paid' ? 'Paid' : 'Pending',
            review_status:
              p.review_status === 'Approved'
                ? 'Approved'
                : p.review_status === 'Rejected'
                  ? 'Rejected'
                  : 'Pending',
            sent_to_employee:
              p.sent_to_employee !== undefined
                ? Boolean(p.sent_to_employee)
                : (localPrev?.sent_to_employee ?? false),
            sent_at: p.sent_at !== undefined ? asNullableStr(p.sent_at) : (localPrev?.sent_at ?? null),
            sent_by: p.sent_by !== undefined ? asNullableStr(p.sent_by) : (localPrev?.sent_by ?? null),
            reviewed_at:
              p.reviewed_at !== undefined
                ? asNullableStr(p.reviewed_at)
                : (localPrev?.reviewed_at ?? null),
            employee_comment:
              p.employee_comment !== undefined
                ? asNullableStr(p.employee_comment)
                : (localPrev?.employee_comment ?? null),
          };
        });
        saveToStorage('payroll', ctx.state.payroll);
      }

      // 7. Sync Payroll History
      const histRpc = await ctx.fetchScopedTableViaRpc({
        table: 'payroll_history',
        limit: canViewAllPayroll ? 400 : 60,
      });
      let histRows: SupabaseRow[] | null = null;
      let histErr: SupabaseErrorLike = null;
      if (histRpc.usedRpc) {
        histRows = histRpc.rows;
        histErr = histRpc.error;
      } else {
        let histQuery = supabase
          .from('payroll_history')
          .select('*')
          .order('finalized_date', { ascending: false })
          .limit(canViewAllPayroll ? 400 : 60);
        if (!canViewAllPayroll) {
          histQuery = histQuery.eq('emp_id', actor.emp_id);
        }
        const res = await histQuery;
        histRows = (res.data as SupabaseRow[] | null) ?? null;
        histErr = res.error;
      }
      if (!histErr && Array.isArray(histRows)) {
        const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));
        ctx.state.payrollHistory = histRows.map((h: SupabaseRow) => {
          const empId = asStr(h.emp_id);
          const monthYear = asStr(h.month_year);
          return {
            id: asStr(h.id) || asStr(h.archive_id),
            archive_id: asStr(h.archive_id) || asStr(h.id),
            emp_id: empId,
            name: asStr(h.name) || asStr(h.emp_name) || empMap.get(empId)?.name || empId,
            department: asStr(h.department) || empMap.get(empId)?.department || 'ទូទៅ',
            month_year: monthYear,
            from_date: asStr(h.from_date) || `${monthYear}-01`,
            to_date: asStr(h.to_date) || `${monthYear}-28`,
            days_worked: Number(h.days_worked) || 0,
            scan_days: h.scan_days != null ? Number(h.scan_days) : undefined,
            paid_leave_days: h.paid_leave_days != null ? Number(h.paid_leave_days) : undefined,
            paid_day_off_days:
              h.paid_day_off_days != null ? Number(h.paid_day_off_days) : undefined,
            unpaid_day_off_days:
              h.unpaid_day_off_days != null ? Number(h.unpaid_day_off_days) : undefined,
            total_hours: Number(h.total_hours) || 0,
            base_salary: Number(h.base_salary) || 0,
            calculated_salary: Number(h.calculated_salary) || 0,
            allowances: Number(h.allowances) || 0,
            ot_pay: Number(h.ot_pay) || 0,
            late_minutes_total: Number(h.late_minutes_total) || 0,
            late_deduction: Number(h.late_deduction) || 0,
            nssf_deduction: Number(h.nssf_deduction) || 0,
            tax_deduction: Number(h.tax_deduction) || 0,
            loan_deduction: Number(h.loan_deduction) || 0,
            other_deductions: Number(h.other_deductions) || 0,
            net_salary: Number(h.net_salary) || 0,
            review_status: asStr(h.review_status) || 'Approved',
            finalized_date: asStr(h.finalized_date) || new Date().toISOString(),
            status: asStr(h.status) || 'Finalized & Locked',
          };
        });
        saveToStorage('payroll_history', ctx.state.payrollHistory);
      }

      // 8. Sync Payroll Modifications
      if (canViewModHistory) {
        const modRpc = await ctx.fetchScopedTableViaRpc({
          table: 'payroll_modifications',
          limit: 300,
        });
        const { data: modRows, error: modErr } = modRpc.usedRpc
          ? { data: modRpc.rows, error: modRpc.error }
          : await supabase
              .from('payroll_modifications')
              .select('*')
              .order('modified_at', { ascending: false })
              .limit(300);
        if (!modErr && Array.isArray(modRows)) {
          ctx.state.payrollModifications = (modRows as SupabaseRow[]).map((m: SupabaseRow) => {
            const empId = asStr(m.emp_id);
            return {
              id: asStr(m.id),
              payroll_id: asStr(m.payroll_id),
              emp_id: empId,
              emp_name: asStr(m.emp_name) || empId,
              department: asStr(m.department) || 'ទូទៅ',
              month_year: asStr(m.month_year),
              modified_at: asStr(m.modified_at),
              modified_by_id: asStr(m.modified_by_id) || 'ADMIN',
              modified_by_name: asStr(m.modified_by_name) || 'Admin',
              modified_by_role: asStr(m.modified_by_role) || 'Admin',
              reason: asNullableStr(m.reason),
              resent_to_employee: Boolean(m.resent_to_employee),
              net_before: Number(m.net_before) || 0,
              net_after: Number(m.net_after) || 0,
              changes: Array.isArray(m.changes) ? (m.changes as PayrollFieldChange[]) : [],
            };
          });
          saveToStorage('payroll_modifications', ctx.state.payrollModifications);
        }
      }

      // 8b. Sync Employee Loans & Repayments
      const canViewAllLoans =
        canUserDo(actor, 'loans_manage') || canUserView(actor, 'payroll');

      const [loanRpc, repRpc] = await Promise.all([
        ctx.fetchScopedTableViaRpc({ table: 'employee_loans', limit: canViewAllLoans ? 400 : 100 }),
        ctx.fetchScopedTableViaRpc({ table: 'loan_repayments', limit: canViewAllLoans ? 600 : 200 }),
      ]);

      let loanRes: { data: SupabaseRow[] | null; error: SupabaseErrorLike; missingTable?: boolean };
      let repRes: { data: SupabaseRow[] | null; error: SupabaseErrorLike; missingTable?: boolean };

      if (loanRpc.usedRpc) {
        loanRes = { data: loanRpc.rows, error: loanRpc.error, missingTable: loanRpc.missingTable };
      } else {
        let loanQuery = supabase
          .from('employee_loans')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(canViewAllLoans ? 400 : 100);
        if (!canViewAllLoans) loanQuery = loanQuery.eq('emp_id', actor.emp_id);
        const rawLoan = await loanQuery;
        loanRes = {
          data: (rawLoan.data as SupabaseRow[] | null) ?? null,
          error: rawLoan.error,
        };
      }

      if (repRpc.usedRpc) {
        repRes = { data: repRpc.rows, error: repRpc.error, missingTable: repRpc.missingTable };
      } else {
        let repQuery = supabase
          .from('loan_repayments')
          .select('*')
          .order('recorded_at', { ascending: false })
          .limit(canViewAllLoans ? 600 : 200);
        if (!canViewAllLoans) repQuery = repQuery.eq('emp_id', actor.emp_id);
        const rawRep = await repQuery;
        repRes = {
          data: (rawRep.data as SupabaseRow[] | null) ?? null,
          error: rawRep.error,
        };
      }

      if (
        loanRes.missingTable ||
        repRes.missingTable ||
        isMissingTableError(loanRes.error) ||
        isMissingTableError(repRes.error)
      ) {
        ctx.state.loansSchemaMissing = true;
      } else {
        ctx.state.loansSchemaMissing = false;
      }

      if (!loanRes.error && Array.isArray(loanRes.data)) {
        const empMap = new Map(ctx.state.employees.map((e) => [e.emp_id, e]));
        ctx.state.employeeLoans = loanRes.data.map((l: SupabaseRow) => {
          const empId = asStr(l.emp_id);
          const emp = empMap.get(empId);
          const principal = Math.max(0, Number(l.principal_amount) || 0);
          const paid = Math.max(0, Number(l.paid_amount) || 0);
          const rem =
            l.remaining_balance != null
              ? Math.max(0, Number(l.remaining_balance) || 0)
              : Math.max(0, principal - paid);
          const status: EmployeeLoanStatus =
            l.status === 'Paid' || rem <= 0
              ? 'Paid'
              : l.status === 'Paused'
                ? 'Paused'
                : 'Active';
          const loanDate = asStr(l.loan_date) || getTodayDateString();
          return {
            id: asStr(l.id) || asStr(l.loan_id),
            loan_id: asStr(l.loan_id) || asStr(l.id),
            emp_id: empId,
            emp_name: asStr(l.emp_name) || emp?.name || empId,
            department: asStr(l.department) || emp?.department || 'ទូទៅ',
            principal_amount: principal,
            loan_date: loanDate,
            start_month: asStr(l.start_month) || loanDate.slice(0, 7),
            monthly_deduction: Math.max(0, Number(l.monthly_deduction) || 0),
            repayment_months: Math.max(1, Number(l.repayment_months) || 1),
            paid_amount: paid,
            remaining_balance: rem,
            status,
            note: asNullableStr(l.note),
            created_by: asNullableStr(l.created_by),
            created_at: asStr(l.created_at) || new Date().toISOString(),
            updated_at: asOptStr(l.updated_at) || asOptStr(l.created_at),
          };
        });
        saveToStorage('employee_loans', ctx.state.employeeLoans);
      }

      if (!repRes.error && Array.isArray(repRes.data)) {
        ctx.state.loanRepayments = repRes.data.map((r: SupabaseRow) => ({
          id: asStr(r.id) || asStr(r.repayment_id),
          repayment_id: asStr(r.repayment_id) || asStr(r.id),
          loan_id: asStr(r.loan_id),
          emp_id: asStr(r.emp_id),
          payroll_id: asNullableStr(r.payroll_id),
          month_year: asNullableStr(r.month_year),
          amount: Math.max(0, Number(r.amount) || 0),
          balance_before: Math.max(0, Number(r.balance_before) || 0),
          balance_after: Math.max(0, Number(r.balance_after) || 0),
          payment_type:
            r.payment_type === 'manual_payment' ? 'manual_payment' : 'payroll_deduction',
          note: asNullableStr(r.note),
          recorded_by: asNullableStr(r.recorded_by),
          recorded_at: asStr(r.recorded_at) || new Date().toISOString(),
        }));
        saveToStorage('loan_repayments', ctx.state.loanRepayments);
      }

      // 9. Sync Accounting
      if (canViewAccounting) {
        const [incRpc, expRpc] = await Promise.all([
          ctx.fetchScopedTableViaRpc({ table: 'income', limit: 1000 }),
          ctx.fetchScopedTableViaRpc({ table: 'expense', limit: 1000 }),
        ]);
        const [incRes, expRes] = await Promise.all([
          incRpc.usedRpc
            ? Promise.resolve({ data: incRpc.rows, error: incRpc.error })
            : supabase.from('income').select('*').order('date', { ascending: false }).limit(1000),
          expRpc.usedRpc
            ? Promise.resolve({ data: expRpc.rows, error: expRpc.error })
            : supabase.from('expense').select('*').order('date', { ascending: false }).limit(1000),
        ]);
        if (incRes.error) {
          syncErrors.push(`income (${incRes.error.message})`);
        }
        if (expRes.error) {
          syncErrors.push(`expense (${expRes.error.message})`);
        }
        if (!incRes.error && !expRes.error && Array.isArray(incRes.data) && Array.isArray(expRes.data)) {
          const cachedDivs = loadFromStorage<Record<string, AccountingDivisionId>>(
            'accounting_divisions',
            {}
          );
          const cachedQrAmounts = loadFromStorage<Record<string, number>>(
            'accounting_qr_amounts',
            {}
          );
          const cachedActualCash = loadFromStorage<Record<string, number>>(
            'accounting_actual_cash',
            {}
          );
          const mappedIncome: AccountingEntry[] = (incRes.data as SupabaseRow[]).map((r: SupabaseRow) => {
            const idStr = asStr(r.id);
            const entryCode = asStr(r.income_id) || idStr;
            const division = r.division
              ? normalizeDivision(r.division)
              : normalizeDivision(cachedDivs[entryCode] || cachedDivs[idStr]);
            const resolvedQrAmount =
              r.qr_amount != null
                ? Math.max(0, Number(r.qr_amount) || 0)
                : Math.max(
                    0,
                    Number(cachedQrAmounts[entryCode] ?? cachedQrAmounts[idStr] ?? 0) || 0
                  );
            const cachedCash = cachedActualCash[entryCode] ?? cachedActualCash[idStr];
            const resolvedActualCash =
              r.actual_cash_amount != null
                ? Math.max(0, Number(r.actual_cash_amount) || 0)
                : cachedCash != null
                  ? Math.max(0, Number(cachedCash) || 0)
                  : undefined;
            return {
              id: idStr || asStr(r.income_id),
              entry_id: entryCode,
              type: 'income',
              division,
              date: asStr(r.date),
              category: asStr(r.category),
              amount: Number(r.amount) || 0,
              actual_cash_amount: resolvedActualCash,
              qr_amount: resolvedQrAmount,
              currency: r.currency === 'USD' ? 'USD' : 'KHR',
              description: asStr(r.description),
              created_by: asStr(r.created_by) || 'SYSTEM',
              status: r.status === 'Void' ? 'Void' : 'Active',
            };
          });
          const mappedExpense: AccountingEntry[] = (expRes.data as SupabaseRow[]).map((r: SupabaseRow) => {
            const idStr = asStr(r.id);
            const entryCode = asStr(r.expense_id) || idStr;
            const division = r.division
              ? normalizeDivision(r.division)
              : normalizeDivision(cachedDivs[entryCode] || cachedDivs[idStr]);
            return {
              id: idStr || asStr(r.expense_id),
              entry_id: entryCode,
              type: 'expense',
              division,
              date: asStr(r.date),
              category: asStr(r.category),
              amount: Number(r.amount) || 0,
              currency: r.currency === 'USD' ? 'USD' : 'KHR',
              description: asStr(r.description),
              created_by: asStr(r.created_by) || 'SYSTEM',
              status: r.status === 'Void' ? 'Void' : 'Active',
            };
          });
          ctx.state.accounting = [...mappedIncome, ...mappedExpense].sort((a, b) =>
            (b.date || '').localeCompare(a.date || '')
          );
          saveToStorage('accounting', ctx.state.accounting);
        }
      }

      // 10. Sync Audit Log
      if (canViewAudit) {
        const audRpc = await ctx.fetchScopedTableViaRpc({ table: 'audit_log', limit: 250 });
        const { data: audRows, error: audErr } = audRpc.usedRpc
          ? { data: audRpc.rows, error: audRpc.error }
          : await supabase
              .from('audit_log')
              .select('*')
              .order('timestamp', { ascending: false })
              .limit(250);
        if (audErr) {
          syncErrors.push(`audit_log (${audErr.message})`);
        } else if (Array.isArray(audRows)) {
          ctx.state.auditLog = (audRows as SupabaseRow[]).map((a: SupabaseRow) => ({
            id: asStr(a.id),
            timestamp: asStr(a.timestamp) || new Date().toISOString(),
            actor_name: asStr(a.actor_name) || 'System',
            actor_role: asStr(a.actor_role) || 'Admin',
            action: asStr(a.action),
            target: asStr(a.target),
            result: asStr(a.result) || 'OK',
            details: asOptStr(a.details),
          }));
          saveToStorage('audit_log', ctx.state.auditLog);
        }
      } else {
        ctx.state.auditLog = [];
        saveToStorage('audit_log', []);
      }

      if (ctx.state.syncGeneration !== gen) return;

      if (!canViewModHistory) {
        ctx.state.payrollModifications = [];
        saveToStorage('payroll_modifications', []);
      }
      if (!canViewAccounting) {
        ctx.state.accounting = [];
        saveToStorage('accounting', []);
      }

      if (syncErrors.length > 0) {
        ctx.state.syncError = `មិនអាចទាញទិន្នន័យខ្លះពី Supabase បានទេ (${syncErrors.slice(0, 2).join(', ')})។`;
      } else {
        ctx.state.isSupabaseConnected = true;
        ctx.state.syncError = null;
      }
    } catch (e) {
      console.warn('Supabase initial fetch sync:', e);
      if (ctx.state.syncGeneration === gen) {
        ctx.state.syncError =
          e instanceof Error
            ? `មិនអាចទាញទិន្នន័យពី Supabase បានទេ (${e.message})។`
            : 'មិនអាចទាញទិន្នន័យពី Supabase Database បានទេ។';
      }
    } finally {
      if (ctx.state.syncGeneration === gen) {
        ctx.state.isSyncing = false;
        ctx.state.activeSyncPromise = null;
        ctx.state.activeSyncActorId = null;
        ctx.notify();
      }
    }
  };

  const promise = runSync();
  ctx.state.activeSyncPromise = promise;
  return promise;
}
