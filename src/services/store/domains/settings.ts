import type {
  EmployeeShiftMode,
  ShiftId,
  SystemSettings,
  UserPermissionOverrides,
} from '../../../types';
import {
  computeCustomPermissionDelta,
  parseCustomPermissionsMapJson,
  resolveUserPermissions,
} from '../../../utils/helpers';
import {
  DEFAULT_COMPANY_SHIFT_CONFIG,
  parseAttendanceShiftTagsMap,
  parseEmployeeShiftsMap,
} from '../../shifts';
import { supabase } from '../client';
import { isMissingFunctionError, parseRpcActionResponse } from '../helpers';
import { SECRET_SETTING_KEYS, saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getCustomPermissionsMap(
  ctx: StoreContext
): Record<string, UserPermissionOverrides> {
  return parseCustomPermissionsMapJson(ctx.state.settings.User_Custom_Permissions_Json);
}

export function sanitizeEmployeeCustomPermissions(
  empRole: string,
  overrides?: UserPermissionOverrides | null
): UserPermissionOverrides | null {
  if (!overrides) return null;
  const baseResolved = resolveUserPermissions(empRole);
  const nextViews = {
    ...baseResolved.views,
    ...(overrides.views || {}),
  };
  const nextActions = {
    ...baseResolved.actions,
    ...(overrides.actions || {}),
  };
  return computeCustomPermissionDelta(empRole, nextViews, nextActions);
}

export function upsertSingleSettingInSupabase(
  ctx: StoreContext,
  configName: string,
  configValue: string
): void {
  const nowIso = new Date().toISOString();
  const row = {
    config_name: configName,
    config_value: configValue,
    updated_at: nowIso,
  };

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_upsert_public_setting', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_config_name: configName,
        p_config_value: configValue,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError(`settings:${configName}`, rpcRes.message);
        return;
      }
    }

    const { error } = await supabase
      .from('settings')
      .upsert([row], { onConflict: 'config_name' });
    if (error) {
      const { data: updatedRows, error: updErr } = await supabase
        .from('settings')
        .update({ config_value: row.config_value, updated_at: row.updated_at })
        .eq('config_name', row.config_name)
        .select('config_name');
      if (updErr) {
        ctx.reportSupabaseWriteError(`settings:${configName}`, updErr.message);
      } else if (!updatedRows || updatedRows.length === 0) {
        const ins = await supabase.from('settings').insert(row);
        if (ins.error) {
          ctx.reportSupabaseWriteError(`settings:${configName}`, ins.error.message);
        }
      }
    }
  })();
}

export function persistEmployeeCustomPermissions(
  ctx: StoreContext,
  empId: string,
  overrides: UserPermissionOverrides | null
): void {
  const customMap = getCustomPermissionsMap(ctx);
  if (overrides && (overrides.views || overrides.actions)) {
    customMap[empId] = overrides;
  } else {
    delete customMap[empId];
  }
  const nextJson = JSON.stringify(customMap);
  ctx.state.settings = {
    ...ctx.state.settings,
    User_Custom_Permissions_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);
  upsertSingleSettingInSupabase(ctx, 'User_Custom_Permissions_Json', nextJson);
}

export function persistEmployeeShiftAssignment(
  ctx: StoreContext,
  empId: string,
  mode: EmployeeShiftMode | null
): void {
  const shiftMap = parseEmployeeShiftsMap(ctx.state.settings);
  if (mode) {
    shiftMap[empId] = mode;
  } else {
    delete shiftMap[empId];
  }
  const nextJson = JSON.stringify(shiftMap);
  ctx.state.settings = {
    ...ctx.state.settings,
    Employee_Shifts_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);
  upsertSingleSettingInSupabase(ctx, 'Employee_Shifts_Json', nextJson);
}

export function persistAttendanceShiftTag(
  ctx: StoreContext,
  logId: string,
  shiftId: ShiftId
): void {
  if (!logId) return;
  const tagMap = parseAttendanceShiftTagsMap(ctx.state.settings);
  tagMap[logId] = shiftId;
  const keys = Object.keys(tagMap);
  if (keys.length > 1500) {
    const excess = keys.length - 1500;
    for (let i = 0; i < excess; i++) {
      delete tagMap[keys[i]];
    }
  }
  const nextJson = JSON.stringify(tagMap);
  ctx.state.settings = {
    ...ctx.state.settings,
    Attendance_Shift_Tags_Json: nextJson,
  };
  saveToStorage('settings', ctx.state.settings);

  const actorEmp = ctx.state.currentUser?.employee;
  if (actorEmp) {
    void (async () => {
      const rpcRes = await ctx.callPhase3Rpc('app_tag_attendance_shift', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_log_id: logId,
        p_shift_id: shiftId,
      });
      if (!rpcRes.ok && rpcRes.missingFn) {
        upsertSingleSettingInSupabase(ctx, 'Attendance_Shift_Tags_Json', nextJson);
      }
    })();
  } else {
    upsertSingleSettingInSupabase(ctx, 'Attendance_Shift_Tags_Json', nextJson);
  }
}

export function getSettings(ctx: StoreContext): SystemSettings {
  return { ...ctx.state.settings };
}

export function updateSettings(
  ctx: StoreContext,
  updates: Partial<SystemSettings>
): SystemSettings {
  ctx.state.settings = { ...ctx.state.settings, ...updates };
  saveToStorage('settings', ctx.state.settings);
  ctx.addAudit('SAVE_SETTINGS', 'SystemSettings', 'បានរក្សាទុកការកំណត់ប្រព័ន្ធ');
  ctx.notify();

  const nowIso = new Date().toISOString();
  const secretEntries: Array<{ config_name: string; config_value: string }> = [];
  const publicEntries: Array<{ config_name: string; config_value: string; updated_at: string }> =
    [];

  for (const [config_name, val] of Object.entries(updates)) {
    const config_value = String(val ?? '');
    if (SECRET_SETTING_KEYS.has(config_name)) {
      secretEntries.push({ config_name, config_value });
    } else {
      publicEntries.push({ config_name, config_value, updated_at: nowIso });
    }
  }

  if (publicEntries.length > 0 || secretEntries.length > 0) {
    void (async () => {
      const actorEmp = ctx.state.currentUser?.employee;
      const actorCredential = ctx.getActorCredential();

      if (publicEntries.length > 0) {
        let fallbackToLegacyUpsert = !actorEmp;
        if (actorEmp) {
          for (const row of publicEntries) {
            const rpcRes = await ctx.callPhase3Rpc('app_upsert_public_setting', {
              p_actor_emp_id: actorEmp.emp_id,
              p_actor_device_id: actorCredential,
              p_config_name: row.config_name,
              p_config_value: row.config_value,
            });
            if (rpcRes.ok) continue;
            if (rpcRes.missingFn) {
              fallbackToLegacyUpsert = true;
              break;
            }
            ctx.reportSupabaseWriteError(`settings:${row.config_name}`, rpcRes.message);
          }
        }

        if (fallbackToLegacyUpsert) {
          const { error } = await supabase
            .from('settings')
            .upsert(publicEntries, { onConflict: 'config_name' });
          if (error) {
            let legacyFailed = false;
            let lastErrMsg = error.message;
            for (const row of publicEntries) {
              const { data: updatedRows, error: updErr } = await supabase
                .from('settings')
                .update({ config_value: row.config_value, updated_at: row.updated_at })
                .eq('config_name', row.config_name)
                .select('config_name');
              if (updErr) {
                legacyFailed = true;
                lastErrMsg = updErr.message;
              } else if (!updatedRows || updatedRows.length === 0) {
                const ins = await supabase.from('settings').insert(row);
                if (ins.error) {
                  legacyFailed = true;
                  lastErrMsg = ins.error.message;
                }
              }
            }
            if (legacyFailed) {
              ctx.reportSupabaseWriteError('settings', lastErrMsg);
            }
          }
        }
      }

      if (secretEntries.length > 0) {
        for (const secRow of secretEntries) {
          let savedViaRpc = false;
          if (actorEmp) {
            const { data, error } = await supabase.rpc('admin_upsert_secret_setting', {
              p_actor_emp_id: actorEmp.emp_id,
              p_actor_device_id: actorCredential,
              p_config_name: secRow.config_name,
              p_config_value: secRow.config_value,
            });
            const rpcData = parseRpcActionResponse(data);
            if (!error && rpcData?.ok) {
              savedViaRpc = true;
            } else if (error && !isMissingFunctionError(error)) {
              console.warn('Supabase secret setting RPC warning:', error.message);
              ctx.reportSupabaseWriteError(`settings:${secRow.config_name}`, error.message);
              continue;
            } else if (rpcData && !rpcData.ok) {
              const msg = rpcData.message;
              console.warn('Supabase secret setting rejected:', msg);
              ctx.reportSupabaseWriteError(`settings:${secRow.config_name}`, msg);
              continue;
            }
          }
          if (!savedViaRpc) {
            const legacyRes = await supabase.from('settings').upsert(
              [{ ...secRow, updated_at: nowIso }],
              { onConflict: 'config_name' }
            );
            if (legacyRes.error) {
              ctx.reportSupabaseWriteError(
                `settings:${secRow.config_name}`,
                legacyRes.error.message
              );
            }
          }
        }
      }
    })();
  }

  return ctx.state.settings;
}

export async function refreshSettingsFromSupabase(
  ctx: StoreContext,
  force = true
): Promise<SystemSettings> {
  if (
    !force &&
    ctx.state.lastSettingsSyncedAt > 0 &&
    Date.now() - ctx.state.lastSettingsSyncedAt < 180_000
  ) {
    return { ...ctx.state.settings };
  }
  try {
    const { data: setRows, error } = await supabase
      .from('settings')
      .select('config_name, config_value');
    if (!error && setRows && setRows.length > 0) {
      ctx.state.lastSettingsSyncedAt = Date.now();
      const map: Record<string, string> = {};
      setRows.forEach((r: { config_name: string; config_value: string }) => {
        map[r.config_name] = r.config_value ?? '';
      });

      // For verified bound Admin, hydrate secret settings via SECURITY DEFINER RPC
      if (ctx.state.currentUser?.employee?.role === 'Admin') {
        try {
          const { data: secData, error: secErr } = await supabase.rpc(
            'admin_get_secret_settings',
            {
              p_actor_emp_id: ctx.state.currentUser.employee.emp_id,
              p_actor_device_id: ctx.getActorCredential(),
            }
          );
          const secObj = parseRpcActionResponse(secData);
          if (!secErr && secObj?.ok) {
            if (typeof secObj.Office_QR_Secret === 'string') {
              map.Office_QR_Secret = secObj.Office_QR_Secret;
            }
            if (typeof secObj.Telegram_Bot_Token === 'string') {
              map.Telegram_Bot_Token = secObj.Telegram_Bot_Token;
            }
            if (typeof secObj.Accounting_Telegram_Bot_Token === 'string') {
              map.Accounting_Telegram_Bot_Token = secObj.Accounting_Telegram_Bot_Token;
            }
          }
        } catch {
          // Ignore when Phase 2B RPC is not yet deployed
        }
      }

      const prev = ctx.state.settings;
      const isAdmin = ctx.state.currentUser?.employee?.role === 'Admin';
      ctx.state.settings = {
        ...prev,
        Store_Name:
          map.Store_Name !== undefined && map.Store_Name !== ''
            ? map.Store_Name
            : prev.Store_Name,
        Store_Phone:
          map.Store_Phone !== undefined ? map.Store_Phone : prev.Store_Phone,
        Store_Address:
          map.Store_Address !== undefined ? map.Store_Address : prev.Store_Address,
        Store_Latitude:
          map.Store_Latitude !== undefined ? map.Store_Latitude : prev.Store_Latitude,
        Store_Longitude:
          map.Store_Longitude !== undefined
            ? map.Store_Longitude
            : prev.Store_Longitude,
        Allowed_Radius_Meters:
          map.Allowed_Radius_Meters !== undefined && map.Allowed_Radius_Meters !== ''
            ? map.Allowed_Radius_Meters
            : prev.Allowed_Radius_Meters,
        Max_GPS_Accuracy_Meters:
          map.Max_GPS_Accuracy_Meters !== undefined && map.Max_GPS_Accuracy_Meters !== ''
            ? map.Max_GPS_Accuracy_Meters
            : prev.Max_GPS_Accuracy_Meters || '300',
        Office_QR_Secret:
          map.Office_QR_Secret !== undefined && map.Office_QR_Secret !== ''
            ? map.Office_QR_Secret
            : isAdmin
              ? prev.Office_QR_Secret
              : '',
        Office_QR_Allow_Static:
          map.Office_QR_Allow_Static !== undefined && map.Office_QR_Allow_Static !== ''
            ? map.Office_QR_Allow_Static
            : prev.Office_QR_Allow_Static || 'false',
        Telegram_Bot_Token:
          map.Telegram_Bot_Token !== undefined
            ? map.Telegram_Bot_Token
            : isAdmin
              ? prev.Telegram_Bot_Token
              : '',
        Telegram_Chat_ID:
          map.Telegram_Chat_ID !== undefined
            ? map.Telegram_Chat_ID
            : prev.Telegram_Chat_ID,
        Daily_Report_Enabled:
          map.Daily_Report_Enabled !== undefined && map.Daily_Report_Enabled !== ''
            ? map.Daily_Report_Enabled
            : prev.Daily_Report_Enabled || 'false',
        Daily_Report_Time:
          map.Daily_Report_Time !== undefined && map.Daily_Report_Time !== ''
            ? map.Daily_Report_Time
            : prev.Daily_Report_Time || '18:00',
        Daily_Report_Last_Sent_Date:
          map.Daily_Report_Last_Sent_Date !== undefined
            ? map.Daily_Report_Last_Sent_Date
            : prev.Daily_Report_Last_Sent_Date || '',
        Currency_Code:
          (map.Currency_Code as 'KHR' | 'USD') || prev.Currency_Code,
        Currency_Symbol:
          (map.Currency_Symbol as '៛' | '$') ||
          ((map.Currency_Code as 'KHR' | 'USD') === 'USD' ? '$' : prev.Currency_Symbol),
        Exchange_Rate:
          map.Exchange_Rate !== undefined && map.Exchange_Rate !== ''
            ? map.Exchange_Rate
            : prev.Exchange_Rate,
        Payslip_Approval_Hours:
          map.Payslip_Approval_Hours !== undefined && map.Payslip_Approval_Hours !== ''
            ? map.Payslip_Approval_Hours
            : prev.Payslip_Approval_Hours,
        Payslip_Unlock_Extra_Hours:
          map.Payslip_Unlock_Extra_Hours !== undefined && map.Payslip_Unlock_Extra_Hours !== ''
            ? map.Payslip_Unlock_Extra_Hours
            : prev.Payslip_Unlock_Extra_Hours,
        Accounting_Div_1_Name:
          map.Accounting_Div_1_Name !== undefined && map.Accounting_Div_1_Name.trim() !== ''
            ? map.Accounting_Div_1_Name.trim()
            : prev.Accounting_Div_1_Name || 'VK',
        Accounting_Div_2_Name:
          map.Accounting_Div_2_Name !== undefined && map.Accounting_Div_2_Name.trim() !== ''
            ? map.Accounting_Div_2_Name.trim()
            : prev.Accounting_Div_2_Name || 'VK អាវ',
        Accounting_Div_3_Name:
          map.Accounting_Div_3_Name !== undefined && map.Accounting_Div_3_Name.trim() !== ''
            ? map.Accounting_Div_3_Name.trim()
            : prev.Accounting_Div_3_Name || 'VK ឡាន',
        Accounting_Category_Sheet_Url:
          map.Accounting_Category_Sheet_Url !== undefined
            ? map.Accounting_Category_Sheet_Url.trim()
            : prev.Accounting_Category_Sheet_Url || '',
        Accounting_Telegram_Bot_Token:
          map.Accounting_Telegram_Bot_Token !== undefined
            ? map.Accounting_Telegram_Bot_Token
            : isAdmin
              ? prev.Accounting_Telegram_Bot_Token || ''
              : '',
        Accounting_Telegram_Chat_ID:
          map.Accounting_Telegram_Chat_ID !== undefined
            ? map.Accounting_Telegram_Chat_ID
            : prev.Accounting_Telegram_Chat_ID || '',
        Accounting_Daily_Report_Enabled:
          map.Accounting_Daily_Report_Enabled !== undefined &&
          map.Accounting_Daily_Report_Enabled !== ''
            ? map.Accounting_Daily_Report_Enabled
            : prev.Accounting_Daily_Report_Enabled || 'false',
        Accounting_Daily_Report_Time:
          map.Accounting_Daily_Report_Time !== undefined &&
          map.Accounting_Daily_Report_Time !== ''
            ? map.Accounting_Daily_Report_Time
            : prev.Accounting_Daily_Report_Time || '18:00',
        Accounting_Daily_Report_Last_Sent_Date:
          map.Accounting_Daily_Report_Last_Sent_Date !== undefined
            ? map.Accounting_Daily_Report_Last_Sent_Date
            : prev.Accounting_Daily_Report_Last_Sent_Date || '',
        Day_Off_Monthly_Quota:
          map.Day_Off_Monthly_Quota !== undefined && map.Day_Off_Monthly_Quota !== ''
            ? map.Day_Off_Monthly_Quota
            : prev.Day_Off_Monthly_Quota,
        Day_Off_Max_Concurrent:
          map.Day_Off_Max_Concurrent !== undefined && map.Day_Off_Max_Concurrent !== ''
            ? map.Day_Off_Max_Concurrent
            : prev.Day_Off_Max_Concurrent,
        Day_Off_Selection_Mode:
          map.Day_Off_Selection_Mode === 'open' ||
          map.Day_Off_Selection_Mode === 'closed' ||
          map.Day_Off_Selection_Mode === 'auto'
            ? map.Day_Off_Selection_Mode
            : prev.Day_Off_Selection_Mode || 'auto',
        Day_Off_Weekly_Defaults_Json:
          map.Day_Off_Weekly_Defaults_Json !== undefined
            ? map.Day_Off_Weekly_Defaults_Json
            : prev.Day_Off_Weekly_Defaults_Json,
        Day_Off_Overrides_Json:
          map.Day_Off_Overrides_Json !== undefined
            ? map.Day_Off_Overrides_Json
            : prev.Day_Off_Overrides_Json,
        Day_Off_Swaps_Json:
          map.Day_Off_Swaps_Json !== undefined
            ? map.Day_Off_Swaps_Json
            : prev.Day_Off_Swaps_Json,
        Day_Off_Monthly_Submissions_Json:
          map.Day_Off_Monthly_Submissions_Json !== undefined
            ? map.Day_Off_Monthly_Submissions_Json
            : prev.Day_Off_Monthly_Submissions_Json,
        User_Custom_Permissions_Json:
          map.User_Custom_Permissions_Json !== undefined
            ? map.User_Custom_Permissions_Json
            : prev.User_Custom_Permissions_Json || '{}',
        Shift_Schedule_Config_Json:
          map.Shift_Schedule_Config_Json !== undefined && map.Shift_Schedule_Config_Json !== ''
            ? map.Shift_Schedule_Config_Json
            : prev.Shift_Schedule_Config_Json ||
              JSON.stringify(DEFAULT_COMPANY_SHIFT_CONFIG),
        Employee_Shifts_Json:
          map.Employee_Shifts_Json !== undefined
            ? map.Employee_Shifts_Json
            : prev.Employee_Shifts_Json || '{}',
        Employee_Weekly_Schedules_Json:
          map.Employee_Weekly_Schedules_Json !== undefined
            ? map.Employee_Weekly_Schedules_Json
            : prev.Employee_Weekly_Schedules_Json || '{}',
        Attendance_Shift_Tags_Json:
          map.Attendance_Shift_Tags_Json !== undefined
            ? map.Attendance_Shift_Tags_Json
            : prev.Attendance_Shift_Tags_Json || '{}',
      };
      saveToStorage('settings', ctx.state.settings);
      ctx.hydrateEmployeesFromSettings();
      ctx.notify();
    }
  } catch (err) {
    console.warn('Supabase settings refresh warning:', err);
  }
  return { ...ctx.state.settings };
}
