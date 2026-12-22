import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COMPANY_SHIFT_CONFIG,
  DEFAULT_FLEXIBLE_SHIFT_CONFIG,
  WEEKDAY_DEFINITIONS,
  computeFlexibleDailyCreditWeight,
  computeShiftDurationMinutes,
  createDefaultWeeklyScheduleForEmployee,
  evaluateFlexibleAttendanceValidity,
  evaluateRecordInOutStatuses,
  evaluateShiftEarlyLeaveStatus,
  evaluateShiftLateStatus,
  formatClockString12h,
  formatDateTime12h,
  formatDurationHHMM,
  formatEmployeeWeeklyScheduleSummary,
  formatFlexibleShiftSummary,
  formatShiftModeSummary,
  formatTimeHHMM12h,
  formatTimeRange12h,
  getAllowedShiftsForMode,
  getDefaultShiftName,
  getLegacyShiftDefinitionsForMode,
  getShiftLabel,
  getShiftOrdinal,
  getShiftWeightPerScan,
  getShortShiftTag,
  getWeekdayKeyForIsoDate,
  getWeekdayKeyFromDayNum,
  isFlexibleShiftSchedule,
  minutesToTimeHHMM,
  normalizeEmployeeShiftMode,
  normalizeShiftId,
  normalizeTimeHHMM,
  parseAttendanceShiftTagsMap,
  parseClockTimeToMinutes,
  parseCompanyShiftConfig,
  parseEmployeeShiftsMap,
  parseEmployeeWeeklySchedulesMap,
  resolveActiveScannerShiftState,
  resolveEmployeeScheduleForDate,
  resolveEmployeeShiftMode,
  sanitizeDaySchedule,
  sanitizeEmployeeWeeklySchedule,
  sanitizeFlexibleShiftConfig,
  sanitizeShiftConfig,
  summarizeWeeklySchedule,
  timeHHMMToMinutes,
  validateDayShiftsOverlap,
} from '../src/services/shifts.ts';
import type { AttendanceRecord, SystemSettings } from '../src/types/index.ts';

function makeAttendance(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: 'att-1',
    log_id: 'LOG-1',
    emp_id: 'EMP01',
    emp_name: 'Sokha',
    date: '2026-04-06',
    check_in: '08:00 AM',
    check_out: '05:00 PM',
    work_hours: 8,
    status: 'Present',
    ...overrides,
  };
}

test('Group A: weekday, shift ID, ordinal, label, and short tag helpers', () => {
  assert.equal(WEEKDAY_DEFINITIONS.length, 7);
  assert.equal(getWeekdayKeyFromDayNum(0), 'sun');
  assert.equal(getWeekdayKeyFromDayNum(1), 'mon');
  assert.equal(getWeekdayKeyFromDayNum(99), 'mon');
  assert.equal(getWeekdayKeyForIsoDate('2026-04-06'), 'mon');
  assert.equal(getWeekdayKeyForIsoDate('2026-04-05'), 'sun');

  assert.equal(normalizeShiftId(' SHIFT2 '), 'shift2');
  assert.equal(normalizeShiftId('shift0'), null);
  assert.equal(normalizeShiftId(null), null);
  assert.equal(getShiftOrdinal('shift3'), 3);
  assert.equal(getShiftOrdinal('invalid'), 99);
  assert.equal(getDefaultShiftName(0), 'វេនទី ១');
  assert.equal(getDefaultShiftName(11), 'វេនទី 12');

  assert.equal(getShiftLabel('shift1', DEFAULT_COMPANY_SHIFT_CONFIG), 'វេនទី ១');
  assert.equal(getShiftLabel('shift2', DEFAULT_COMPANY_SHIFT_CONFIG), 'វេនទី ២');
  assert.equal(
    getShiftLabel('shift3', DEFAULT_COMPANY_SHIFT_CONFIG, [
      { id: 'shift3', name: 'វេនយប់', startTime: '22:00', endTime: '06:00' },
    ]),
    'វេនយប់'
  );
  assert.equal(getShortShiftTag('shift1'), 'វ១');
  assert.equal(getShortShiftTag(null), 'វ១');
  assert.equal(getShortShiftTag('shift11'), 'វ11');
});

test('Group B: time parsing, formatting, 12h/24h conversion, and overnight durations', () => {
  assert.equal(normalizeTimeHHMM('8:05', '09:00'), '08:05');
  assert.equal(normalizeTimeHHMM('25:99', '09:00'), '09:00');
  assert.equal(timeHHMMToMinutes('13:30'), 810);
  assert.equal(timeHHMMToMinutes('bad'), 480);

  assert.equal(minutesToTimeHHMM(-30), '23:30');
  assert.equal(minutesToTimeHHMM(1500), '01:00');

  assert.equal(formatTimeHHMM12h('00:05'), '12:05 AM');
  assert.equal(formatTimeHHMM12h('13:45'), '01:45 PM');
  assert.equal(formatTimeRange12h('08:00', '17:00'), '08:00 AM–05:00 PM');

  assert.equal(formatClockString12h(null), '—');
  assert.equal(formatClockString12h('-'), '—');
  assert.equal(formatClockString12h('14:05:09'), '02:05:09 PM');
  assert.equal(formatClockString12h('12:00 AM'), '12:00 AM');
  assert.equal(formatClockString12h('bad-time'), 'bad-time');

  // Phnom Penh UTC+7 boundary: 2026-04-06T17:30:00Z is 2026-04-07 00:30 AM in Asia/Phnom_Penh
  assert.equal(
    formatDateTime12h('2026-04-06T17:30:00.000Z', { timeZone: 'Asia/Phnom_Penh' }),
    '07/04/2026 12:30 AM'
  );
  assert.equal(formatDateTime12h('not-a-date'), 'not-a-date');

  assert.equal(computeShiftDurationMinutes('08:00', '12:00'), 240);
  assert.equal(computeShiftDurationMinutes('22:00', '06:00'), 480);
  assert.equal(computeShiftDurationMinutes('08:00', '08:00'), 0);

  assert.equal(parseClockTimeToMinutes('08:15 AM'), 495);
  assert.equal(parseClockTimeToMinutes('08:15 PM'), 1215);
  assert.equal(parseClockTimeToMinutes('12:00 AM'), 0);
  assert.equal(parseClockTimeToMinutes('25:00'), null);
  assert.equal(parseClockTimeToMinutes(undefined), null);

  assert.equal(formatDurationHHMM(75), '01:15');
  assert.equal(formatDurationHHMM(-10), '00:00');
});

test('Group C: shift configs, weekly schedules, overlap validation, and flexible summaries', () => {
  const sanitizedCfg = sanitizeShiftConfig({
    graceMinutes: 999,
    checkInCutoffMinutes: -5,
    nextShiftOpenBeforeMinutes: 45,
    shift1: { id: 'shift1', name: '  Morning ', startTime: '7:30', endTime: 'bad' },
  });
  assert.equal(sanitizedCfg.graceMinutes, 120);
  assert.equal(sanitizedCfg.checkInCutoffMinutes, 0);
  assert.equal(sanitizedCfg.nextShiftOpenBeforeMinutes, 45);
  assert.equal(sanitizedCfg.shift1.startTime, '07:30');
  assert.equal(sanitizedCfg.shift1.endTime, DEFAULT_COMPANY_SHIFT_CONFIG.shift1.endTime);

  const sanitizedFlex = sanitizeFlexibleShiftConfig({
    enabled: true,
    requiredHoursPerDay: 99,
    coreStartTime: 'bad',
    coreEndTime: '16:00',
  });
  assert.equal(sanitizedFlex.requiredHoursPerDay, 16);
  assert.equal(sanitizedFlex.coreStartTime, DEFAULT_FLEXIBLE_SHIFT_CONFIG.coreStartTime);
  assert.equal(sanitizedFlex.coreEndTime, '16:00');

  assert.deepEqual(parseCompanyShiftConfig({ Shift_Schedule_Config_Json: '{broken' }), DEFAULT_COMPANY_SHIFT_CONFIG);

  assert.equal(normalizeEmployeeShiftMode('both'), 'both');
  assert.equal(normalizeEmployeeShiftMode('shift3'), null);
  assert.deepEqual(
    parseEmployeeShiftsMap({ Employee_Shifts_Json: '{"EMP01":"both","EMP02":"bad"}' }),
    { EMP01: 'both' }
  );
  assert.deepEqual(parseEmployeeShiftsMap({ Employee_Shifts_Json: '[]' }), {});

  const dayOff = sanitizeDaySchedule({ isWorkingDay: false, shifts: [] });
  assert.equal(dayOff.isWorkingDay, false);
  const dayWork = sanitizeDaySchedule({ isWorkingDay: true, shifts: [] });
  assert.equal(dayWork.shifts.length, 1);

  const defWeek = createDefaultWeeklyScheduleForEmployee('EMP01', 'both', DEFAULT_COMPANY_SHIFT_CONFIG, 0);
  assert.equal(defWeek.days.sun.isWorkingDay, false);
  assert.equal(defWeek.days.mon.isWorkingDay, true);
  assert.equal(defWeek.days.mon.shifts.length, 2);

  const sanitizedWeek = sanitizeEmployeeWeeklySchedule(
    {
      enabled: true,
      flexibleShift: { enabled: true, requiredHoursPerDay: 8, coreStartTime: '10:00', coreEndTime: '15:00' },
      days: defWeek.days,
    },
    'EMP01'
  );
  // Note: flexibleShift.enabled forces enabled=false for standard weekly mode
  assert.equal(sanitizedWeek.enabled, false);
  assert.equal(isFlexibleShiftSchedule(sanitizedWeek), true);
  assert.ok(formatFlexibleShiftSummary(sanitizedWeek).includes('8h/ថ្ងៃ'));
  assert.ok(formatEmployeeWeeklyScheduleSummary(sanitizedWeek).includes('ម៉ោងបត់បែន'));

  const parsedWeeks = parseEmployeeWeeklySchedulesMap({
    Employee_Weekly_Schedules_Json: JSON.stringify({ EMP01: defWeek, BAD: 'x' }),
  } as Partial<SystemSettings>);
  assert.ok(parsedWeeks.EMP01);
  assert.equal(parsedWeeks.BAD, undefined);

  assert.equal(
    validateDayShiftsOverlap([
      { id: 'shift1', name: 'A', startTime: '08:00', endTime: '12:00' },
      { id: 'shift2', name: 'B', startTime: '11:30', endTime: '15:00' },
    ]),
    'A និង B មានម៉ោងត្រួតគ្នា។'
  );
  assert.equal(
    validateDayShiftsOverlap([
      { id: 'shift1', name: 'A', startTime: '08:00', endTime: '08:00' },
    ]),
    'A: ម៉ោងចូល និងម៉ោងចេញមិនអាចដូចគ្នាទេ។'
  );
  assert.equal(
    validateDayShiftsOverlap([
      { id: 'shift1', name: 'A', startTime: '08:00', endTime: '12:00' },
      { id: 'shift2', name: 'B', startTime: '13:00', endTime: '17:00' },
    ]),
    null
  );

  const summary = summarizeWeeklySchedule(defWeek);
  assert.equal(summary.workingDaysCount, 6);
  assert.equal(summary.offDaysCount, 1);
  assert.equal(summary.totalShiftsCount, 12);
  assert.equal(summary.totalHoursPerWeek, 48);

  assert.deepEqual(
    parseAttendanceShiftTagsMap({ Attendance_Shift_Tags_Json: '{"L1":"SHIFT2","L2":"bad"}' }),
    { L1: 'shift2' }
  );
  assert.equal(resolveEmployeeShiftMode({ emp_id: 'E1', shift_assignment: 'both' }), 'both');
  assert.equal(resolveEmployeeShiftMode('E2', { E2: 'shift2' }), 'shift2');
  assert.equal(resolveEmployeeShiftMode(null), 'shift1');

  assert.deepEqual(getAllowedShiftsForMode('both'), ['shift1', 'shift2']);
  assert.equal(getLegacyShiftDefinitionsForMode('shift2').length, 1);
  assert.equal(getShiftWeightPerScan('both'), 0.5);
  assert.equal(getShiftWeightPerScan(3), 0.3333);
  assert.ok(formatShiftModeSummary('both').includes('២ វេន'));
});

test('Group D: schedule resolution, overnight late/early, cutoff, flex evaluation, and record timing', () => {
  // 1. Fixed vs Weekly vs Flexible schedule resolution with DayOff override
  const fixedWork = resolveEmployeeScheduleForDate({
    empId: 'EMP01',
    dateStr: '2026-04-06',
    empMode: 'both',
    dayOffConfig: {
      monthlyQuotaDays: 4,
      maxConcurrentOff: 2,
      selectionMode: 'auto',
      weeklyDefaults: { EMP01: 0 }, // Sunday off
      overrides: [{ emp_id: 'EMP01', date: '2026-04-06', mode: 'off', note: 'Holiday' }],
    },
  });
  assert.equal(fixedWork.isDayOff, true);
  assert.equal(fixedWork.dayOffSource, 'dayoff_override');

  const weekly = createDefaultWeeklyScheduleForEmployee('EMP02', 'shift1', DEFAULT_COMPANY_SHIFT_CONFIG, 0);
  weekly.enabled = true;
  const resWeeklySun = resolveEmployeeScheduleForDate({
    empId: 'EMP02',
    dateStr: '2026-04-05', // Sunday
    weeklySchedule: weekly,
  });
  assert.equal(resWeeklySun.scheduleMode, 'weekly');
  assert.equal(resWeeklySun.isDayOff, true);
  assert.equal(resWeeklySun.dayOffSource, 'weekly_schedule');

  // 2. Overnight shift late & early leave
  const overnightShift = { id: 'shift1', name: 'Night', startTime: '22:00', endTime: '06:00' };
  assert.deepEqual(
    evaluateShiftLateStatus({ shiftDef: overnightShift, graceMinutes: 5, clockTimeStr: '22:10' }),
    { isLate: true, minutesLate: 10 }
  );
  // Check-in after midnight (00:30 AM for 22:00 overnight shift => 150m late)
  assert.deepEqual(
    evaluateShiftLateStatus({ shiftDef: overnightShift, graceMinutes: 5, clockTimeStr: '00:30 AM' }),
    { isLate: true, minutesLate: 150 }
  );
  // Early leave at 05:30 AM before 06:00 end => 30m early
  assert.deepEqual(
    evaluateShiftEarlyLeaveStatus({ shiftDef: overnightShift, clockTimeStr: '05:30 AM' }),
    { isEarlyLeave: true, earlyLeaveMinutes: 30 }
  );

  // 3. Multi-shift scanner state + late warning (scan allowed until shift endTime)
  const multiMidday = resolveActiveScannerShiftState({
    empMode: 'both',
    todayRecords: [],
    shiftConfig: DEFAULT_COMPANY_SHIFT_CONFIG,
    now: new Date(2026, 3, 6, 10, 0, 0), // 10:00 AM -> shift1 (08:00-12:00, warning cutoff 09:00) still pending & scannable, shift2 (13:00) waiting
  });
  assert.equal(multiMidday.slots[0].state, 'pending');
  assert.equal(multiMidday.slots[0].isPastWarningCutoff, true);
  assert.equal(multiMidday.slots[0].lockReason, undefined);
  assert.equal(multiMidday.slots[1].state, 'waiting');
  assert.equal(multiMidday.isWaitingForNextShift, false);

  const multiAfterShift1End = resolveActiveScannerShiftState({
    empMode: 'both',
    todayRecords: [],
    shiftConfig: DEFAULT_COMPANY_SHIFT_CONFIG,
    now: new Date(2026, 3, 6, 12, 5, 0), // 12:05 PM -> shift1 ended at 12:00 -> missed ('ended'); shift2 opens at 12:30 -> waiting
  });
  assert.equal(multiAfterShift1End.slots[0].state, 'missed');
  assert.equal(multiAfterShift1End.slots[0].lockReason, 'ended');
  assert.equal(multiAfterShift1End.slots[1].state, 'waiting');
  assert.equal(multiAfterShift1End.isWaitingForNextShift, true);

  // 4. Flexible shift validity & credit weight
  const flexOk = evaluateFlexibleAttendanceValidity({
    records: [makeAttendance({ check_in: '09:00 AM', check_out: '05:00 PM' })],
    flexibleConfig: {
      enabled: true,
      requiredHoursPerDay: 8,
      coreStartTime: '10:00',
      coreEndTime: '15:00',
    },
    graceMinutes: 5,
    includeOpenSession: false,
  });
  assert.equal(flexOk.isValidAttendance, true);
  assert.equal(flexOk.creditWeight, 1);
  assert.equal(flexOk.recommendedStatus, 'Present');

  const flexShort = evaluateFlexibleAttendanceValidity({
    records: [makeAttendance({ check_in: '10:00 AM', check_out: '02:00 PM' })], // 4h of 8h
    flexibleConfig: DEFAULT_FLEXIBLE_SHIFT_CONFIG,
    includeOpenSession: false,
  });
  assert.equal(flexShort.creditWeight, 0.5);
  assert.equal(flexShort.recommendedStatus, 'Half Day');

  const multiWeight = computeFlexibleDailyCreditWeight({
    records: [
      makeAttendance({ shift_id: 'shift1', status: 'Present' }),
      makeAttendance({ id: 'att-2', log_id: 'LOG-2', shift_id: 'shift2', status: 'Half Day' }),
    ],
    expectedShiftsCount: 2,
  });
  assert.equal(multiWeight.weight, 0.75);
  assert.equal(multiWeight.orderedRecords.length, 2);

  // 5. evaluateRecordInOutStatuses for DAY-OFF and normal late+overtime
  const dayOffStatus = evaluateRecordInOutStatuses({
    record: makeAttendance({ log_id: 'DAY-OFF', status: 'Present' }),
  });
  assert.equal(dayOffStatus.checkInStatus.kind, 'dayoff');

  const normalEval = evaluateRecordInOutStatuses({
    record: makeAttendance({
      scheduled_start: '08:00',
      scheduled_end: '12:00',
      check_in: '08:15 AM',
      check_out: '12:30 PM',
      status: 'Late',
      late_minutes: 15,
    }),
  });
  assert.equal(normalEval.checkInStatus.kind, 'late');
  assert.equal(normalEval.checkInStatus.minutes, 15);
  assert.equal(normalEval.checkOutStatus.kind, 'overtime');
  assert.equal(normalEval.checkOutStatus.minutes, 30);
});
