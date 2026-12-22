import type {
  CompanyShiftConfig,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
} from '../../../types';
import { canUserDo } from '../../../utils/helpers';
import {
  createDefaultWeeklyScheduleForEmployee,
  formatFlexibleShiftSummary,
  formatTimeRange12h,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveEmployeeShiftMode,
  sanitizeEmployeeWeeklySchedule,
  sanitizeShiftConfig,
  summarizeWeeklySchedule,
} from '../../shifts';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getShiftConfig(ctx: StoreContext): CompanyShiftConfig {
  return parseCompanyShiftConfig(ctx.state.settings);
}

export function updateShiftConfig(
  ctx: StoreContext,
  config: CompanyShiftConfig
): CompanyShiftConfig {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (
    !canUserDo(actor, 'emp_add') &&
    !canUserDo(actor, 'emp_edit') &&
    !canUserDo(actor, 'settings_save')
  ) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែសម្រួលម៉ោងវេនធ្វើការទេ។');
  }
  const clean = sanitizeShiftConfig(config);
  const nextJson = JSON.stringify(clean);
  ctx.state.settings = {
    ...ctx.state.settings,
    Shift_Schedule_Config_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);
  ctx.addAudit(
    'UPDATE_SHIFT_SCHEDULE',
    'CompanyShiftConfig',
    `វេន១ ${formatTimeRange12h(clean.shift1.startTime, clean.shift1.endTime)} · វេន២ ${formatTimeRange12h(clean.shift2.startTime, clean.shift2.endTime)} · Grace ${clean.graceMinutes}m · Cutoff ${clean.checkInCutoffMinutes ?? 60}m · បើកមុន ${clean.nextShiftOpenBeforeMinutes ?? 30}m`
  );
  ctx.notify();
  ctx.upsertSingleSettingInSupabase('Shift_Schedule_Config_Json', nextJson);
  return clean;
}

export function getEmployeeShiftMode(ctx: StoreContext, empId: string): EmployeeShiftMode {
  const emp = ctx.state.employees.find((e) => e.emp_id === empId);
  return resolveEmployeeShiftMode(emp || empId, ctx.state.settings);
}

export function getEmployeeWeeklySchedules(
  ctx: StoreContext
): Record<string, EmployeeWeeklySchedule> {
  return parseEmployeeWeeklySchedulesMap(ctx.state.settings);
}

export function getEmployeeWeeklySchedule(
  ctx: StoreContext,
  empId: string
): EmployeeWeeklySchedule | null {
  if (!empId) return null;
  const map = getEmployeeWeeklySchedules(ctx);
  return map[empId] || null;
}

export function saveEmployeeWeeklySchedule(
  ctx: StoreContext,
  empId: string,
  schedule: EmployeeWeeklySchedule
): EmployeeWeeklySchedule {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (
    !canUserDo(actor, 'emp_add') &&
    !canUserDo(actor, 'emp_edit') &&
    !canUserDo(actor, 'settings_save')
  ) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែសម្រួលកាលវិភាគធ្វើការបុគ្គលិកទេ។');
  }
  const emp = ctx.state.employees.find((e) => e.emp_id === empId);
  if (!emp) {
    throw new Error('រកមិនឃើញព័ត៌មានបុគ្គលិកទេ។');
  }

  const shiftConfig = getShiftConfig(ctx);
  const clean = sanitizeEmployeeWeeklySchedule(schedule, empId, shiftConfig);
  clean.enabled = Boolean(schedule.enabled && !clean.flexibleShift?.enabled);
  clean.updated_at = new Date().toISOString();
  clean.updated_by = ctx.state.currentUser?.employee?.emp_id || 'Admin';

  const currentMap = getEmployeeWeeklySchedules(ctx);
  const nextMap: Record<string, EmployeeWeeklySchedule> = {
    ...currentMap,
    [empId]: clean,
  };
  const nextJson = JSON.stringify(nextMap);

  ctx.state.settings = {
    ...ctx.state.settings,
    Employee_Weekly_Schedules_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);

  const summary = summarizeWeeklySchedule(clean);
  const auditDetail = clean.flexibleShift?.enabled
    ? `បើកម៉ោងបត់បែន (${emp.name}): ${formatFlexibleShiftSummary(clean)}`
    : clean.enabled
      ? `បើកកាលវិភាគប្រចាំថ្ងៃ (${emp.name}): ${summary.workingDaysCount} ថ្ងៃធ្វើការ · ${summary.totalShiftsCount} Shifts (${summary.totalHoursPerWeek}h/សប្តាហ៍)`
      : `បិទកាលវិភាគប្រចាំថ្ងៃផ្ទាល់ (${emp.name}) · ត្រឡប់ទៅប្រើកាលវិភាគរួម`;
  ctx.addAudit('UPDATE_WEEKLY_SCHEDULE', empId, auditDetail);
  ctx.notify();
  ctx.upsertSingleSettingInSupabase('Employee_Weekly_Schedules_Json', nextJson);
  return clean;
}

export function copyEmployeeWeeklySchedule(
  ctx: StoreContext,
  sourceEmpId: string,
  targetEmpIds: string[],
  overrideSourceSchedule?: EmployeeWeeklySchedule
): number {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (
    !canUserDo(actor, 'emp_add') &&
    !canUserDo(actor, 'emp_edit') &&
    !canUserDo(actor, 'settings_save')
  ) {
    throw new Error('អ្នកមិនមានសិទ្ធិចម្លងកាលវិភាគធ្វើការបុគ្គលិកទេ។');
  }

  const shiftConfig = getShiftConfig(ctx);
  const currentMap = getEmployeeWeeklySchedules(ctx);
  const sourceSchedule =
    overrideSourceSchedule ??
    currentMap[sourceEmpId] ??
    createDefaultWeeklyScheduleForEmployee(
      sourceEmpId,
      getEmployeeShiftMode(ctx, sourceEmpId),
      shiftConfig
    );

  const validTargets = Array.from(
    new Set(targetEmpIds.filter((id) => id && id !== sourceEmpId))
  ).filter((id) => ctx.state.employees.some((e) => e.emp_id === id));

  if (validTargets.length === 0) return 0;

  const nowIso = new Date().toISOString();
  const actorId = ctx.state.currentUser?.employee?.emp_id || 'Admin';
  const nextMap: Record<string, EmployeeWeeklySchedule> = { ...currentMap };

  for (const targetId of validTargets) {
    const cloned = sanitizeEmployeeWeeklySchedule(
      {
        ...sourceSchedule,
        emp_id: targetId,
        days: JSON.parse(JSON.stringify(sourceSchedule.days)),
      },
      targetId,
      shiftConfig
    );
    cloned.enabled = Boolean(sourceSchedule.enabled && !cloned.flexibleShift?.enabled);
    cloned.updated_at = nowIso;
    cloned.updated_by = actorId;
    nextMap[targetId] = cloned;
  }

  const nextJson = JSON.stringify(nextMap);
  ctx.state.settings = {
    ...ctx.state.settings,
    Employee_Weekly_Schedules_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);
  ctx.addAudit(
    'COPY_WEEKLY_SCHEDULE',
    sourceEmpId,
    `ចម្លងកាលវិភាគប្រចាំថ្ងៃពី ${sourceEmpId} ទៅកាន់បុគ្គលិក ${validTargets.length} នាក់ (${validTargets.join(', ')})`
  );
  ctx.notify();
  ctx.upsertSingleSettingInSupabase('Employee_Weekly_Schedules_Json', nextJson);
  return validTargets.length;
}
