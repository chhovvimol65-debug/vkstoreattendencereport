import type {
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffSwapRequest,
  DayOffWeekday,
  SystemSettings,
} from '../../../types';
import { canUserDo, generateUid, getTodayDateString } from '../../../utils/helpers';
import {
  enumerateMonthDates,
  getEarlyMonthSubmissionWindowState,
  normalizeMonthDateList,
  parseDayOffConfigFromSettings,
  parseDayOffSubmissionsFromSettings,
  parseDayOffSwapsFromSettings,
  resolveEmployeeDayOffStatus,
} from '../../dayOff';
import { buildDayOffPreferenceTelegramMessage, buildDayOffSwapTelegramMessage } from '../../telegram';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getDayOffConfig(ctx: StoreContext): DayOffScheduleConfig {
  return parseDayOffConfigFromSettings(ctx.state.settings);
}

export function getDayOffSwaps(ctx: StoreContext): DayOffSwapRequest[] {
  return parseDayOffSwapsFromSettings(ctx.state.settings);
}

export function updateDayOffPolicy(
  ctx: StoreContext,
  policy: {
    monthlyQuotaDays?: number;
    maxConcurrentOff?: number;
    selectionMode?: DayOffSelectionMode;
  }
): DayOffScheduleConfig {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែគោលការណ៍ Day Off ទេ។');
  }
  const updates: Partial<SystemSettings> = {};
  if (policy.monthlyQuotaDays != null && Number.isFinite(policy.monthlyQuotaDays)) {
    updates.Day_Off_Monthly_Quota = String(
      Math.max(0, Math.min(31, Math.round(policy.monthlyQuotaDays)))
    );
  }
  if (policy.maxConcurrentOff != null && Number.isFinite(policy.maxConcurrentOff)) {
    updates.Day_Off_Max_Concurrent = String(
      Math.max(1, Math.min(50, Math.round(policy.maxConcurrentOff)))
    );
  }
  if (
    policy.selectionMode === 'auto' ||
    policy.selectionMode === 'open' ||
    policy.selectionMode === 'closed'
  ) {
    updates.Day_Off_Selection_Mode = policy.selectionMode;
  }
  if (Object.keys(updates).length > 0) {
    ctx.updateSettings(updates);
    const activeMode =
      updates.Day_Off_Selection_Mode ?? ctx.state.settings.Day_Off_Selection_Mode ?? 'auto';
    const modeLabel =
      activeMode === 'open'
        ? 'បើកដោយ Admin'
        : activeMode === 'closed'
          ? 'បិទដោយ Admin'
          : 'ស្វ័យប្រវត្តិ 1–5';
    ctx.addAudit(
      'UPDATE_DAY_OFF_POLICY',
      'DayOff',
      `កូតា=${updates.Day_Off_Monthly_Quota ?? ctx.state.settings.Day_Off_Monthly_Quota} ថ្ងៃ/ខែ, ព្រមានជាន់គ្នា ≥ ${updates.Day_Off_Max_Concurrent ?? ctx.state.settings.Day_Off_Max_Concurrent} នាក់, ការជ្រើស=${modeLabel}`
    );
  }
  return getDayOffConfig(ctx);
}

export function setEmployeeWeeklyDayOff(
  ctx: StoreContext,
  empId: string,
  weekday: DayOffWeekday | null
): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកំណត់ថ្ងៃឈប់ប្រចាំសប្តាហ៍ទេ។');
  }
  const config = getDayOffConfig(ctx);
  const nextDefaults = { ...config.weeklyDefaults };
  if (weekday === null) {
    delete nextDefaults[empId];
  } else {
    nextDefaults[empId] = weekday;
  }
  ctx.updateSettings({
    Day_Off_Weekly_Defaults_Json: JSON.stringify(nextDefaults),
  });
  ctx.addAudit(
    'SET_WEEKLY_DAY_OFF',
    empId,
    weekday === null ? 'ប្តូរទៅឆ្លាស់ថ្ងៃតាមខែ' : `កំណត់ថ្ងៃឈប់ថេរប្រចាំសប្តាហ៍ (${weekday})`
  );
}

export function toggleEmployeeDayOffOverride(
  ctx: StoreContext,
  empId: string,
  dateStr: string,
  note?: string
): boolean {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែកាលវិភាគ Day Off ទេ។');
  }
  const cleanDate = dateStr.slice(0, 10);
  const config = getDayOffConfig(ctx);
  const current = resolveEmployeeDayOffStatus(empId, cleanDate, config);
  const nextIsOff = !current.isDayOff;
  const weeklyDefault =
    config.weeklyDefaults[empId] !== undefined ? config.weeklyDefaults[empId] : null;

  const d = new Date(`${cleanDate}T00:00:00Z`);
  const matchesWeeklyDefault = weeklyDefault !== null && d.getUTCDay() === weeklyDefault;

  let nextOverrides = config.overrides.filter(
    (o) => !(o.emp_id === empId && o.date === cleanDate)
  );

  if (nextIsOff !== matchesWeeklyDefault) {
    nextOverrides.push({
      emp_id: empId,
      date: cleanDate,
      mode: nextIsOff ? 'off' : 'work',
      note,
      updated_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
      updated_at: new Date().toISOString(),
    });
  }

  if (nextOverrides.length > 1200) {
    nextOverrides = nextOverrides.slice(-1200);
  }

  ctx.updateSettings({
    Day_Off_Overrides_Json: JSON.stringify(nextOverrides),
  });
  ctx.addAudit(
    'TOGGLE_DAY_OFF',
    `${empId} (${cleanDate})`,
    nextIsOff ? 'កំណត់ Day Off' : 'កំណត់ជាថ្ងៃធ្វើការ'
  );
  return nextIsOff;
}

export function clearMonthDayOffOverrides(ctx: StoreContext, monthYear: string): number {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិសម្អាតកាលវិភាគ Day Off ទេ។');
  }
  const config = getDayOffConfig(ctx);
  const prefix = `${monthYear}-`;
  const kept = config.overrides.filter((o) => !o.date.startsWith(prefix));
  const removedCount = config.overrides.length - kept.length;
  if (removedCount > 0) {
    ctx.updateSettings({
      Day_Off_Overrides_Json: JSON.stringify(kept),
    });
    ctx.addAudit(
      'RESET_MONTH_DAY_OFF',
      monthYear,
      `សម្អាតការកែប្រែចំនួន ${removedCount} កំណត់ត្រា`
    );
  }
  return removedCount;
}

export function applyExplicitDayOffMode(
  ctx: StoreContext,
  overrides: DayOffScheduleConfig['overrides'],
  weeklyDefaults: DayOffScheduleConfig['weeklyDefaults'],
  empId: string,
  dateStr: string,
  mode: 'off' | 'work',
  note?: string
): DayOffScheduleConfig['overrides'] {
  const cleanDate = dateStr.slice(0, 10);
  const weeklyDefault = weeklyDefaults[empId] !== undefined ? weeklyDefaults[empId] : null;
  const d = new Date(`${cleanDate}T00:00:00Z`);
  const matchesWeeklyDefault = weeklyDefault !== null && d.getUTCDay() === weeklyDefault;
  const wantOff = mode === 'off';

  const filtered = overrides.filter((o) => !(o.emp_id === empId && o.date === cleanDate));
  if (wantOff !== matchesWeeklyDefault) {
    filtered.push({
      emp_id: empId,
      date: cleanDate,
      mode,
      note,
      updated_by: ctx.state.currentUser?.employee?.emp_id || 'ADMIN',
      updated_at: new Date().toISOString(),
    });
  }
  return filtered;
}

export function directSwapEmployeeDayOff(
  ctx: StoreContext,
  params: {
    empAId: string;
    dateA: string;
    empBId?: string;
    dateB: string;
    note?: string;
  }
): { success: boolean; message: string } {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    return { success: false, message: 'អ្នកមិនមានសិទ្ធិប្តូរវេន Day Off ដោយផ្ទាល់ទេ។' };
  }
  const cleanDateA = params.dateA.slice(0, 10);
  const cleanDateB = params.dateB.slice(0, 10);
  const config = getDayOffConfig(ctx);

  if (!params.empAId || !cleanDateA || !cleanDateB || cleanDateA === cleanDateB) {
    return { success: false, message: 'សូមជ្រើសរើសបុគ្គលិក និងកាលបរិច្ឆេទប្តូរឱ្យបានត្រឹមត្រូវ។' };
  }

  let nextOverrides = [...config.overrides];
  if (params.empBId && params.empBId !== params.empAId) {
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empAId,
      cleanDateA,
      'work',
      params.note || `ប្តូរវេនជាមួយ ${params.empBId}`
    );
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empAId,
      cleanDateB,
      'off',
      params.note || `ប្តូរវេនជាមួយ ${params.empBId}`
    );
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empBId,
      cleanDateB,
      'work',
      params.note || `ប្តូរវេនជាមួយ ${params.empAId}`
    );
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empBId,
      cleanDateA,
      'off',
      params.note || `ប្តូរវេនជាមួយ ${params.empAId}`
    );
    ctx.addAudit(
      'SWAP_DAY_OFF',
      `${params.empAId} ↔ ${params.empBId}`,
      `ប្តូរថ្ងៃឈប់ ${cleanDateA} ↔ ${cleanDateB}`
    );
  } else {
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empAId,
      cleanDateA,
      'work',
      params.note || 'ប្តូរថ្ងៃឈប់'
    );
    nextOverrides = applyExplicitDayOffMode(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      params.empAId,
      cleanDateB,
      'off',
      params.note || 'ប្តូរថ្ងៃឈប់'
    );
    ctx.addAudit(
      'MOVE_DAY_OFF',
      params.empAId,
      `ផ្លាស់ប្តូរថ្ងៃឈប់ពី ${cleanDateA} → ${cleanDateB}`
    );
  }

  if (nextOverrides.length > 1200) {
    nextOverrides = nextOverrides.slice(-1200);
  }

  ctx.updateSettings({
    Day_Off_Overrides_Json: JSON.stringify(nextOverrides),
  });

  return { success: true, message: 'បានប្តូរថ្ងៃឈប់សម្រាកដោយជោគជ័យ!' };
}

export function getDayOffSubmissions(ctx: StoreContext): DayOffPreferenceSubmission[] {
  return parseDayOffSubmissionsFromSettings(ctx.state.settings);
}

export function submitMonthlyDayOffPreferences(
  ctx: StoreContext,
  params: {
    empId: string;
    monthYear: string;
    dates: string[];
    note?: string;
  }
): { success: boolean; message: string; submission?: DayOffPreferenceSubmission } {
  const cleanMonth = (params.monthYear || '').slice(0, 7);
  const todayStr = getTodayDateString();
  const config = getDayOffConfig(ctx);
  const windowState = getEarlyMonthSubmissionWindowState(
    cleanMonth,
    todayStr,
    config.selectionMode
  );
  const actor = ctx.state.currentUser?.employee || 'Staff';
  const canManage = canUserDo(actor, 'dayoff_manage');

  if (!canManage && !windowState.isOpen) {
    return {
      success: false,
      message:
        windowState.phase === 'admin_closed'
          ? 'Admin បានបិទការជ្រើសរើសថ្ងៃ Day Off បណ្តោះអាសន្ន។'
          : 'រយៈពេលជ្រើសរើសថ្ងៃឈប់ដើមខែ (ថ្ងៃទី ០១ ដល់ទី ០៥) បានបិទហើយ។',
    };
  }
  const cleanDates = normalizeMonthDateList(params.dates, cleanMonth);
  if (cleanDates.length === 0) {
    return {
      success: false,
      message: 'សូមជ្រើសរើសថ្ងៃ Day Off យ៉ាងតិច ១ ថ្ងៃមុនពេលផ្ញើសំណើ។',
    };
  }
  if (cleanDates.length > config.monthlyQuotaDays) {
    return {
      success: false,
      message: `មិនអាចជ្រើសរើសលើសកូតា ${config.monthlyQuotaDays} ថ្ងៃ/ខែ បានទេ។`,
    };
  }

  const existingList = getDayOffSubmissions(ctx);
  const existing = existingList.find(
    (s) => s.emp_id === params.empId && s.month_year === cleanMonth
  );
  if (existing && existing.status === 'Finalized' && !canManage) {
    return {
      success: false,
      message: 'ថ្ងៃ Day Off ខែនេះត្រូវបាន Admin Set ជាផ្លូវការរួចហើយ មិនអាចកែបានទៀតទេ។',
    };
  }

  const emp = ctx.state.employees.find((e) => e.emp_id === params.empId);
  const nowIso = new Date().toISOString();
  const entry: DayOffPreferenceSubmission = {
    id: existing?.id || generateUid('DOFF'),
    emp_id: params.empId,
    emp_name: emp?.name || params.empId,
    department: emp?.department,
    month_year: cleanMonth,
    requested_dates: cleanDates,
    approved_dates: [...cleanDates],
    status: 'Pending',
    note: params.note?.trim() || existing?.note || undefined,
    submitted_at: existing?.submitted_at || nowIso,
    updated_at: nowIso,
    reviewed_by: null,
    reviewed_at: null,
  };

  const nextList = [
    entry,
    ...existingList.filter((s) => !(s.emp_id === params.empId && s.month_year === cleanMonth)),
  ].slice(0, 500);

  const nextSubmissionsJson = JSON.stringify(nextList);
  ctx.state.settings = {
    ...ctx.state.settings,
    Day_Off_Monthly_Submissions_Json: nextSubmissionsJson,
  };
  saveToStorage('settings', ctx.state.settings);
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_submit_day_off_preference', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_submission: entry,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('day_off_submission', rpcRes.message);
        return;
      }
    }
    ctx.upsertSingleSettingInSupabase(
      'Day_Off_Monthly_Submissions_Json',
      nextSubmissionsJson
    );
  })();
  ctx.addAudit(
    'SUBMIT_DAY_OFF_PREFERENCE',
    `${entry.emp_name} (${cleanMonth})`,
    `ជ្រើសថ្ងៃឈប់ ${cleanDates.length} ថ្ងៃ: ${cleanDates.map((d) => d.slice(8)).join(', ')}`
  );

  const tgChatId = (ctx.state.settings.Telegram_Chat_ID || '').trim();
  if (tgChatId) {
    const msg = buildDayOffPreferenceTelegramMessage({
      storeName: ctx.state.settings.Store_Name || 'VK Store',
      empName: entry.emp_name,
      empId: entry.emp_id,
      department: entry.department,
      monthYear: cleanMonth,
      requestedDates: cleanDates,
      monthlyQuota: config.monthlyQuotaDays,
      note: entry.note,
    });
    void ctx.dispatchTelegramViaServer({
      botType: 'attendance',
      purpose: 'dayoff_preference',
      message: msg,
      chatId: tgChatId,
    }).then((res) => {
      ctx.addAudit(
        'TELEGRAM_DAY_OFF_PREFERENCE',
        entry.id,
        res.message,
        res.success ? 'OK' : 'WARN'
      );
    });
  }

  return {
    success: true,
    message: 'បានផ្ញើជម្រើសថ្ងៃ Day Off ទៅ Admin ដោយជោគជ័យ!',
    submission: entry,
  };
}

export function updateDayOffSubmissionDraftDates(
  ctx: StoreContext,
  params: {
    submissionId: string;
    approvedDates: string[];
  }
): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែសម្រួលសំណើ Day Off ទេ។');
  }
  const submissions = getDayOffSubmissions(ctx);
  const target = submissions.find((s) => s.id === params.submissionId);
  if (!target) return;

  const cleanDates = normalizeMonthDateList(params.approvedDates, target.month_year);
  const updated = submissions.map((s) =>
    s.id === params.submissionId
      ? {
          ...s,
          approved_dates: cleanDates,
          status: 'Pending' as const,
          updated_at: new Date().toISOString(),
        }
      : s
  );

  ctx.updateSettings({
    Day_Off_Monthly_Submissions_Json: JSON.stringify(updated),
  });
}

export function applySubmissionOverridesForMonth(
  ctx: StoreContext,
  overrides: DayOffScheduleConfig['overrides'],
  weeklyDefaults: DayOffScheduleConfig['weeklyDefaults'],
  empId: string,
  monthYear: string,
  offDates: string[],
  note: string
): DayOffScheduleConfig['overrides'] {
  const monthDates = enumerateMonthDates(monthYear);
  const offSet = new Set(normalizeMonthDateList(offDates, monthYear));
  let nextOverrides = overrides.filter(
    (o) => !(o.emp_id === empId && o.date.startsWith(`${monthYear}-`))
  );
  for (const dateStr of monthDates) {
    const wantOff = offSet.has(dateStr);
    const weeklyDefault = weeklyDefaults[empId] !== undefined ? weeklyDefaults[empId] : null;
    const matchesWeeklyDefault =
      weeklyDefault !== null &&
      new Date(`${dateStr}T00:00:00Z`).getUTCDay() === weeklyDefault;
    if (wantOff !== matchesWeeklyDefault) {
      nextOverrides = applyExplicitDayOffMode(
        ctx,
        nextOverrides,
        weeklyDefaults,
        empId,
        dateStr,
        wantOff ? 'off' : 'work',
        note
      );
    }
  }
  return nextOverrides;
}

export function publishDayOffSubmission(
  ctx: StoreContext,
  submissionId: string,
  reviewerEmpId: string
): { success: boolean; message: string } {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    return { success: false, message: 'អ្នកមិនមានសិទ្ធិអនុម័ត និង Set ថ្ងៃ Day Off ទេ។' };
  }
  const submissions = getDayOffSubmissions(ctx);
  const target = submissions.find((s) => s.id === submissionId);
  if (!target) {
    return { success: false, message: 'រកមិនឃើញសំណើថ្ងៃឈប់សម្រាកនេះទេ។' };
  }

  const config = getDayOffConfig(ctx);
  let nextOverrides = applySubmissionOverridesForMonth(
    ctx,
    [...config.overrides],
    config.weeklyDefaults,
    target.emp_id,
    target.month_year,
    target.approved_dates,
    `Set ផ្លូវការ (${target.month_year})`
  );
  if (nextOverrides.length > 1200) {
    nextOverrides = nextOverrides.slice(-1200);
  }

  const nowIso = new Date().toISOString();
  const updatedSubmissions = submissions.map((s) =>
    s.id === submissionId
      ? {
          ...s,
          status: 'Finalized' as const,
          reviewed_by: reviewerEmpId,
          reviewed_at: nowIso,
        }
      : s
  );

  ctx.updateSettings({
    Day_Off_Overrides_Json: JSON.stringify(nextOverrides),
    Day_Off_Monthly_Submissions_Json: JSON.stringify(updatedSubmissions),
  });
  ctx.addAudit(
    'PUBLISH_DAY_OFF_SUBMISSION',
    `${target.emp_name} (${target.month_year})`,
    `Admin Set ថ្ងៃឈប់ផ្លូវការ ${target.approved_dates.length} ថ្ងៃ`
  );

  return {
    success: true,
    message: `បានអនុម័ត និង Set ថ្ងៃ Day Off របស់ ${target.emp_name} ដោយជោគជ័យ!`,
  };
}

export function publishAllMonthDayOffSubmissions(
  ctx: StoreContext,
  monthYear: string,
  reviewerEmpId: string
): { count: number } {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិអនុម័ត និង Set ថ្ងៃ Day Off ទាំងអស់ទេ។');
  }
  const cleanMonth = monthYear.slice(0, 7);
  const submissions = getDayOffSubmissions(ctx);
  const pendingForMonth = submissions.filter(
    (s) => s.month_year === cleanMonth && s.status === 'Pending'
  );
  if (pendingForMonth.length === 0) return { count: 0 };

  const config = getDayOffConfig(ctx);
  let nextOverrides = [...config.overrides];
  for (const sub of pendingForMonth) {
    nextOverrides = applySubmissionOverridesForMonth(
      ctx,
      nextOverrides,
      config.weeklyDefaults,
      sub.emp_id,
      cleanMonth,
      sub.approved_dates,
      `Set ផ្លូវការ (${cleanMonth})`
    );
  }
  if (nextOverrides.length > 1200) {
    nextOverrides = nextOverrides.slice(-1200);
  }

  const nowIso = new Date().toISOString();
  const pendingIds = new Set(pendingForMonth.map((s) => s.id));
  const updatedSubmissions = submissions.map((s) =>
    pendingIds.has(s.id)
      ? {
          ...s,
          status: 'Finalized' as const,
          reviewed_by: reviewerEmpId,
          reviewed_at: nowIso,
        }
      : s
  );

  ctx.updateSettings({
    Day_Off_Overrides_Json: JSON.stringify(nextOverrides),
    Day_Off_Monthly_Submissions_Json: JSON.stringify(updatedSubmissions),
  });
  ctx.addAudit(
    'PUBLISH_ALL_DAY_OFF_SUBMISSIONS',
    cleanMonth,
    `Admin អនុម័ត និង Set ផ្លូវការសំណើដើមខែចំនួន ${pendingForMonth.length} នាក់`
  );

  return { count: pendingForMonth.length };
}

export function submitDayOffSwapRequest(
  ctx: StoreContext,
  params: {
    requesterEmpId: string;
    fromDate: string;
    toDate: string;
    targetEmpId?: string;
    reason: string;
  }
): DayOffSwapRequest {
  const emp = ctx.state.employees.find((e) => e.emp_id === params.requesterEmpId);
  const target = params.targetEmpId
    ? ctx.state.employees.find((e) => e.emp_id === params.targetEmpId)
    : undefined;

  const existing = getDayOffSwaps(ctx);
  const newReq: DayOffSwapRequest = {
    id: generateUid('SWAP'),
    swap_id: `SWP-${Math.floor(1000 + Math.random() * 9000)}`,
    requester_emp_id: params.requesterEmpId,
    requester_name: emp?.name || params.requesterEmpId,
    department: emp?.department,
    from_date: params.fromDate.slice(0, 10),
    to_date: params.toDate.slice(0, 10),
    target_emp_id: target?.emp_id,
    target_name: target?.name,
    reason: params.reason.trim() || 'ស្នើប្តូរថ្ងៃឈប់សម្រាក',
    status: 'Pending',
    request_date: getTodayDateString(),
    reviewed_by: null,
    reviewed_at: null,
  };

  const nextSwaps = [newReq, ...existing].slice(0, 200);
  const nextSwapsJson = JSON.stringify(nextSwaps);
  ctx.state.settings = {
    ...ctx.state.settings,
    Day_Off_Swaps_Json: nextSwapsJson,
  };
  saveToStorage('settings', ctx.state.settings);
  ctx.notify();

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_submit_day_off_swap', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_swap: newReq,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError('day_off_swap', rpcRes.message);
        return;
      }
    }
    ctx.upsertSingleSettingInSupabase('Day_Off_Swaps_Json', nextSwapsJson);
  })();
  ctx.addAudit(
    'REQUEST_DAY_OFF_SWAP',
    newReq.swap_id,
    `${newReq.requester_name}: ${newReq.from_date} → ${newReq.to_date}`
  );

  const tgChatId = (ctx.state.settings.Telegram_Chat_ID || '').trim();
  if (tgChatId) {
    const msg = buildDayOffSwapTelegramMessage({
      storeName: ctx.state.settings.Store_Name || 'VK Store',
      empName: newReq.requester_name,
      empId: newReq.requester_emp_id,
      department: newReq.department,
      swapId: newReq.swap_id,
      fromDate: newReq.from_date,
      toDate: newReq.to_date,
      targetName: newReq.target_name,
      reason: newReq.reason,
    });
    void ctx.dispatchTelegramViaServer({
      botType: 'attendance',
      purpose: 'dayoff_swap',
      message: msg,
      chatId: tgChatId,
    }).then((res) => {
      ctx.addAudit(
        'TELEGRAM_DAY_OFF_SWAP',
        newReq.swap_id,
        res.message,
        res.success ? 'OK' : 'WARN'
      );
    });
  }

  return newReq;
}

export function reviewDayOffSwapRequest(
  ctx: StoreContext,
  swapId: string,
  decision: 'Approved' | 'Rejected',
  reviewerEmpId: string
): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'dayoff_manage')) {
    throw new Error('អ្នកមិនមានសិទ្ធិអនុម័ត ឬបដិសេធសំណើប្តូរវេន Day Off ទេ។');
  }
  const swaps = getDayOffSwaps(ctx);
  const targetReq = swaps.find((s) => s.id === swapId);
  if (!targetReq || targetReq.status !== 'Pending') return;

  if (decision === 'Approved') {
    directSwapEmployeeDayOff(ctx, {
      empAId: targetReq.requester_emp_id,
      dateA: targetReq.from_date,
      empBId: targetReq.target_emp_id,
      dateB: targetReq.to_date,
      note: `អនុម័តសំណើ ${targetReq.swap_id}`,
    });
  }

  const updatedSwaps = swaps.map((s) =>
    s.id === swapId
      ? {
          ...s,
          status: decision,
          reviewed_by: reviewerEmpId,
          reviewed_at: new Date().toISOString(),
        }
      : s
  );

  ctx.updateSettings({
    Day_Off_Swaps_Json: JSON.stringify(updatedSwaps),
  });
  ctx.addAudit(
    decision === 'Approved' ? 'APPROVE_DAY_OFF_SWAP' : 'REJECT_DAY_OFF_SWAP',
    targetReq.swap_id,
    `${targetReq.requester_name} (${targetReq.from_date} → ${targetReq.to_date})`
  );
}
