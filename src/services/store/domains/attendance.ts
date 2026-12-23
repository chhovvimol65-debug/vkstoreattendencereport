import type { AttendanceRecord, Employee, ShiftId } from '../../../types';
import {
  calculateDistanceMeters,
  formatClockTime,
  generateUid,
  getDeviceLabel,
  getOrCreateDeviceId,
  getTodayDateString,
  requiresStrictAttendance,
} from '../../../utils/helpers';
import {
  evaluateFlexibleAttendanceValidity,
  evaluateShiftEarlyLeaveStatus,
  evaluateShiftLateStatus,
  formatClockString12h,
  formatTimeRange12h,
  getShiftLabel,
  normalizeShiftId,
  parseAttendanceShiftTagsMap,
  resolveActiveScannerShiftState,
  resolveEmployeeScheduleForDate,
} from '../../shifts';
import { supabase } from '../client';
import { asNullableStr, calculateWorkHours, isMissingColumnError, isMissingFunctionError } from '../helpers';
import type { StoreContext, SupabaseErrorLike, SupabaseRow } from '../internalTypes';
import { saveToStorage } from '../storage';
import { ATTENDANCE_SYNC_COLUMNS, mapSupabaseAttendanceRow } from './sync';

export function getAttendance(ctx: StoreContext): AttendanceRecord[] {
  return [...ctx.state.attendance];
}

export function getTodayAttendanceRecordsFor(
  ctx: StoreContext,
  empId: string
): AttendanceRecord[] {
  const todayStr = getTodayDateString();
  return ctx.state.attendance.filter((a) => a.emp_id === empId && a.date === todayStr);
}

export function getTodayAttendanceFor(
  ctx: StoreContext,
  empId: string
): AttendanceRecord | undefined {
  const todayRecords = getTodayAttendanceRecordsFor(ctx, empId);
  return todayRecords.find((a) => !a.check_out) || todayRecords[0];
}

export async function syncTodayAttendanceForEmployee(
  ctx: StoreContext,
  empId: string
): Promise<AttendanceRecord[]> {
  const todayStr = getTodayDateString();
  if (!empId) return [];
  try {
    let attRows: SupabaseRow[] | null = null;
    let attErr: SupabaseErrorLike = null;
    const rpcRes = await ctx.fetchScopedTableViaRpc({
      table: 'attendance',
      limit: 20,
      fromDate: todayStr,
      toDate: todayStr,
      filterId: empId,
    });
    if (rpcRes.usedRpc) {
      attRows = rpcRes.rows;
      attErr = rpcRes.error;
    } else {
      const buildQuery = (columns: string) =>
        supabase
          .from('attendance')
          .select(columns)
          .eq('emp_id', empId)
          .eq('date', todayStr);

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

      const mappedToday = attRows.map((a: SupabaseRow) =>
        mapSupabaseAttendanceRow(
          a,
          localByLogId,
          localByComposite,
          shiftTagsMap,
          shiftConfig,
          empMap
        )
      );

      const remaining = ctx.state.attendance.filter(
        (rec) => !(rec.emp_id === empId && rec.date === todayStr)
      );
      const mergedTodayByKey = new Map<string, AttendanceRecord>();
      for (const rec of mappedToday) {
        mergedTodayByKey.set(
          `${rec.emp_id}_${rec.date}_${normalizeShiftId(rec.shift_id) || 'shift1'}`,
          rec
        );
      }
      ctx.state.attendance = [...Array.from(mergedTodayByKey.values()), ...remaining].sort((a, b) =>
        (b.date || '').localeCompare(a.date || '')
      );
      saveToStorage('attendance', ctx.state.attendance);
      ctx.notify();
    }
  } catch (err) {
    console.warn('Supabase today attendance verification warning:', err);
  }
  return getTodayAttendanceRecordsFor(ctx, empId);
}

export function validateGpsAccuracyAndRadius(
  ctx: StoreContext,
  params: {
    actionLabel: 'Check-In' | 'Check-Out';
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number | null;
    distanceMeters?: number;
    withinRadius?: boolean;
    requireRealGps: boolean;
  }
): {
  verifiedDistance: number | null;
  verifiedAccuracy: number | null;
  verifiedWithinRadius: boolean;
  allowedRadius: number;
  maxAccuracyMeters: number;
} {
  const storeLat = Number.parseFloat(ctx.state.settings.Store_Latitude);
  const storeLng = Number.parseFloat(ctx.state.settings.Store_Longitude);
  const hasConfiguredStoreGps =
    ctx.state.settings.Store_Latitude.trim() !== '' &&
    ctx.state.settings.Store_Longitude.trim() !== '' &&
    Number.isFinite(storeLat) &&
    Number.isFinite(storeLng);

  if (!hasConfiguredStoreGps) {
    throw new Error(
      'មិនទាន់បានកំណត់កូអរដោនេ GPS ក្រុមហ៊ុននៅក្នុង Settings នៅឡើយទេ។ សូមទាក់ទង Admin ដើម្បីកំណត់ទីតាំងហាងជាមុនសិន។'
    );
  }

  const parsedRadius = Number.parseFloat(ctx.state.settings.Allowed_Radius_Meters);
  const allowedRadius =
    Number.isFinite(parsedRadius) && parsedRadius > 0 ? Math.round(parsedRadius) : 150;

  const parsedMaxAcc = Number.parseFloat(ctx.state.settings.Max_GPS_Accuracy_Meters || '300');
  const maxAccuracyMeters =
    Number.isFinite(parsedMaxAcc) && parsedMaxAcc > 0 ? Math.round(parsedMaxAcc) : 300;

  const verifiedAccuracy =
    params.accuracyMeters != null && Number.isFinite(params.accuracyMeters)
      ? Math.round(params.accuracyMeters)
      : null;

  if (params.requireRealGps && (params.latitude == null || params.longitude == null)) {
    throw new Error(
      `បុគ្គលិកត្រូវតែបើក GPS ពិតប្រាកដ និងស្ថិតក្នុងបរិវេណហាងទើបអាច ${params.actionLabel} បាន។`
    );
  }

  if (verifiedAccuracy === null) {
    throw new Error(
      `មិនអាចវាស់កម្រិតភាពត្រឹមត្រូវនៃសញ្ញា GPS បានទេ (តម្រូវ ≤ ${maxAccuracyMeters}m)។ សូមចុច "ចាប់ GPS ម្តងទៀត"។`
    );
  }

  if (verifiedAccuracy > maxAccuracyMeters) {
    throw new Error(
      `សញ្ញា GPS ខ្សោយពេក (±${verifiedAccuracy} ម៉ែត្រ · លើសកម្រិតកំណត់ ${maxAccuracyMeters} ម៉ែត្រ)។ សូមផ្លាស់ទីទៅទីវាលស្រឡះ រួចចុច "ចាប់ GPS ម្តងទៀត" មុនពេល ${params.actionLabel}។`
    );
  }

  let verifiedDistance = params.distanceMeters ?? null;
  let verifiedWithinRadius = Boolean(params.withinRadius);

  if (
    params.latitude != null &&
    params.longitude != null &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude)
  ) {
    verifiedDistance = calculateDistanceMeters(
      params.latitude,
      params.longitude,
      storeLat,
      storeLng
    );
    verifiedWithinRadius = verifiedDistance <= allowedRadius;
  }

  if (!verifiedWithinRadius) {
    if (verifiedDistance !== null) {
      throw new Error(
        `អ្នកស្ថិតនៅក្រៅកាំអនុញ្ញាតរបស់ក្រុមហ៊ុន (${verifiedDistance} ម៉ែត្រ > ${allowedRadius} ម៉ែត្រ)។ មិនអាច ${params.actionLabel} បានទេ។`
      );
    }
    throw new Error('សូមផ្ទៀងផ្ទាត់ទីតាំង GPS ឱ្យស្ថិតក្នុងបរិវេណក្រុមហ៊ុនជាមុនសិន។');
  }

  return {
    verifiedDistance,
    verifiedAccuracy,
    verifiedWithinRadius,
    allowedRadius,
    maxAccuracyMeters,
  };
}

export async function verifyOfficeQr(
  ctx: StoreContext,
  rawText: string
): Promise<{ matched: boolean; reason?: string }> {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      matched: false,
      reason: 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។',
    };
  }

  const actor = ctx.state.currentUser?.employee;
  const actorCred = ctx.getActorCredential();

  try {
    let data: unknown = null;
    let error: { code?: string; message?: string } | null = null;

    if (actor && actorCred) {
      const res = await supabase.rpc('verify_office_qr_secret', {
        p_actor_emp_id: actor.emp_id,
        p_actor_device_id: actorCred,
        p_qr_raw: trimmed,
      });
      data = res.data;
      error = res.error;
    } else {
      error = { code: 'NO_ACTOR', message: 'Not authenticated' };
    }

    if (!error && data && typeof (data as { matched?: unknown }).matched === 'boolean') {
      const res = data as { matched: boolean; reason?: string | null };
      if (res.matched) {
        ctx.state.verifiedQrPayloads.set(trimmed, Date.now());
      }
      return {
        matched: res.matched,
        reason: res.reason || undefined,
      };
    }
    if (error && !isMissingFunctionError(error) && error.code !== 'NO_ACTOR') {
      return {
        matched: false,
        reason: `មិនអាចផ្ទៀងផ្ទាត់ QR Code ជាមួយ Supabase បានទេ (${error.message})។`,
      };
    }
  } catch {
    // Fallback below when RPC is not yet deployed
  }

  const { verifyOfficeQrScanAsync } = await import('../../../utils/qr');
  const fallback = await verifyOfficeQrScanAsync(
    trimmed,
    ctx.state.settings.Office_QR_Secret || '',
    { allowStatic: ctx.state.settings.Office_QR_Allow_Static === 'true' }
  );
  if (fallback.matched) {
    ctx.state.verifiedQrPayloads.set(trimmed, Date.now());
  }
  return {
    matched: fallback.matched,
    reason: fallback.reason,
  };
}

export async function assertOfficeQrVerified(
  ctx: StoreContext,
  qrToken?: string
): Promise<void> {
  const trimmed = (qrToken || '').trim();
  if (!trimmed) {
    throw new Error('សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន។');
  }
  const verifiedAt = ctx.state.verifiedQrPayloads.get(trimmed);
  if (verifiedAt && Date.now() - verifiedAt <= 120_000) {
    ctx.state.verifiedQrPayloads.delete(trimmed);
    return;
  }
  if (ctx.state.settings.Office_QR_Secret) {
    const { verifyOfficeQrScanAsync } = await import('../../../utils/qr');
    const localCheck = await verifyOfficeQrScanAsync(
      trimmed,
      ctx.state.settings.Office_QR_Secret,
      { allowStatic: ctx.state.settings.Office_QR_Allow_Static === 'true' }
    );
    if (localCheck.matched) return;
    throw new Error(localCheck.reason || 'QR Code ការិយាល័យមិនត្រឹមត្រូវទេ។');
  }
  throw new Error('សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន ដើម្បីផ្ទៀងផ្ទាត់។');
}

export async function checkIn(
  ctx: StoreContext,
  params: {
    empId: string;
    shiftId?: ShiftId;
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number | null;
    distanceMeters?: number;
    withinRadius?: boolean;
    customTime?: string;
    qrToken?: string;
    simulationMode?: boolean;
  }
): Promise<AttendanceRecord> {
  const empIndex = ctx.state.employees.findIndex((e) => e.emp_id === params.empId);
  const emp = empIndex >= 0 ? ctx.state.employees[empIndex] : undefined;
  if (!emp) {
    throw new Error('រកមិនឃើញគណនីបុគ្គលិកទេ');
  }
  if ((emp.role || '').trim().toLowerCase() === 'admin') {
    throw new Error(
      'គណនី Admin ប្រើសម្រាប់គ្រប់គ្រងប្រព័ន្ធប៉ុណ្ណោះ — មិនតម្រូវឱ្យស្កេនវត្តមាន (Check-In / Check-Out) ទេ។'
    );
  }

  const todayStr = getTodayDateString();
  const todayRecords = getTodayAttendanceRecordsFor(ctx, params.empId);
  const empMode = ctx.getEmployeeShiftMode(emp.emp_id);
  const shiftConfig = ctx.getShiftConfig();
  const dayOffConfig = ctx.getDayOffConfig();
  const weeklySchedule = ctx.getEmployeeWeeklySchedule(emp.emp_id);
  const daySchedule = resolveEmployeeScheduleForDate({
    empId: emp.emp_id,
    dateStr: todayStr,
    empMode,
    shiftConfig,
    weeklySchedule,
    dayOffConfig,
  });
  const now = new Date();
  const shiftState = resolveActiveScannerShiftState({
    empMode,
    todayRecords,
    shiftConfig,
    now,
    scheduledShifts: daySchedule.shifts,
    isDayOff: daySchedule.isDayOff,
    dayOffReason: daySchedule.dayOffReason,
    flexibleConfig: daySchedule.flexibleConfig,
    graceMinutes: daySchedule.graceMinutes,
  });

  if (shiftState.activeOpenRecord) {
    const openLabel = getShiftLabel(
      shiftState.activeOpenShiftId,
      shiftConfig,
      daySchedule.shifts
    );
    throw new Error(
      `អ្នកមិនទាន់បាន Check-Out សម្រាប់${openLabel}នៅឡើយទេ។ សូម Check-Out ជាមុនសិន។`
    );
  }

  if (shiftState.isDayOff) {
    throw new Error(
      daySchedule.dayOffReason ||
        'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគរបស់អ្នក (Day Off) — មិនអាច Scan ចូលធ្វើការបានទេ។'
    );
  }

  if (shiftState.isDayComplete) {
    throw new Error(
      shiftState.hasAnyScannedToday
        ? 'អ្នកបាន Scan វត្តមានរួចរាល់សម្រាប់ថ្ងៃនេះហើយ — មិនអាច Scan បន្ថែមទៀតបានទេ។'
        : 'វេនធ្វើការសម្រាប់ថ្ងៃនេះបានផុតម៉ោងអស់ហើយ មិនអាច Scan ចូលបានទេ។'
    );
  }

  if (shiftState.isWaitingForNextShift && shiftState.nextWaitingSlot) {
    const nextSlot = shiftState.nextWaitingSlot;
    const openLabel = formatClockString12h(nextSlot.openAtTime || nextSlot.def.startTime);
    const missedFirst = shiftState.slots.find((s) => s.state === 'missed');
    if (missedFirst) {
      const endLabel = formatClockString12h(missedFirst.def.endTime);
      throw new Error(
        `${missedFirst.def.name} បានផុតម៉ោងចប់វេន (${endLabel}) ហើយ។ សូមរង់ចាំស្កេន${nextSlot.def.name} ចាប់ពីម៉ោង ${openLabel} តទៅ។`
      );
    }
    throw new Error(
      `មិនទាន់ដល់ម៉ោងបើកស្កេន${nextSlot.def.name} ទេ — សូមរង់ចាំដល់ម៉ោង ${openLabel}។`
    );
  }

  let targetShiftId: ShiftId;
  if (params.shiftId) {
    const requestedSlot = shiftState.slots.find((s) => s.shiftId === params.shiftId);
    if (!requestedSlot) {
      throw new Error('វេនដែលបានជ្រើសរើសមិនត្រឹមត្រូវនឹងកាលវិភាគរបស់អ្នកទេ។');
    }
    if (requestedSlot.state === 'missed') {
      const endText = ` (បិទត្រឹមម៉ោង ${formatClockString12h(requestedSlot.def.endTime)})`;
      throw new Error(
        `${requestedSlot.def.name} (${formatTimeRange12h(requestedSlot.def.startTime, requestedSlot.def.endTime)}) បានផុតម៉ោងចប់វេន${endText} ហើយ — មិនអាច Scan ចូលបានទេ។`
      );
    }
    if (requestedSlot.state === 'waiting') {
      const openText = formatClockString12h(
        requestedSlot.openAtTime || requestedSlot.def.startTime
      );
      throw new Error(
        `${requestedSlot.def.name} មិនទាន់បើកឱ្យ Scan ទេ — ប្រព័ន្ធនឹងបើកនៅម៉ោង ${openText}។`
      );
    }
    if (requestedSlot.state !== 'pending') {
      throw new Error(`អ្នកបាន Scan វត្តមានសម្រាប់${requestedSlot.def.name}ថ្ងៃនេះរួចរាល់ហើយ។`);
    }
    targetShiftId = params.shiftId;
  } else {
    targetShiftId = shiftState.recommendedShiftId || shiftState.slots[0]?.shiftId || 'shift1';
  }

  const targetShiftDef =
    daySchedule.isFlexibleShift && daySchedule.flexibleConfig
      ? {
          id: targetShiftId,
          name:
            todayRecords.length > 0
              ? `ម៉ោងបត់បែន · វគ្គ ${todayRecords.length + 1}`
              : 'ម៉ោងបត់បែន (Flex)',
          startTime: daySchedule.flexibleConfig.coreStartTime,
          endTime: daySchedule.flexibleConfig.coreEndTime,
        }
      : daySchedule.shifts.find((s) => s.id === targetShiftId) ||
        (targetShiftId === 'shift2' ? shiftConfig.shift2 : shiftConfig.shift1);

  ctx.validateDeviceForEmployee(emp);
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();

  if (!emp.bound_device_id && !emp.is_device_bound) {
    const boundEmp: Employee = {
      ...emp,
      bound_device_id: deviceId,
      bound_device_label: deviceLabel,
      device_bound_at: new Date().toISOString(),
      is_device_bound: true,
    };
    ctx.state.employees[empIndex] = boundEmp;
    saveToStorage('employees', ctx.state.employees);
    if (ctx.state.currentUser?.employee?.emp_id === boundEmp.emp_id) {
      ctx.persistSession({ ...ctx.state.currentUser, employee: boundEmp });
    }
    await ctx.syncEmployeeDeviceBindingToSupabase(boundEmp);
  }

  const isStrict = requiresStrictAttendance(emp.role);
  const requireOfficeQr = isStrict || !params.simulationMode;
  if (requireOfficeQr) {
    if (!params.qrToken) {
      throw new Error('សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន មុនពេលចុច Check-In។');
    }
    await assertOfficeQrVerified(ctx, params.qrToken);
  }

  const {
    verifiedDistance,
    verifiedAccuracy,
    verifiedWithinRadius,
    allowedRadius,
  } = validateGpsAccuracyAndRadius(ctx, {
    actionLabel: 'Check-In',
    latitude: params.latitude,
    longitude: params.longitude,
    accuracyMeters: params.accuracyMeters,
    distanceMeters: params.distanceMeters,
    withinRadius: params.withinRadius,
    requireRealGps: isStrict,
  });

  const timeStr = params.customTime
    ? formatClockString12h(params.customTime)
    : formatClockTime(now);

  const { isLate, minutesLate } =
    daySchedule.isFlexibleShift && todayRecords.length > 0
      ? { isLate: false, minutesLate: 0 }
      : evaluateShiftLateStatus({
          shiftDef: targetShiftDef,
          graceMinutes: daySchedule.graceMinutes,
          checkInDate: now,
          clockTimeStr: params.customTime,
        });

  const verificationMethod = params.qrToken ? 'QR_GPS' : 'ADMIN_TEST';

  const record: AttendanceRecord = {
    id: generateUid('ATT'),
    log_id: generateUid('LOG'),
    emp_id: params.empId,
    emp_name: emp.name || params.empId,
    date: todayStr,
    check_in: timeStr,
    check_out: null,
    work_hours: null,
    status: isLate ? 'Late' : 'Present',
    latitude: params.latitude ?? null,
    longitude: params.longitude ?? null,
    distance_meters: verifiedDistance,
    gps_accuracy_meters: verifiedAccuracy,
    within_radius: verifiedWithinRadius,
    device_id: deviceId,
    device_label: deviceLabel,
    check_in_photo: null,
    check_out_photo: null,
    verification_method: verificationMethod,
    shift_id: targetShiftId,
    shift_label: targetShiftDef.name,
    scheduled_start: targetShiftDef.startTime,
    scheduled_end: targetShiftDef.endTime,
    late_minutes: isLate ? minutesLate : 0,
  };

  const coreInsertPayload = {
    log_id: record.log_id,
    emp_id: params.empId,
    emp_name: record.emp_name,
    date: todayStr,
    check_in: timeStr,
    status: isLate ? 'Late' : 'Present',
    latitude: params.latitude ?? null,
    longitude: params.longitude ?? null,
    lat: params.latitude ?? null,
    lng: params.longitude ?? null,
    distance_meters: verifiedDistance,
    is_within_perimeter: verifiedWithinRadius,
    device_id: deviceId,
    device_label: deviceLabel,
  };
  const fullInsertPayload = {
    ...coreInsertPayload,
    gps_accuracy_meters: verifiedAccuracy,
    within_radius: verifiedWithinRadius,
    verification_method: verificationMethod,
    shift_id: targetShiftId,
    shift_label: targetShiftDef.name,
    scheduled_start: targetShiftDef.startTime,
    scheduled_end: targetShiftDef.endTime,
    late_minutes: isLate ? minutesLate : 0,
  };

  const actorEmp = ctx.state.currentUser?.employee;
  let persisted = false;
  let finalRecord: AttendanceRecord = record;
  if (actorEmp) {
    const rpcRes = await ctx.callPhase3Rpc('app_record_attendance', {
      p_actor_emp_id: actorEmp.emp_id,
      p_actor_device_id: ctx.getActorCredential(),
      p_mode: 'check_in',
      p_payload: params.qrToken
        ? { ...fullInsertPayload, qr_token: params.qrToken }
        : fullInsertPayload,
    });
    if (rpcRes.ok) {
      persisted = true;
      const srv = rpcRes.data?.record;
      if (srv && typeof srv === 'object') {
        const srvStatusRaw = String(srv.status || '').trim().toLowerCase();
        const srvStatus: AttendanceRecord['status'] =
          srvStatusRaw === 'late'
            ? 'Late'
            : srvStatusRaw === 'half day' || srvStatusRaw === 'half_day'
              ? 'Half Day'
              : srvStatusRaw === 'on leave' || srvStatusRaw === 'on_leave'
                ? 'On Leave'
                : srv.status
                  ? 'Present'
                  : finalRecord.status;
        finalRecord = {
          ...finalRecord,
          date: srv.date ? String(srv.date) : finalRecord.date,
          check_in: srv.check_in ? String(srv.check_in) : finalRecord.check_in,
          status: srvStatus,
          distance_meters:
            srv.distance_meters != null ? Number(srv.distance_meters) : finalRecord.distance_meters,
          within_radius:
            srv.within_radius !== undefined ? Boolean(srv.within_radius) : finalRecord.within_radius,
          gps_accuracy_meters:
            srv.gps_accuracy_meters != null
              ? Number(srv.gps_accuracy_meters)
              : finalRecord.gps_accuracy_meters,
          verification_method: srv.verification_method
            ? String(srv.verification_method)
            : finalRecord.verification_method,
          late_minutes:
            srv.late_minutes != null ? Number(srv.late_minutes) : finalRecord.late_minutes,
          scheduled_start:
            srv.scheduled_start !== undefined
              ? asNullableStr(srv.scheduled_start)
              : finalRecord.scheduled_start,
          scheduled_end:
            srv.scheduled_end !== undefined
              ? asNullableStr(srv.scheduled_end)
              : finalRecord.scheduled_end,
        };
      }
    } else if (!rpcRes.missingFn) {
      const detail = rpcRes.message || 'Unknown error';
      ctx.reportSupabaseWriteError('Check-In', detail);
      throw new Error(`បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [Check-In] ទៅ Supabase (${detail})។`);
    }
  }

  if (!persisted) {
    const fallbackRes = await ctx.insertRowResilient(
      'attendance',
      fullInsertPayload,
      coreInsertPayload
    );
    if (fallbackRes.error) {
      throw new Error(
        `បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [Check-In] ទៅ Supabase (${fallbackRes.error.message})។`
      );
    }
  }

  ctx.state.syncError = null;
  ctx.state.attendance = [finalRecord, ...ctx.state.attendance];
  saveToStorage('attendance', ctx.state.attendance);
  ctx.persistAttendanceShiftTag(finalRecord.log_id, targetShiftId);
  const finalMinutesLate = finalRecord.late_minutes ?? 0;
  const lateTag =
    finalRecord.status === 'Late' || finalMinutesLate > 0 ? ` · យឺត ${finalMinutesLate} នាទី` : '';
  ctx.addAudit(
    'CHECK_IN',
    params.empId,
    `Check-In (${targetShiftDef.name} ${formatTimeRange12h(targetShiftDef.startTime, targetShiftDef.endTime)}) នៅម៉ោង ${finalRecord.check_in}${lateTag} (ចម្ងាយ ${finalRecord.distance_meters ?? 0}m / ${allowedRadius}m · GPS ±${finalRecord.gps_accuracy_meters ?? 0}m · ${deviceLabel}${params.qrToken ? ' · QR Verified' : ''})`
  );
  ctx.notify();

  return finalRecord;
}

export async function checkOut(
  ctx: StoreContext,
  params: {
    empId: string;
    logId?: string;
    shiftId?: ShiftId;
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number | null;
    distanceMeters?: number;
    withinRadius?: boolean;
    customTime?: string;
    qrToken?: string;
    simulationMode?: boolean;
  }
): Promise<AttendanceRecord> {
  const empForCheck = ctx.state.employees.find((e) => e.emp_id === params.empId);
  if (empForCheck && (empForCheck.role || '').trim().toLowerCase() === 'admin') {
    throw new Error(
      'គណនី Admin ប្រើសម្រាប់គ្រប់គ្រងប្រព័ន្ធប៉ុណ្ណោះ — មិនតម្រូវឱ្យស្កេនវត្តមាន (Check-In / Check-Out) ទេ។'
    );
  }

  const todayStr = getTodayDateString();
  const recordIndex = ctx.state.attendance.findIndex((a) => {
    if (a.emp_id !== params.empId || a.date !== todayStr) return false;
    if (params.logId) return a.log_id === params.logId;
    if (params.shiftId) return !a.check_out && a.shift_id === params.shiftId;
    return !a.check_out;
  });

  if (recordIndex === -1) {
    const anyToday = ctx.state.attendance.some(
      (a) => a.emp_id === params.empId && a.date === todayStr
    );
    if (anyToday) {
      throw new Error('អ្នកបាន Check-Out សម្រាប់វេននេះរួចរាល់ហើយ');
    }
    throw new Error('មិនទាន់មានទិន្នន័យ Check-In នៅថ្ងៃនេះទេ');
  }

  const existing = ctx.state.attendance[recordIndex];
  if (existing.check_out) {
    throw new Error('អ្នកបាន Check-Out សម្រាប់វេននេះរួចរាល់ហើយ');
  }

  const emp = ctx.state.employees.find((e) => e.emp_id === params.empId);
  const isStrict = requiresStrictAttendance(emp?.role || 'Staff');
  const requireOfficeQr = isStrict || !params.simulationMode;
  if (emp) {
    ctx.validateDeviceForEmployee(emp);
  }
  if (requireOfficeQr) {
    if (!params.qrToken) {
      throw new Error('សូមស្កេន QR Code នៅការិយាល័យជាមុនសិន មុនពេលចុច Check-Out។');
    }
    await assertOfficeQrVerified(ctx, params.qrToken);
  }

  const {
    verifiedDistance,
    verifiedAccuracy,
    allowedRadius,
  } = validateGpsAccuracyAndRadius(ctx, {
    actionLabel: 'Check-Out',
    latitude: params.latitude,
    longitude: params.longitude,
    accuracyMeters: params.accuracyMeters,
    distanceMeters: params.distanceMeters,
    withinRadius: params.withinRadius,
    requireRealGps: isStrict,
  });

  const now = new Date();
  const timeStr = params.customTime
    ? formatClockString12h(params.customTime)
    : formatClockTime(now);

  const hours = calculateWorkHours(existing.check_in, timeStr);
  const verificationMethod = params.qrToken
    ? 'QR_GPS'
    : existing.verification_method || 'ADMIN_TEST';

  const shiftConfig = ctx.getShiftConfig();
  const dayOffConfig = ctx.getDayOffConfig();
  const weeklySchedule = ctx.getEmployeeWeeklySchedule(params.empId);
  const empMode = ctx.getEmployeeShiftMode(params.empId);
  const daySchedule = resolveEmployeeScheduleForDate({
    empId: params.empId,
    dateStr: existing.date || todayStr,
    empMode,
    shiftConfig,
    weeklySchedule,
    dayOffConfig,
  });
  let finalStatus: AttendanceRecord['status'] = existing.status;
  let finalEarlyLeaveMinutes = 0;
  let flexValidityAuditNote = '';

  if (daySchedule.isFlexibleShift && daySchedule.flexibleConfig) {
    const targetDate = existing.date || todayStr;
    const closingRecordDraft: AttendanceRecord = {
      ...existing,
      check_out: timeStr,
      work_hours: hours,
    };
    const sameDayRecords = ctx.state.attendance
      .filter((a) => a.emp_id === params.empId && a.date === targetDate)
      .map((a) => (a.log_id === existing.log_id ? closingRecordDraft : a));

    const flexEval = evaluateFlexibleAttendanceValidity({
      records: sameDayRecords,
      flexibleConfig: daySchedule.flexibleConfig,
      graceMinutes: daySchedule.graceMinutes,
      now,
      includeOpenSession: false,
    });
    finalStatus = flexEval.recommendedStatus;
    finalEarlyLeaveMinutes = flexEval.coreEarlyLeaveMinutes;
    flexValidityAuditNote = ` · ${flexEval.validityReasonKh}`;
  } else {
    const matchedShiftDef =
      existing.scheduled_start && existing.scheduled_end
        ? {
            startTime: existing.scheduled_start,
            endTime: existing.scheduled_end,
          }
        : daySchedule.shifts.find((s) => s.id === existing.shift_id) ||
          (existing.shift_id === 'shift2' ? shiftConfig.shift2 : shiftConfig.shift1);

    const { isEarlyLeave, earlyLeaveMinutes } = evaluateShiftEarlyLeaveStatus({
      shiftDef: matchedShiftDef,
      checkOutDate: now,
      clockTimeStr: params.customTime,
    });
    finalEarlyLeaveMinutes = isEarlyLeave ? earlyLeaveMinutes : 0;
  }

  const updated: AttendanceRecord = {
    ...existing,
    check_out: timeStr,
    work_hours: hours,
    status: finalStatus,
    gps_accuracy_meters: verifiedAccuracy,
    verification_method: verificationMethod,
    early_leave_minutes: finalEarlyLeaveMinutes,
  };

  const coreCheckoutPayload = {
    check_out: timeStr,
    work_hours: hours,
    status: finalStatus,
  };
  const fullCheckoutPayload = {
    ...coreCheckoutPayload,
    gps_accuracy_meters: verifiedAccuracy,
    verification_method: verificationMethod,
    early_leave_minutes: finalEarlyLeaveMinutes,
  };

  const actorEmp = ctx.state.currentUser?.employee;
  let persisted = false;
  let finalUpdated: AttendanceRecord = updated;
  if (actorEmp) {
    const rpcRes = await ctx.callPhase3Rpc('app_record_attendance', {
      p_actor_emp_id: actorEmp.emp_id,
      p_actor_device_id: ctx.getActorCredential(),
      p_mode: 'check_out',
      p_payload: {
        ...fullCheckoutPayload,
        log_id: existing.log_id,
        emp_id: params.empId,
        date: todayStr,
        latitude: params.latitude ?? null,
        longitude: params.longitude ?? null,
        distance_meters: verifiedDistance,
        within_radius: true,
        ...(params.qrToken ? { qr_token: params.qrToken } : {}),
      },
    });
    if (rpcRes.ok) {
      persisted = true;
      const srv = rpcRes.data?.record;
      if (srv && typeof srv === 'object') {
        const srvStatusRaw = String(srv.status || '').trim().toLowerCase();
        const srvStatus: AttendanceRecord['status'] =
          srvStatusRaw === 'late'
            ? 'Late'
            : srvStatusRaw === 'half day' || srvStatusRaw === 'half_day'
              ? 'Half Day'
              : srvStatusRaw === 'on leave' || srvStatusRaw === 'on_leave'
                ? 'On Leave'
                : srv.status
                  ? 'Present'
                  : finalUpdated.status;
        finalUpdated = {
          ...finalUpdated,
          check_out: srv.check_out ? String(srv.check_out) : finalUpdated.check_out,
          work_hours: srv.work_hours != null ? Number(srv.work_hours) : finalUpdated.work_hours,
          status: srvStatus,
          distance_meters:
            srv.distance_meters != null ? Number(srv.distance_meters) : finalUpdated.distance_meters,
          within_radius:
            srv.within_radius !== undefined ? Boolean(srv.within_radius) : finalUpdated.within_radius,
          gps_accuracy_meters:
            srv.gps_accuracy_meters != null
              ? Number(srv.gps_accuracy_meters)
              : finalUpdated.gps_accuracy_meters,
          verification_method: srv.verification_method
            ? String(srv.verification_method)
            : finalUpdated.verification_method,
          early_leave_minutes:
            srv.early_leave_minutes != null
              ? Number(srv.early_leave_minutes)
              : finalUpdated.early_leave_minutes,
        };
      }
    } else if (!rpcRes.missingFn) {
      const detail = rpcRes.message || 'Unknown error';
      ctx.reportSupabaseWriteError('Check-Out', detail);
      throw new Error(`បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [Check-Out] ទៅ Supabase (${detail})។`);
    }
  }

  if (!persisted) {
    const byLog = await ctx.updateRowResilient(
      'attendance',
      { log_id: existing.log_id },
      fullCheckoutPayload,
      coreCheckoutPayload
    );
    if (byLog.error) {
      throw new Error(
        `បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [Check-Out] ទៅ Supabase (${byLog.error.message})។`
      );
    }
    if (
      Array.isArray(byLog.data) &&
      byLog.data.length === 0 &&
      getTodayAttendanceRecordsFor(ctx, params.empId).length <= 1
    ) {
      const byDate = await ctx.updateRowResilient(
        'attendance',
        { emp_id: params.empId, date: todayStr },
        fullCheckoutPayload,
        coreCheckoutPayload
      );
      if (byDate.error) {
        throw new Error(
          `បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [Check-Out] ទៅ Supabase (${byDate.error.message})។`
        );
      }
    }
  }

  ctx.state.syncError = null;
  ctx.state.attendance[recordIndex] = finalUpdated;
  saveToStorage('attendance', ctx.state.attendance);
  const shiftTagText = existing.shift_label ? ` (${existing.shift_label})` : '';
  const finalEarly = finalUpdated.early_leave_minutes ?? 0;
  const earlyTag = finalEarly > 0 ? ` · ចេញមុន ${finalEarly} នាទី` : '';
  ctx.addAudit(
    'CHECK_OUT',
    params.empId,
    `Check-Out${shiftTagText} នៅម៉ោង ${finalUpdated.check_out} (${finalUpdated.work_hours ?? hours} ម៉ោង${earlyTag}${flexValidityAuditNote} · ចម្ងាយ ${finalUpdated.distance_meters ?? verifiedDistance ?? 0}m / ${allowedRadius}m · GPS ±${finalUpdated.gps_accuracy_meters ?? 0}m${params.qrToken ? ' · QR Verified' : ''})`
  );
  ctx.notify();

  return finalUpdated;
}
