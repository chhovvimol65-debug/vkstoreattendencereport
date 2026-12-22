import type { Department, Employee, EmployeeShiftMode } from '../../../types';
import {
  canUserDo,
  generateUid,
  isValidPhoneE164,
  normalizeCambodiaPhone,
  summarizePermissionDelta,
} from '../../../utils/helpers';
import { normalizeEmployeeShiftMode } from '../../shifts';
import { supabase } from '../client';
import { isMissingFunctionError, parseRpcActionResponse } from '../helpers';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getEmployees(ctx: StoreContext): Employee[] {
  return [...ctx.state.employees];
}

export function addEmployee(
  ctx: StoreContext,
  employee: Omit<Employee, 'id'>
): Employee {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  const actorRole = ctx.state.currentUser?.employee?.role || 'Staff';
  if (!canUserDo(actor, 'emp_add')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបន្ថែមបុគ្គលិកថ្មីទេ។');
  }
  if (actorRole !== 'Admin' && (employee.role === 'Admin' || employee.role === 'Manager')) {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិបង្កើតគណនី Admin ឬ Manager។');
  }
  if (
    employee.custom_permissions !== undefined &&
    employee.custom_permissions !== null &&
    actorRole !== 'Admin'
  ) {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកំណត់ Access Permissions ផ្ទាល់សម្រាប់បុគ្គលិក។');
  }

  const normalizedPhone = normalizeCambodiaPhone(employee.phone);
  if (!isValidPhoneE164(normalizedPhone)) {
    throw new Error('សូមបញ្ចូលលេខទូរស័ព្ទបុគ្គលិកឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678)។');
  }
  const cleanPin = String(employee.login_pin || '').replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanPin)) {
    throw new Error('សូមបញ្ចូលលេខកូដ PIN ៦ ខ្ទង់ (លេខ 0-9) សម្រាប់បុគ្គលិកប្រើ Log in។');
  }
  const duplicate = ctx.state.employees.find(
    (e) => normalizeCambodiaPhone(e.phone || '') === normalizedPhone
  );
  if (duplicate) {
    throw new Error(
      `លេខទូរស័ព្ទ ${employee.phone} ត្រូវបានប្រើប្រាស់ដោយបុគ្គលិក ${duplicate.name} (${duplicate.emp_id}) រួចហើយ។`
    );
  }

  const normalizedCustom =
    actorRole === 'Admin'
      ? ctx.sanitizeEmployeeCustomPermissions(employee.role, employee.custom_permissions)
      : null;

  const normalizedShift: EmployeeShiftMode =
    normalizeEmployeeShiftMode(employee.shift_assignment) || 'shift1';

  const newEmp: Employee = {
    ...employee,
    has_pin: true,
    custom_permissions: normalizedCustom,
    shift_assignment: normalizedShift,
    id: generateUid('EMP_REC'),
    created_at: new Date().toISOString(),
  };
  delete newEmp.login_pin;
  const prevEmployees = [...ctx.state.employees];
  ctx.state.employees = [...ctx.state.employees, newEmp];
  saveToStorage('employees', ctx.state.employees);

  const permDelta = summarizePermissionDelta(newEmp);
  const permAuditNote =
    permDelta.totalCustom > 0 ? ` · កំណត់សិទ្ធិផ្ទាល់ (+${permDelta.added} / -${permDelta.removed})` : '';
  const shiftAuditNote =
    normalizedShift === 'both'
      ? ' · ២ វេន'
      : normalizedShift === 'shift2'
        ? ' · វេនទី ២'
        : ' · វេនទី ១';
  ctx.addAudit(
    'ADD_EMPLOYEE',
    newEmp.emp_id,
    `បានបន្ថែមបុគ្គលិកឈ្មោះ ${newEmp.name}${shiftAuditNote}${permAuditNote}`
  );
  ctx.notify();

  const persistPostCreateSettings = () => {
    if (normalizedCustom) {
      ctx.persistEmployeeCustomPermissions(newEmp.emp_id, normalizedCustom);
    }
    ctx.persistEmployeeShiftAssignment(newEmp.emp_id, normalizedShift);
  };

  // Persist via Phase 2B-1 admin_upsert_employee RPC (fallback to direct insert if RPC not deployed yet)
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const { data, error } = await supabase.rpc('admin_upsert_employee', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_is_create: true,
        p_emp_id: newEmp.emp_id,
        p_name: newEmp.name,
        p_gender: newEmp.gender || 'Male',
        p_department: newEmp.department,
        p_position: newEmp.position,
        p_role: newEmp.role,
        p_base_salary: newEmp.base_salary,
        p_salary_type: newEmp.salary_type,
        p_status: newEmp.status.toLowerCase(),
        p_phone: newEmp.phone,
        p_email: newEmp.email || '',
        p_username: newEmp.username || '',
        p_shift_assignment: normalizedShift,
        p_login_pin: cleanPin,
      });
      const rpcData = parseRpcActionResponse(data);
      if (!error && rpcData?.ok) {
        persistPostCreateSettings();
        return;
      }
      if (error && !isMissingFunctionError(error)) {
        console.warn('Supabase addEmployee RPC warning:', error.message);
        ctx.state.employees = prevEmployees;
        saveToStorage('employees', prevEmployees);
        ctx.reportSupabaseWriteError('បន្ថែមបុគ្គលិក', error.message);
        ctx.notify();
        void ctx.refreshEmployeesFromSupabase(false);
        return;
      }
      if (rpcData && !rpcData.ok) {
        console.warn('Supabase addEmployee rejected:', rpcData.message);
        ctx.state.employees = prevEmployees;
        saveToStorage('employees', prevEmployees);
        ctx.reportSupabaseWriteError('បន្ថែមបុគ្គលិក', rpcData.message);
        ctx.notify();
        void ctx.refreshEmployeesFromSupabase(false);
        return;
      }
    }

    const coreInsert = {
      emp_id: newEmp.emp_id,
      name: newEmp.name,
      position: newEmp.position,
      department: newEmp.department,
      base_salary: newEmp.base_salary,
      salary_type: newEmp.salary_type,
      phone: newEmp.phone,
      email: newEmp.email || null,
      role: newEmp.role,
      status: newEmp.status.toLowerCase(),
    };
    const insertRes = await ctx.insertRowResilient(
      'employees',
      {
        ...coreInsert,
        login_pin: cleanPin,
        username: newEmp.username || null,
        gender: newEmp.gender || 'Male',
        shift_assignment: normalizedShift,
      },
      coreInsert
    );
    if (!insertRes.error) {
      persistPostCreateSettings();
    } else {
      ctx.state.employees = prevEmployees;
      saveToStorage('employees', prevEmployees);
      ctx.notify();
    }
  })();

  return newEmp;
}

export function updateEmployee(
  ctx: StoreContext,
  id: string,
  updates: Partial<Employee>
): Employee {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  const actorRole = ctx.state.currentUser?.employee?.role || 'Staff';
  if (!canUserDo(actor, 'emp_edit')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែព័ត៌មានបុគ្គលិកទេ។');
  }

  const index = ctx.state.employees.findIndex((e) => e.id === id);
  if (index === -1) throw new Error('រកមិនឃើញបុគ្គលិកនេះទេ');

  const prev = ctx.state.employees[index];
  if (actorRole !== 'Admin') {
    if (prev.role === 'Admin' || prev.role === 'Manager') {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកែប្រែគណនី Admin ឬ Manager។');
    }
    if (updates.role !== undefined && (updates.role === 'Admin' || updates.role === 'Manager')) {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកំណត់តួនាទី Admin ឬ Manager។');
    }
    if (updates.custom_permissions !== undefined) {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិកែប្រែ Access Permissions ផ្ទាល់សម្រាប់បុគ្គលិក។');
    }
  }

  if (updates.phone !== undefined) {
    const normalizedPhone = normalizeCambodiaPhone(updates.phone);
    if (!isValidPhoneE164(normalizedPhone)) {
      throw new Error('សូមបញ្ចូលលេខទូរស័ព្ទបុគ្គលិកឱ្យបានត្រឹមត្រូវ (ឧ. 012 345 678)។');
    }
    const duplicate = ctx.state.employees.find(
      (e) => e.id !== id && normalizeCambodiaPhone(e.phone || '') === normalizedPhone
    );
    if (duplicate) {
      throw new Error(
        `លេខទូរស័ព្ទ ${updates.phone} ត្រូវបានប្រើប្រាស់ដោយបុគ្គលិក ${duplicate.name} (${duplicate.emp_id}) រួចហើយ។`
      );
    }
  }

  let normalizedPinUpdate: string | undefined;
  if (updates.login_pin !== undefined && updates.login_pin !== null) {
    const cleanPin = String(updates.login_pin).replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleanPin)) {
      throw new Error('លេខកូដ PIN ត្រូវតែជាលេខ ៦ ខ្ទង់ (0-9)។');
    }
    if (prev.role === 'Admin' && actorRole !== 'Admin' && cleanPin !== (prev.login_pin || '')) {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិផ្លាស់ប្តូរលេខកូដ PIN របស់ Admin។');
    }
    normalizedPinUpdate = cleanPin;
  }

  const nextRole = updates.role ?? prev.role;
  const shouldUpdatePermissions =
    actorRole === 'Admin' && updates.custom_permissions !== undefined;
  const rawCustomPerm = shouldUpdatePermissions
    ? updates.custom_permissions
    : updates.role !== undefined && updates.role !== prev.role
      ? null
      : prev.custom_permissions;
  const normalizedCustom = ctx.sanitizeEmployeeCustomPermissions(nextRole, rawCustomPerm);

  const nextShiftAssignment: EmployeeShiftMode =
    updates.shift_assignment !== undefined
      ? normalizeEmployeeShiftMode(updates.shift_assignment) || 'shift1'
      : normalizeEmployeeShiftMode(prev.shift_assignment) || 'shift1';

  const updated: Employee = {
    ...prev,
    ...updates,
    has_pin: Boolean(normalizedPinUpdate || prev.has_pin || prev.login_pin),
    custom_permissions: normalizedCustom,
    shift_assignment: nextShiftAssignment,
  };
  delete updated.login_pin;
  const prevEmployees = [...ctx.state.employees];
  const prevSession = ctx.state.currentUser ? { ...ctx.state.currentUser } : null;
  ctx.state.employees[index] = updated;
  saveToStorage('employees', ctx.state.employees);

  if (ctx.state.currentUser?.employee?.id === updated.id) {
    ctx.persistSession({ ...ctx.state.currentUser, employee: updated });
  }

  const permDelta = summarizePermissionDelta(updated);
  const permAuditNote =
    permDelta.totalCustom > 0 ? ` · កំណត់សិទ្ធិផ្ទាល់ (+${permDelta.added} / -${permDelta.removed})` : '';
  const shiftAuditNote =
    updates.shift_assignment !== undefined && updates.shift_assignment !== prev.shift_assignment
      ? ` · ប្តូរវេន (${nextShiftAssignment === 'both' ? '២ វេន' : nextShiftAssignment === 'shift2' ? 'វេនទី ២' : 'វេនទី ១'})`
      : '';
  ctx.addAudit(
    'UPDATE_EMPLOYEE',
    updated.emp_id,
    `បានកែប្រែព័ត៌មានបុគ្គលិក ${updated.name}${shiftAuditNote}${permAuditNote}`
  );
  ctx.notify();

  const persistPostUpdateSettings = () => {
    if (shouldUpdatePermissions || (updates.role !== undefined && updates.role !== prev.role)) {
      ctx.persistEmployeeCustomPermissions(updated.emp_id, normalizedCustom);
    }
    if (updates.shift_assignment !== undefined) {
      ctx.persistEmployeeShiftAssignment(updated.emp_id, nextShiftAssignment);
    }
  };

  const rollbackUpdate = () => {
    ctx.state.employees = prevEmployees;
    saveToStorage('employees', prevEmployees);
    if (prevSession && ctx.state.currentUser?.employee?.id === updated.id) {
      ctx.persistSession(prevSession);
    }
    ctx.notify();
  };

  // Persist via Phase 2B-1 admin_upsert_employee RPC (never clears existing PIN when omitted)
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const { data, error } = await supabase.rpc('admin_upsert_employee', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_is_create: false,
        p_emp_id: updated.emp_id,
        p_name: updated.name,
        p_gender: updated.gender || 'Male',
        p_department: updated.department,
        p_position: updated.position,
        p_role: updated.role,
        p_base_salary: updated.base_salary,
        p_salary_type: updated.salary_type || 'KHR',
        p_status: updated.status.toLowerCase(),
        p_phone: updated.phone,
        p_email: updated.email || '',
        p_username: updated.username || '',
        p_shift_assignment: nextShiftAssignment,
        p_login_pin: normalizedPinUpdate ?? null,
      });
      const rpcData = parseRpcActionResponse(data);
      if (!error && rpcData?.ok) {
        persistPostUpdateSettings();
        return;
      }
      if (error && !isMissingFunctionError(error)) {
        console.warn('Supabase updateEmployee RPC warning:', error.message);
        rollbackUpdate();
        ctx.reportSupabaseWriteError('កែប្រែបុគ្គលិក', error.message);
        void ctx.refreshEmployeesFromSupabase(false);
        return;
      }
      if (rpcData && !rpcData.ok) {
        console.warn('Supabase updateEmployee rejected:', rpcData.message);
        rollbackUpdate();
        ctx.reportSupabaseWriteError('កែប្រែបុគ្គលិក', rpcData.message);
        void ctx.refreshEmployeesFromSupabase(false);
        return;
      }
    }

    const coreUpdate = {
      name: updated.name,
      position: updated.position,
      department: updated.department,
      base_salary: updated.base_salary,
      phone: updated.phone,
      email: updated.email || null,
      role: updated.role,
      status: updated.status.toLowerCase(),
    };
    const updateRes = await ctx.updateRowResilient(
      'employees',
      { emp_id: updated.emp_id },
      {
        ...coreUpdate,
        ...(normalizedPinUpdate !== undefined ? { login_pin: normalizedPinUpdate } : {}),
        username: updated.username || null,
        gender: updated.gender || 'Male',
        shift_assignment: nextShiftAssignment,
      },
      coreUpdate
    );
    if (!updateRes.error) {
      persistPostUpdateSettings();
    } else {
      rollbackUpdate();
    }
  })();

  return updated;
}

export function toggleEmployeeStatus(ctx: StoreContext, id: string): Employee {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  const actorRole = ctx.state.currentUser?.employee?.role || 'Staff';
  if (!canUserDo(actor, 'emp_toggle')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបិទ ឬបើកគណនីបុគ្គលិកទេ។');
  }
  const emp = ctx.state.employees.find((e) => e.id === id);
  if (!emp) throw new Error('រកមិនឃើញបុគ្គលិកនេះទេ');
  if (actorRole !== 'Admin' && (emp.role === 'Admin' || emp.role === 'Manager')) {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិបិទ ឬបើកគណនី Admin ឬ Manager។');
  }
  const newStatus = emp.status === 'Active' ? 'Inactive' : 'Active';
  return updateEmployee(ctx, id, { status: newStatus });
}

export function deleteEmployee(ctx: StoreContext, id: string): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'emp_delete')) {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុបបុគ្គលិក។');
  }
  const emp = ctx.state.employees.find((e) => e.id === id);
  const prevEmployees = [...ctx.state.employees];
  ctx.state.employees = ctx.state.employees.filter((e) => e.id !== id);
  saveToStorage('employees', ctx.state.employees);
  if (emp) {
    ctx.addAudit('DELETE_EMPLOYEE', emp.emp_id, `បានលុបបុគ្គលិក ${emp.name}`);
    void (async () => {
      const actorEmp = ctx.state.currentUser?.employee;
      const cleanupEmployeeMetadata = () => {
        ctx.persistEmployeeCustomPermissions(emp.emp_id, null);
        ctx.persistEmployeeShiftAssignment(emp.emp_id, null);
      };
      const restoreEmployee = (reason?: string) => {
        ctx.state.employees = prevEmployees;
        saveToStorage('employees', prevEmployees);
        ctx.reportSupabaseWriteError('លុបបុគ្គលិក', reason);
        ctx.notify();
      };

      if (actorEmp) {
        const { data, error } = await supabase.rpc('admin_delete_employee', {
          p_actor_emp_id: actorEmp.emp_id,
          p_actor_device_id: ctx.getActorCredential(),
          p_target_emp_id: emp.emp_id,
        });
        const rpcData = parseRpcActionResponse(data);
        if (!error && rpcData?.ok) {
          cleanupEmployeeMetadata();
          return;
        }
        if (error && isMissingFunctionError(error)) {
          const delRes = await supabase.from('employees').delete().eq('emp_id', emp.emp_id);
          if (delRes.error) {
            console.warn('Supabase deleteEmployee error:', delRes.error.message);
            restoreEmployee(delRes.error.message);
          } else {
            cleanupEmployeeMetadata();
          }
          return;
        }
        const msg = rpcData?.message || error?.message;
        console.warn('Supabase deleteEmployee RPC warning:', msg);
        restoreEmployee(msg);
        void ctx.refreshEmployeesFromSupabase(false);
        return;
      }

      cleanupEmployeeMetadata();
    })();
  }
  ctx.notify();
}

// --- Departments ---
export function getDepartments(ctx: StoreContext): Department[] {
  return [...ctx.state.departments];
}

export function addDepartment(
  ctx: StoreContext,
  dept: Omit<Department, 'id'>
): Department {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dept_add')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបន្ថែមនាយកដ្ឋានទេ។');
  }
  const newDept: Department = {
    ...dept,
    id: generateUid('DEP_REC'),
    created_at: new Date().toISOString(),
  };
  const prevDepartments = [...ctx.state.departments];
  ctx.state.departments = [...ctx.state.departments, newDept];
  saveToStorage('departments', ctx.state.departments);
  ctx.addAudit('ADD_DEPARTMENT', newDept.dept_id, `បានបន្ថែមនាយកដ្ឋាន ${newDept.dept_name}`);
  ctx.notify();

  const coreDeptInsert = {
    dept_id: newDept.dept_id,
    dept_name: newDept.dept_name,
    description: newDept.description || '',
  };
  const fullDeptInsert = { ...coreDeptInsert, manager_name: newDept.manager_name || null };
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_manage_department', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'create',
        p_payload: fullDeptInsert,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.state.departments = prevDepartments;
        saveToStorage('departments', prevDepartments);
        ctx.reportSupabaseWriteError('departments', rpcRes.message);
        ctx.notify();
        return;
      }
    }
    const insertRes = await ctx.insertRowResilient('departments', fullDeptInsert, coreDeptInsert);
    if (insertRes.error) {
      ctx.state.departments = prevDepartments;
      saveToStorage('departments', prevDepartments);
      ctx.notify();
    }
  })();

  return newDept;
}

export function deleteDepartment(ctx: StoreContext, id: string): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dept_delete')) {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិលុបនាយកដ្ឋាន។');
  }
  const dept = ctx.state.departments.find((d) => d.id === id);
  const prevDepartments = [...ctx.state.departments];
  ctx.state.departments = ctx.state.departments.filter((d) => d.id !== id);
  saveToStorage('departments', ctx.state.departments);
  if (dept) {
    ctx.addAudit('DELETE_DEPARTMENT', dept.dept_id, `បានលុបនាយកដ្ឋាន ${dept.dept_name}`);
    void (async () => {
      const actorEmp = ctx.state.currentUser?.employee;
      if (actorEmp) {
        const rpcRes = await ctx.callPhase3Rpc('app_manage_department', {
          p_actor_emp_id: actorEmp.emp_id,
          p_actor_device_id: ctx.getActorCredential(),
          p_action: 'delete',
          p_payload: { dept_id: dept.dept_id },
        });
        if (rpcRes.ok) return;
        if (!rpcRes.missingFn) {
          ctx.state.departments = prevDepartments;
          saveToStorage('departments', prevDepartments);
          ctx.reportSupabaseWriteError('departments', rpcRes.message);
          ctx.notify();
          return;
        }
      }
      const { error } = await supabase.from('departments').delete().eq('dept_id', dept.dept_id);
      if (error) {
        console.warn('Supabase deleteDepartment error:', error.message);
        ctx.state.departments = prevDepartments;
        saveToStorage('departments', prevDepartments);
        ctx.reportSupabaseWriteError('departments', error.message);
        ctx.notify();
      }
    })();
  }
  ctx.notify();
}
