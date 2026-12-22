import type {
  AttendanceRecord,
  CompanyShiftConfig,
  DailyShiftSlot,
  DayOffScheduleConfig,
  Employee,
  EmployeeDaySchedule,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  FlexibleShiftConfig,
  ShiftId,
  SystemSettings,
  WeekdayKey,
  WorkShiftDefinition,
} from '../types/index.ts';
import { resolveEmployeeDayOffStatus } from './dayOff.ts';

export const DEFAULT_FLEXIBLE_SHIFT_CONFIG: FlexibleShiftConfig = {
  enabled: false,
  requiredHoursPerDay: 8,
  coreStartTime: '10:00',
  coreEndTime: '15:00',
  allowSplitSessions: false,
};

export const DEFAULT_COMPANY_SHIFT_CONFIG: CompanyShiftConfig = {
  shift1: {
    id: 'shift1',
    name: 'វេនទី ១',
    startTime: '08:00',
    endTime: '12:00',
  },
  shift2: {
    id: 'shift2',
    name: 'វេនទី ២',
    startTime: '13:00',
    endTime: '17:00',
  },
  graceMinutes: 5,
  checkInCutoffMinutes: 60,
  nextShiftOpenBeforeMinutes: 30,
};

export const WEEKDAY_DEFINITIONS: Array<{
  key: WeekdayKey;
  weekdayNum: number; // matches Date.getUTCDay(): 0 = Sun ... 6 = Sat
  shortEn: string;
  labelEn: string;
  labelKh: string;
}> = [
  { key: 'mon', weekdayNum: 1, shortEn: 'Mon', labelEn: 'Monday', labelKh: 'ថ្ងៃចន្ទ' },
  { key: 'tue', weekdayNum: 2, shortEn: 'Tue', labelEn: 'Tuesday', labelKh: 'ថ្ងៃអង្គារ' },
  { key: 'wed', weekdayNum: 3, shortEn: 'Wed', labelEn: 'Wednesday', labelKh: 'ថ្ងៃពុធ' },
  { key: 'thu', weekdayNum: 4, shortEn: 'Thu', labelEn: 'Thursday', labelKh: 'ថ្ងៃព្រហស្បតិ៍' },
  { key: 'fri', weekdayNum: 5, shortEn: 'Fri', labelEn: 'Friday', labelKh: 'ថ្ងៃសុក្រ' },
  { key: 'sat', weekdayNum: 6, shortEn: 'Sat', labelEn: 'Saturday', labelKh: 'ថ្ងៃសៅរ៍' },
  { key: 'sun', weekdayNum: 0, shortEn: 'Sun', labelEn: 'Sunday', labelKh: 'ថ្ងៃអាទិត្យ' },
];

export function getWeekdayKeyFromDayNum(dayNum: number): WeekdayKey {
  const found = WEEKDAY_DEFINITIONS.find((d) => d.weekdayNum === dayNum);
  return found ? found.key : 'mon';
}

export function getWeekdayKeyForIsoDate(dateStr: string): WeekdayKey {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) return getWeekdayKeyFromDayNum(new Date().getDay());
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return getWeekdayKeyFromDayNum(d.getUTCDay());
}

export function normalizeShiftId(raw: unknown): ShiftId | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (/^shift[1-9]\d*$/.test(s)) return s;
  return null;
}

export function getShiftOrdinal(shiftId?: string | null): number {
  const m = /^shift(\d+)$/i.exec(String(shiftId || '').trim());
  return m ? Number.parseInt(m[1], 10) : 99;
}

export function getDefaultShiftName(index: number): string {
  const khNums = ['១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩', '១០'];
  const label = khNums[index] ?? String(index + 1);
  return `វេនទី ${label}`;
}

export function normalizeTimeHHMM(raw: unknown, fallback: string): string {
  const s = String(raw ?? '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!match) return fallback;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function timeHHMMToMinutes(hhmm: string): number {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec((hhmm || '').trim());
  if (!match) return 8 * 60;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function minutesToTimeHHMM(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTimeHHMM12h(hhmm: string): string {
  const mins = timeHHMMToMinutes(hhmm);
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatTimeRange12h(startTime: string, endTime: string): string {
  return `${formatTimeHHMM12h(startTime)}–${formatTimeHHMM12h(endTime)}`;
}

export function formatClockString12h(
  clockStr?: string | null,
  fallback: string = '—'
): string {
  const raw = String(clockStr ?? '').trim();
  if (!raw || raw === '—' || raw === '-') return fallback;
  const match = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return raw;
  let hours = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  const hasSeconds = Boolean(match[3]);
  const secs = hasSeconds ? Number.parseInt(match[3], 10) : 0;
  const periodIn = match[4]?.toUpperCase();
  if (periodIn === 'PM' && hours < 12) hours += 12;
  if (periodIn === 'AM' && hours === 12) hours = 0;
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(mins) ||
    !Number.isFinite(secs) ||
    hours < 0 ||
    hours > 23 ||
    mins < 0 ||
    mins > 59 ||
    secs < 0 ||
    secs > 59
  ) {
    return raw;
  }
  const periodOut = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const hh = String(h12).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  if (hasSeconds) {
    const ss = String(secs).padStart(2, '0');
    return `${hh}:${mm}:${ss} ${periodOut}`;
  }
  return `${hh}:${mm} ${periodOut}`;
}

export function formatDateTime12h(
  dateInput: Date | string,
  options?: { includeSeconds?: boolean; timeZone?: string }
): string {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (Number.isNaN(d.getTime())) return String(dateInput);
    const parts = new Intl.DateTimeFormat('en-US', {
      ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      ...(options?.includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
    }).formatToParts(d);

    const getPart = (type: Intl.DateTimeFormatPartTypes): string =>
      parts.find((p) => p.type === type)?.value || '';

    const day = getPart('day').padStart(2, '0');
    const month = getPart('month').padStart(2, '0');
    const year = getPart('year');
    const hour = getPart('hour').padStart(2, '0');
    const minute = getPart('minute').padStart(2, '0');
    const second = options?.includeSeconds ? `:${getPart('second').padStart(2, '0')}` : '';
    const dayPeriod = (getPart('dayPeriod') || 'AM').toUpperCase();

    return `${day}/${month}/${year} ${hour}:${minute}${second} ${dayPeriod}`;
  } catch {
    return String(dateInput);
  }
}

export function computeShiftDurationMinutes(startTime: string, endTime: string): number {
  const start = timeHHMMToMinutes(startTime);
  const end = timeHHMMToMinutes(endTime);
  if (end === start) return 0;
  return end > start ? end - start : 24 * 60 - start + end;
}

export function parseClockTimeToMinutes(clockStr?: string | null): number | null {
  if (!clockStr) return null;
  const m = clockStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hours = Number.parseInt(m[1], 10);
  const mins = Number.parseInt(m[2], 10);
  const period = m[4]?.toUpperCase();
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return hours * 60 + mins;
}

export function sanitizeShiftConfig(input?: Partial<CompanyShiftConfig> | null): CompanyShiftConfig {
  const def = DEFAULT_COMPANY_SHIFT_CONFIG;
  const s1 = input?.shift1;
  const s2 = input?.shift2;
  const graceRaw = Number(input?.graceMinutes);
  const graceMinutes = Number.isFinite(graceRaw)
    ? Math.max(0, Math.min(120, Math.round(graceRaw)))
    : def.graceMinutes;

  const cutoffRaw = Number(input?.checkInCutoffMinutes);
  const checkInCutoffMinutes = Number.isFinite(cutoffRaw)
    ? Math.max(0, Math.min(480, Math.round(cutoffRaw)))
    : (def.checkInCutoffMinutes ?? 60);

  const openBeforeRaw = Number(input?.nextShiftOpenBeforeMinutes);
  const nextShiftOpenBeforeMinutes = Number.isFinite(openBeforeRaw)
    ? Math.max(0, Math.min(180, Math.round(openBeforeRaw)))
    : (def.nextShiftOpenBeforeMinutes ?? 30);

  return {
    shift1: {
      id: 'shift1',
      name: String(s1?.name || def.shift1.name).trim() || def.shift1.name,
      startTime: normalizeTimeHHMM(s1?.startTime, def.shift1.startTime),
      endTime: normalizeTimeHHMM(s1?.endTime, def.shift1.endTime),
    },
    shift2: {
      id: 'shift2',
      name: String(s2?.name || def.shift2.name).trim() || def.shift2.name,
      startTime: normalizeTimeHHMM(s2?.startTime, def.shift2.startTime),
      endTime: normalizeTimeHHMM(s2?.endTime, def.shift2.endTime),
    },
    graceMinutes,
    checkInCutoffMinutes,
    nextShiftOpenBeforeMinutes,
  };
}

export function sanitizeFlexibleShiftConfig(
  raw?: Partial<FlexibleShiftConfig> | null
): FlexibleShiftConfig {
  const def = DEFAULT_FLEXIBLE_SHIFT_CONFIG;
  const rawHours = Number(raw?.requiredHoursPerDay);
  const requiredHoursPerDay = Number.isFinite(rawHours)
    ? Math.max(1, Math.min(16, Math.round(rawHours * 4) / 4))
    : def.requiredHoursPerDay;

  return {
    enabled: Boolean(raw?.enabled),
    requiredHoursPerDay,
    coreStartTime: normalizeTimeHHMM(raw?.coreStartTime, def.coreStartTime),
    coreEndTime: normalizeTimeHHMM(raw?.coreEndTime, def.coreEndTime),
    allowSplitSessions: Boolean(raw?.allowSplitSessions),
  };
}

export function parseCompanyShiftConfig(settings?: Partial<SystemSettings> | null): CompanyShiftConfig {
  const raw = settings?.Shift_Schedule_Config_Json;
  if (!raw || typeof raw !== 'string') return { ...DEFAULT_COMPANY_SHIFT_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<CompanyShiftConfig>;
    return sanitizeShiftConfig(parsed);
  } catch {
    return { ...DEFAULT_COMPANY_SHIFT_CONFIG };
  }
}

export function normalizeEmployeeShiftMode(raw: unknown): EmployeeShiftMode | null {
  if (raw === 'shift1' || raw === 'shift2' || raw === 'both') return raw;
  return null;
}

export function parseEmployeeShiftsMap(
  settings?: Partial<SystemSettings> | null
): Record<string, EmployeeShiftMode> {
  const raw = settings?.Employee_Shifts_Json;
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, EmployeeShiftMode> = {};
    for (const [empId, val] of Object.entries(parsed)) {
      const normalized = normalizeEmployeeShiftMode(val);
      if (empId && normalized) {
        out[empId] = normalized;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function sanitizeDaySchedule(
  rawDay?: Partial<EmployeeDaySchedule> | null,
  fallbackShifts?: DailyShiftSlot[]
): EmployeeDaySchedule {
  const isWorkingDay = Boolean(rawDay?.isWorkingDay);
  const rawShifts = Array.isArray(rawDay?.shifts) ? rawDay.shifts : [];
  const sanitizedShifts: DailyShiftSlot[] = rawShifts
    .filter((s): s is DailyShiftSlot => Boolean(s && typeof s === 'object'))
    .map((s, idx) => ({
      id: `shift${idx + 1}`,
      name: String(s.name || getDefaultShiftName(idx)).trim() || getDefaultShiftName(idx),
      startTime: normalizeTimeHHMM(s.startTime, '08:00'),
      endTime: normalizeTimeHHMM(s.endTime, '17:00'),
    }));

  if (!isWorkingDay) {
    return {
      isWorkingDay: false,
      shifts: sanitizedShifts,
    };
  }

  return {
    isWorkingDay: true,
    shifts:
      sanitizedShifts.length > 0
        ? sanitizedShifts
        : fallbackShifts && fallbackShifts.length > 0
          ? fallbackShifts.map((s, idx) => ({ ...s, id: `shift${idx + 1}` }))
          : [{ id: 'shift1', name: getDefaultShiftName(0), startTime: '08:00', endTime: '17:00' }],
  };
}

export function createDefaultWeeklyScheduleForEmployee(
  empId: string,
  empMode: EmployeeShiftMode = 'shift1',
  companyConfig: CompanyShiftConfig = DEFAULT_COMPANY_SHIFT_CONFIG,
  weeklyOffDayNum: number | null = null
): EmployeeWeeklySchedule {
  const baseShifts: DailyShiftSlot[] =
    empMode === 'both'
      ? [
          {
            id: 'shift1',
            name: companyConfig.shift1.name,
            startTime: companyConfig.shift1.startTime,
            endTime: companyConfig.shift1.endTime,
          },
          {
            id: 'shift2',
            name: companyConfig.shift2.name,
            startTime: companyConfig.shift2.startTime,
            endTime: companyConfig.shift2.endTime,
          },
        ]
      : empMode === 'shift2'
        ? [
            {
              id: 'shift1',
              name: companyConfig.shift2.name,
              startTime: companyConfig.shift2.startTime,
              endTime: companyConfig.shift2.endTime,
            },
          ]
        : [
            {
              id: 'shift1',
              name: companyConfig.shift1.name,
              startTime: companyConfig.shift1.startTime,
              endTime: companyConfig.shift1.endTime,
            },
          ];

  const days = {} as Record<WeekdayKey, EmployeeDaySchedule>;
  for (const wd of WEEKDAY_DEFINITIONS) {
    const isOff = weeklyOffDayNum !== null && wd.weekdayNum === weeklyOffDayNum;
    days[wd.key] = {
      isWorkingDay: !isOff,
      shifts: baseShifts.map((s, idx) => ({ ...s, id: `shift${idx + 1}` })),
    };
  }

  return {
    emp_id: empId,
    enabled: false,
    graceMinutes: companyConfig.graceMinutes,
    days,
  };
}

export function sanitizeEmployeeWeeklySchedule(
  raw: Partial<EmployeeWeeklySchedule> | null | undefined,
  empId: string,
  fallbackConfig: CompanyShiftConfig = DEFAULT_COMPANY_SHIFT_CONFIG
): EmployeeWeeklySchedule {
  const base = createDefaultWeeklyScheduleForEmployee(empId, 'shift1', fallbackConfig);
  const days = {} as Record<WeekdayKey, EmployeeDaySchedule>;

  for (const wd of WEEKDAY_DEFINITIONS) {
    const rawDay = raw?.days?.[wd.key];
    days[wd.key] = rawDay ? sanitizeDaySchedule(rawDay) : base.days[wd.key];
  }

  const graceRaw = Number(raw?.graceMinutes);
  const graceMinutes =
    raw?.graceMinutes !== undefined && Number.isFinite(graceRaw)
      ? Math.max(0, Math.min(120, Math.round(graceRaw)))
      : fallbackConfig.graceMinutes;

  const flexibleShift = raw?.flexibleShift
    ? sanitizeFlexibleShiftConfig(raw.flexibleShift)
    : undefined;
  const isFlexible = Boolean(flexibleShift?.enabled);

  return {
    emp_id: empId,
    enabled: isFlexible ? false : raw?.enabled !== false,
    graceMinutes,
    ...(flexibleShift ? { flexibleShift } : {}),
    days,
    updated_at: raw?.updated_at,
    updated_by: raw?.updated_by,
  };
}

export function parseEmployeeWeeklySchedulesMap(
  settings?: Partial<SystemSettings> | Record<string, string> | null
): Record<string, EmployeeWeeklySchedule> {
  const raw = settings?.Employee_Weekly_Schedules_Json;
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const fallbackConfig = parseCompanyShiftConfig(settings as Partial<SystemSettings>);
    const out: Record<string, EmployeeWeeklySchedule> = {};
    for (const [empId, val] of Object.entries(parsed)) {
      if (!empId || !val || typeof val !== 'object') continue;
      out[empId] = sanitizeEmployeeWeeklySchedule(
        val as Partial<EmployeeWeeklySchedule>,
        empId,
        fallbackConfig
      );
    }
    return out;
  } catch {
    return {};
  }
}

export function validateDayShiftsOverlap(shifts: DailyShiftSlot[]): string | null {
  if (shifts.length === 0) return null;
  for (let i = 0; i < shifts.length; i++) {
    const s = shifts[i];
    if (timeHHMMToMinutes(s.startTime) === timeHHMMToMinutes(s.endTime)) {
      return `${s.name}: ម៉ោងចូល និងម៉ោងចេញមិនអាចដូចគ្នាទេ។`;
    }
  }

  const intervals = shifts.map((s) => {
    const start = timeHHMMToMinutes(s.startTime);
    let end = timeHHMMToMinutes(s.endTime);
    if (end <= start) end += 24 * 60;
    return { name: s.name, start, end };
  });

  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      return `${sorted[i - 1].name} និង ${sorted[i].name} មានម៉ោងត្រួតគ្នា។`;
    }
  }
  return null;
}

export function summarizeWeeklySchedule(schedule?: EmployeeWeeklySchedule | null): {
  workingDaysCount: number;
  offDaysCount: number;
  totalShiftsCount: number;
  totalHoursPerWeek: number;
  workingDayLabels: string[];
} {
  if (!schedule) {
    return {
      workingDaysCount: 0,
      offDaysCount: 7,
      totalShiftsCount: 0,
      totalHoursPerWeek: 0,
      workingDayLabels: [],
    };
  }
  let workingDaysCount = 0;
  let totalShiftsCount = 0;
  let totalMinutes = 0;
  const workingDayLabels: string[] = [];

  for (const wd of WEEKDAY_DEFINITIONS) {
    const day = schedule.days[wd.key];
    if (day?.isWorkingDay && day.shifts.length > 0) {
      workingDaysCount += 1;
      workingDayLabels.push(wd.shortEn);
      totalShiftsCount += day.shifts.length;
      for (const s of day.shifts) {
        totalMinutes += computeShiftDurationMinutes(s.startTime, s.endTime);
      }
    }
  }

  return {
    workingDaysCount,
    offDaysCount: 7 - workingDaysCount,
    totalShiftsCount,
    totalHoursPerWeek: Number((totalMinutes / 60).toFixed(1)),
    workingDayLabels,
  };
}

export function isFlexibleShiftSchedule(
  schedule?: EmployeeWeeklySchedule | null
): boolean {
  return Boolean(schedule?.flexibleShift?.enabled);
}

export function formatFlexibleShiftSummary(
  schedule?: EmployeeWeeklySchedule | null
): string {
  if (!schedule?.flexibleShift?.enabled) return '';
  const flex = sanitizeFlexibleShiftConfig(schedule.flexibleShift);
  const workingLabels = WEEKDAY_DEFINITIONS.filter(
    (wd) => schedule.days?.[wd.key]?.isWorkingDay
  ).map((wd) => wd.shortEn);
  const dayText =
    workingLabels.length === 0
      ? 'Day Off ទាំង ៧ ថ្ងៃ'
      : `${workingLabels.join(', ')} (${workingLabels.length}d/សប្តាហ៍)`;
  return `ម៉ោងបត់បែន · ${flex.requiredHoursPerDay}h/ថ្ងៃ (Core ${formatTimeRange12h(flex.coreStartTime, flex.coreEndTime)}) · ${dayText}`;
}

export function formatEmployeeWeeklyScheduleSummary(
  schedule?: EmployeeWeeklySchedule | null
): string {
  if (!schedule) return '';
  if (schedule.flexibleShift?.enabled) {
    return formatFlexibleShiftSummary(schedule);
  }
  if (!schedule.enabled) return '';
  const stats = summarizeWeeklySchedule(schedule);
  if (stats.workingDaysCount === 0) {
    return 'កាលវិភាគផ្ទាល់ · Day Off ទាំង ៧ ថ្ងៃ';
  }
  return `កាលវិភាគផ្ទាល់ · ${stats.workingDayLabels.join(', ')} (${stats.totalShiftsCount} Shifts · ${stats.totalHoursPerWeek}h/សប្តាហ៍)`;
}

export function parseAttendanceShiftTagsMap(
  settings?: Partial<SystemSettings> | null
): Record<string, ShiftId> {
  const raw = settings?.Attendance_Shift_Tags_Json;
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, ShiftId> = {};
    for (const [logId, val] of Object.entries(parsed)) {
      const normalized = normalizeShiftId(val);
      if (logId && normalized) {
        out[logId] = normalized;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function resolveEmployeeShiftMode(
  empOrId: Pick<Employee, 'emp_id' | 'shift_assignment'> | string | null | undefined,
  settingsOrMap?: Partial<SystemSettings> | Record<string, EmployeeShiftMode> | null
): EmployeeShiftMode {
  if (!empOrId) return 'shift1';
  if (typeof empOrId !== 'string' && empOrId.shift_assignment) {
    const direct = normalizeEmployeeShiftMode(empOrId.shift_assignment);
    if (direct) return direct;
  }
  const empId = typeof empOrId === 'string' ? empOrId : empOrId.emp_id;
  if (!empId) return 'shift1';

  if (settingsOrMap) {
    if ('Shift_Schedule_Config_Json' in settingsOrMap || 'Employee_Shifts_Json' in settingsOrMap) {
      const map = parseEmployeeShiftsMap(settingsOrMap as Partial<SystemSettings>);
      return map[empId] || 'shift1';
    }
    const directMap = settingsOrMap as Record<string, EmployeeShiftMode>;
    const found = normalizeEmployeeShiftMode(directMap[empId]);
    if (found) return found;
  }

  return 'shift1';
}

export function getAllowedShiftsForMode(mode: EmployeeShiftMode): ShiftId[] {
  if (mode === 'both') return ['shift1', 'shift2'];
  if (mode === 'shift2') return ['shift2'];
  return ['shift1'];
}

export function getLegacyShiftDefinitionsForMode(
  mode: EmployeeShiftMode,
  config: CompanyShiftConfig = DEFAULT_COMPANY_SHIFT_CONFIG
): DailyShiftSlot[] {
  if (mode === 'both') return [config.shift1, config.shift2];
  if (mode === 'shift2') return [config.shift2];
  return [config.shift1];
}

export function getShiftWeightPerScan(modeOrCount: EmployeeShiftMode | number): number {
  if (typeof modeOrCount === 'number') {
    const count = Math.max(1, Math.round(modeOrCount));
    return Number((1 / count).toFixed(4));
  }
  return modeOrCount === 'both' ? 0.5 : 1;
}

export function getShiftLabel(
  shiftId?: ShiftId | null,
  config: CompanyShiftConfig = DEFAULT_COMPANY_SHIFT_CONFIG,
  customShifts?: DailyShiftSlot[]
): string {
  if (customShifts && customShifts.length > 0 && shiftId) {
    const found = customShifts.find((s) => s.id === shiftId);
    if (found) return found.name;
  }
  if (shiftId === 'shift2') return config.shift2.name;
  if (shiftId === 'shift1' || !shiftId) return config.shift1.name;
  const ord = getShiftOrdinal(shiftId);
  return ord < 99 ? getDefaultShiftName(ord - 1) : String(shiftId);
}

export function getShortShiftTag(shiftId?: ShiftId | null): string {
  const ord = getShiftOrdinal(shiftId);
  if (ord === 99) return 'វ១';
  const khNums = ['១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩', '១០'];
  return `វ${khNums[ord - 1] ?? ord}`;
}

export function formatShiftModeSummary(
  mode: EmployeeShiftMode,
  config: CompanyShiftConfig = DEFAULT_COMPANY_SHIFT_CONFIG,
  weeklySchedule?: EmployeeWeeklySchedule | null
): string {
  if (weeklySchedule?.flexibleShift?.enabled) {
    return formatFlexibleShiftSummary(weeklySchedule);
  }
  if (weeklySchedule?.enabled) {
    return formatEmployeeWeeklyScheduleSummary(weeklySchedule);
  }
  if (mode === 'both') {
    return `២ វេន · ${formatTimeRange12h(config.shift1.startTime, config.shift1.endTime)} & ${formatTimeRange12h(config.shift2.startTime, config.shift2.endTime)}`;
  }
  if (mode === 'shift2') {
    return `${config.shift2.name} · ${formatTimeRange12h(config.shift2.startTime, config.shift2.endTime)}`;
  }
  return `${config.shift1.name} · ${formatTimeRange12h(config.shift1.startTime, config.shift1.endTime)}`;
}

export interface ResolvedEmployeeDateSchedule {
  empId: string;
  dateStr: string;
  weekdayKey: WeekdayKey;
  scheduleMode: 'fixed' | 'weekly' | 'flexible';
  isCustomWeeklySchedule: boolean;
  isFlexibleShift: boolean;
  flexibleConfig?: FlexibleShiftConfig;
  isWorkingDay: boolean;
  isDayOff: boolean;
  dayOffSource: 'weekly_schedule' | 'dayoff_override' | 'dayoff_weekly' | 'none';
  dayOffReason?: string;
  shifts: DailyShiftSlot[];
  graceMinutes: number;
}

export function resolveEmployeeScheduleForDate(params: {
  empId: string;
  dateStr: string;
  empMode?: EmployeeShiftMode;
  shiftConfig?: CompanyShiftConfig;
  weeklySchedule?: EmployeeWeeklySchedule | null;
  weeklySchedulesMap?: Record<string, EmployeeWeeklySchedule>;
  dayOffConfig?: DayOffScheduleConfig;
}): ResolvedEmployeeDateSchedule {
  const { empId, dateStr } = params;
  const config = params.shiftConfig || DEFAULT_COMPANY_SHIFT_CONFIG;
  const empMode = params.empMode || 'shift1';
  const weekdayKey = getWeekdayKeyForIsoDate(dateStr);
  const customSchedule =
    params.weeklySchedule ?? (empId ? params.weeklySchedulesMap?.[empId] : undefined);

  const override = params.dayOffConfig?.overrides?.find(
    (o) => o.emp_id === empId && o.date === dateStr
  );

  if (customSchedule?.flexibleShift?.enabled) {
    const flexCfg = sanitizeFlexibleShiftConfig(customSchedule.flexibleShift);
    const graceMinutes =
      customSchedule.graceMinutes !== undefined
        ? customSchedule.graceMinutes
        : config.graceMinutes;
    const dayCfg = customSchedule.days[weekdayKey];
    const flexSlot: DailyShiftSlot = {
      id: 'shift1',
      name: 'ម៉ោងបត់បែន (Flex)',
      startTime: flexCfg.coreStartTime,
      endTime: flexCfg.coreEndTime,
    };

    if (override?.mode === 'off') {
      return {
        empId,
        dateStr,
        weekdayKey,
        scheduleMode: 'flexible',
        isCustomWeeklySchedule: false,
        isFlexibleShift: true,
        flexibleConfig: flexCfg,
        isWorkingDay: false,
        isDayOff: true,
        dayOffSource: 'dayoff_override',
        dayOffReason: override.note || 'Admin កំណត់ឈប់សម្រាកសម្រាប់ថ្ងៃនេះ',
        shifts: [],
        graceMinutes,
      };
    }

    if (override?.mode === 'work' || dayCfg?.isWorkingDay) {
      return {
        empId,
        dateStr,
        weekdayKey,
        scheduleMode: 'flexible',
        isCustomWeeklySchedule: false,
        isFlexibleShift: true,
        flexibleConfig: flexCfg,
        isWorkingDay: true,
        isDayOff: false,
        dayOffSource: 'none',
        shifts: [flexSlot],
        graceMinutes,
      };
    }

    const wdInfo = WEEKDAY_DEFINITIONS.find((w) => w.key === weekdayKey);
    return {
      empId,
      dateStr,
      weekdayKey,
      scheduleMode: 'flexible',
      isCustomWeeklySchedule: false,
      isFlexibleShift: true,
      flexibleConfig: flexCfg,
      isWorkingDay: false,
      isDayOff: true,
      dayOffSource: 'weekly_schedule',
      dayOffReason: `${wdInfo?.labelKh || weekdayKey} ជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគម៉ោងបត់បែន`,
      shifts: [],
      graceMinutes,
    };
  }

  if (customSchedule?.enabled) {
    const graceMinutes =
      customSchedule.graceMinutes !== undefined
        ? customSchedule.graceMinutes
        : config.graceMinutes;
    const dayCfg = customSchedule.days[weekdayKey];

    if (override?.mode === 'off') {
      return {
        empId,
        dateStr,
        weekdayKey,
        scheduleMode: 'weekly',
        isCustomWeeklySchedule: true,
        isFlexibleShift: false,
        isWorkingDay: false,
        isDayOff: true,
        dayOffSource: 'dayoff_override',
        dayOffReason: override.note || 'Admin កំណត់ឈប់សម្រាកសម្រាប់ថ្ងៃនេះ',
        shifts: [],
        graceMinutes,
      };
    }

    if (override?.mode === 'work') {
      let shifts = dayCfg?.shifts?.length ? dayCfg.shifts : [];
      if (shifts.length === 0) {
        const firstWorkingDay = WEEKDAY_DEFINITIONS.map(
          (wd) => customSchedule.days[wd.key]
        ).find((d) => d?.isWorkingDay && d.shifts.length > 0);
        shifts = firstWorkingDay?.shifts?.length
          ? firstWorkingDay.shifts
          : getLegacyShiftDefinitionsForMode(empMode, config);
      }
      return {
        empId,
        dateStr,
        weekdayKey,
        scheduleMode: 'weekly',
        isCustomWeeklySchedule: true,
        isFlexibleShift: false,
        isWorkingDay: true,
        isDayOff: false,
        dayOffSource: 'none',
        shifts,
        graceMinutes,
      };
    }

    if (!dayCfg || !dayCfg.isWorkingDay || dayCfg.shifts.length === 0) {
      const wdInfo = WEEKDAY_DEFINITIONS.find((w) => w.key === weekdayKey);
      return {
        empId,
        dateStr,
        weekdayKey,
        scheduleMode: 'weekly',
        isCustomWeeklySchedule: true,
        isFlexibleShift: false,
        isWorkingDay: false,
        isDayOff: true,
        dayOffSource: 'weekly_schedule',
        dayOffReason: `${wdInfo?.labelKh || weekdayKey} ជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគប្រចាំសប្តាហ៍`,
        shifts: [],
        graceMinutes,
      };
    }

    return {
      empId,
      dateStr,
      weekdayKey,
      scheduleMode: 'weekly',
      isCustomWeeklySchedule: true,
      isFlexibleShift: false,
      isWorkingDay: true,
      isDayOff: false,
      dayOffSource: 'none',
      shifts: dayCfg.shifts,
      graceMinutes,
    };
  }

  // Legacy path when no custom weekly schedule is configured for this employee
  const dayOffStatus = params.dayOffConfig
    ? resolveEmployeeDayOffStatus(empId, dateStr, params.dayOffConfig)
    : { isDayOff: false, source: 'none' as const };

  if (dayOffStatus.isDayOff) {
    return {
      empId,
      dateStr,
      weekdayKey,
      scheduleMode: 'fixed',
      isCustomWeeklySchedule: false,
      isFlexibleShift: false,
      isWorkingDay: false,
      isDayOff: true,
      dayOffSource: dayOffStatus.source === 'override' ? 'dayoff_override' : 'dayoff_weekly',
      dayOffReason: 'ថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍ (Day Off)',
      shifts: [],
      graceMinutes: config.graceMinutes,
    };
  }

  return {
    empId,
    dateStr,
    weekdayKey,
    scheduleMode: 'fixed',
    isCustomWeeklySchedule: false,
    isFlexibleShift: false,
    isWorkingDay: true,
    isDayOff: false,
    dayOffSource: 'none',
    shifts: getLegacyShiftDefinitionsForMode(empMode, config),
    graceMinutes: config.graceMinutes,
  };
}

export function evaluateShiftLateStatus(params: {
  shiftDef: WorkShiftDefinition;
  graceMinutes: number;
  checkInDate?: Date;
  clockTimeStr?: string;
}): { isLate: boolean; minutesLate: number } {
  const startMin = timeHHMMToMinutes(params.shiftDef.startTime);
  const endMin = timeHHMMToMinutes(params.shiftDef.endTime);

  let nowMin: number | null = null;
  if (params.clockTimeStr) {
    nowMin = parseClockTimeToMinutes(params.clockTimeStr);
  }
  if (nowMin === null) {
    const d = params.checkInDate ?? new Date();
    nowMin = d.getHours() * 60 + d.getMinutes();
  }

  const grace = Math.max(0, Number(params.graceMinutes) || 0);
  const isOvernight = endMin <= startMin;
  let deltaMinutes: number;
  if (isOvernight) {
    const adjustedNow = nowMin < startMin - 180 ? nowMin + 24 * 60 : nowMin;
    deltaMinutes = adjustedNow - startMin;
  } else {
    deltaMinutes = nowMin - startMin;
  }

  const minutesLate = Math.max(0, deltaMinutes);
  return {
    isLate: deltaMinutes > grace,
    minutesLate,
  };
}

export function evaluateShiftEarlyLeaveStatus(params: {
  shiftDef: Pick<WorkShiftDefinition, 'startTime' | 'endTime'>;
  checkOutDate?: Date;
  clockTimeStr?: string;
}): { isEarlyLeave: boolean; earlyLeaveMinutes: number } {
  const startMin = timeHHMMToMinutes(params.shiftDef.startTime);
  const endMin = timeHHMMToMinutes(params.shiftDef.endTime);

  let nowMin: number | null = null;
  if (params.clockTimeStr) {
    nowMin = parseClockTimeToMinutes(params.clockTimeStr);
  }
  if (nowMin === null) {
    const d = params.checkOutDate ?? new Date();
    nowMin = d.getHours() * 60 + d.getMinutes();
  }

  const isOvernight = endMin <= startMin;
  let remainingMinutes: number;
  if (isOvernight) {
    const adjustedEnd = endMin + 24 * 60;
    const adjustedNow = nowMin < startMin - 180 ? nowMin + 24 * 60 : nowMin;
    remainingMinutes = adjustedEnd - adjustedNow;
  } else {
    remainingMinutes = endMin - nowMin;
  }

  const earlyLeaveMinutes = Math.max(0, remainingMinutes);
  return {
    isEarlyLeave: earlyLeaveMinutes > 0,
    earlyLeaveMinutes,
  };
}

export interface ScannerShiftSlot {
  shiftId: ShiftId;
  def: WorkShiftDefinition;
  record?: AttendanceRecord;
  state: 'pending' | 'waiting' | 'checked_in' | 'completed' | 'missed';
  weightEarned: number;
  openAtTime?: string;
  cutoffTime?: string;
  warningCutoffTime?: string;
  isPastWarningCutoff?: boolean;
  minutesUntilOpen?: number;
  lockReason?: 'cutoff' | 'ended' | 'waiting';
}

export interface ResolvedScannerShiftState {
  empMode: EmployeeShiftMode;
  slots: ScannerShiftSlot[];
  activeOpenRecord?: AttendanceRecord;
  activeOpenShiftId?: ShiftId;
  recommendedShiftId: ShiftId | null;
  nextWaitingSlot?: ScannerShiftSlot;
  isWaitingForNextShift: boolean;
  isDayComplete: boolean;
  isDayOff: boolean;
  dayOffReason?: string;
  hasAnyScannedToday: boolean;
  allAssignedCompleted: boolean;
  completedShiftsCount: number;
  missedSlotsCount: number;
  requiredShiftsCount: number;
  totalEarnedDayWeight: number;
}

export interface FlexibleAttendanceEvaluation {
  requiredHoursPerDay: number;
  requiredMinutes: number;
  coreStartTime: string;
  coreEndTime: string;
  graceMinutes: number;
  closedWorkedMinutes: number;
  workedMinutes: number;
  workedHours: number;
  remainingMinutes: number;
  completionPercent: number;
  metDuration: boolean;
  metCoreArrival: boolean;
  metCoreDeparture: boolean;
  metCoreHours: boolean;
  coreLateMinutes: number;
  coreEarlyLeaveMinutes: number;
  uncoveredCoreMinutes: number;
  isValidAttendance: boolean;
  creditWeight: number;
  recommendedStatus: 'Present' | 'Late' | 'Half Day';
  validityReasonKh: string;
  targetCheckOutTime?: string;
}

export function evaluateFlexibleAttendanceValidity(params: {
  records: AttendanceRecord[];
  flexibleConfig: FlexibleShiftConfig;
  graceMinutes?: number;
  now?: Date;
  includeOpenSession?: boolean;
}): FlexibleAttendanceEvaluation {
  const flex = sanitizeFlexibleShiftConfig(params.flexibleConfig);
  const graceMinutes = Math.max(0, Number(params.graceMinutes ?? 5));
  const requiredMinutes = Math.max(1, Math.round(flex.requiredHoursPerDay * 60));
  const coreStartMin = timeHHMMToMinutes(flex.coreStartTime);
  const rawCoreEndMin = timeHHMMToMinutes(flex.coreEndTime);
  const coreEndMin = rawCoreEndMin > coreStartMin ? rawCoreEndMin : rawCoreEndMin + 24 * 60;
  const coreDurationMinutes = Math.max(1, coreEndMin - coreStartMin);

  const nowD = params.now ?? new Date();
  const nowMin = nowD.getHours() * 60 + nowD.getMinutes();

  const validRecords = params.records.filter(
    (r) => r.log_id !== 'DAY-OFF' && r.status !== 'On Leave' && Boolean(r.check_in)
  );

  const intervals: Array<[number, number]> = [];
  let closedWorkedMinutes = 0;
  let openElapsedMinutes = 0;
  let openInMin: number | null = null;
  let firstInMin: number | null = null;
  let lastClosedOutMin: number | null = null;
  let hasOpenSession = false;

  for (const rec of validRecords) {
    const inMin = parseClockTimeToMinutes(rec.check_in);
    if (inMin === null) continue;
    if (firstInMin === null || inMin < firstInMin) {
      firstInMin = inMin;
    }

    if (rec.check_out && rec.check_out !== '—') {
      const outMinRaw = parseClockTimeToMinutes(rec.check_out);
      if (outMinRaw !== null) {
        const outMin = outMinRaw >= inMin ? outMinRaw : outMinRaw + 24 * 60;
        const dur = Math.max(0, outMin - inMin);
        closedWorkedMinutes += dur;
        intervals.push([inMin, outMin]);
        if (lastClosedOutMin === null || outMin > lastClosedOutMin) {
          lastClosedOutMin = outMin;
        }
      }
    } else {
      hasOpenSession = true;
      openInMin = inMin;
      if (params.includeOpenSession) {
        const adjustedNow = nowMin >= inMin ? nowMin : nowMin + 24 * 60;
        const elapsed = Math.max(0, adjustedNow - inMin);
        openElapsedMinutes += elapsed;
        intervals.push([inMin, adjustedNow]);
      }
    }
  }

  const workedMinutes = closedWorkedMinutes + openElapsedMinutes;
  const workedHours = Number((workedMinutes / 60).toFixed(2));
  const remainingMinutes = Math.max(0, requiredMinutes - workedMinutes);
  const completionPercent = Math.min(
    100,
    Math.round((workedMinutes / Math.max(1, requiredMinutes)) * 100)
  );
  const metDuration = workedMinutes >= requiredMinutes;

  // Merge intervals to compute exact Core Hours coverage
  const sortedIntervals = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of sortedIntervals) {
    if (merged.length === 0 || s > merged[merged.length - 1][1]) {
      merged.push([s, e]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
  }

  let coveredCoreMinutes = 0;
  for (const [s, e] of merged) {
    const overlapStart = Math.max(s, coreStartMin);
    const overlapEnd = Math.min(e, coreEndMin);
    if (overlapEnd > overlapStart) {
      coveredCoreMinutes += overlapEnd - overlapStart;
    }
  }

  const uncoveredCoreMinutes = Math.max(0, coreDurationMinutes - coveredCoreMinutes);
  const coreLateMinutes = firstInMin !== null ? Math.max(0, firstInMin - coreStartMin) : 0;
  const effectiveOutMin =
    hasOpenSession && params.includeOpenSession
      ? Math.max(lastClosedOutMin ?? 0, nowMin)
      : lastClosedOutMin;
  const coreEarlyLeaveMinutes =
    effectiveOutMin !== null ? Math.max(0, coreEndMin - effectiveOutMin) : 0;

  const metCoreArrival = firstInMin !== null && coreLateMinutes <= graceMinutes;
  const metCoreDeparture =
    effectiveOutMin !== null ? coreEarlyLeaveMinutes === 0 : false;
  const metCoreHours =
    merged.length > 0 &&
    metCoreArrival &&
    metCoreDeparture &&
    uncoveredCoreMinutes <= graceMinutes;

  let targetCheckOutTime: string | undefined;
  if (openInMin !== null) {
    const neededForDuration = Math.max(0, requiredMinutes - closedWorkedMinutes);
    const targetByDuration = openInMin + neededForDuration;
    const targetMin = Math.max(targetByDuration, coreEndMin);
    targetCheckOutTime = minutesToTimeHHMM(targetMin);
  }

  let isValidAttendance = false;
  let creditWeight = 0;
  let recommendedStatus: 'Present' | 'Late' | 'Half Day' = 'Present';
  let validityReasonKh = 'មិនទាន់មានទិន្នន័យស្កេន';

  if (validRecords.length === 0) {
    creditWeight = 0;
    recommendedStatus = 'Half Day';
    validityReasonKh = 'មិនទាន់មានការស្កេនថ្ងៃនេះ';
  } else if (hasOpenSession && !params.includeOpenSession) {
    creditWeight = 0;
    recommendedStatus = metCoreArrival ? 'Present' : 'Late';
    validityReasonKh = metCoreArrival
      ? 'កំពុងបំពេញការងារ (មិនទាន់ Check-Out)'
      : `កំពុងធ្វើការ · យឺត Core Hours ${coreLateMinutes} នាទី`;
  } else if (metDuration && metCoreHours) {
    isValidAttendance = true;
    creditWeight = 1;
    recommendedStatus = 'Present';
    validityReasonKh = `ត្រឹមត្រូវពេញលេញ (គ្រប់ ${flex.requiredHoursPerDay}h និង Core Hours)`;
  } else if (metDuration && !metCoreHours) {
    if (uncoveredCoreMinutes > coreDurationMinutes * 0.5) {
      isValidAttendance = false;
      creditWeight = 0.5;
      recommendedStatus = 'Half Day';
      validityReasonKh = `គ្រប់ម៉ោងសរុប (${workedHours}h) ប៉ុន្តែខកខាន Core Hours ច្រើន (0.5 ថ្ងៃ)`;
    } else {
      isValidAttendance = false;
      creditWeight = 1;
      recommendedStatus = !metCoreArrival ? 'Late' : 'Present';
      validityReasonKh = !metCoreArrival
        ? `គ្រប់ ${flex.requiredHoursPerDay}h ប៉ុន្តែចូលយឺត Core Hours (${coreLateMinutes} នាទី)`
        : `គ្រប់ ${flex.requiredHoursPerDay}h ប៉ុន្តែចេញមុន Core End (${coreEarlyLeaveMinutes} នាទី)`;
    }
  } else if (workedMinutes >= requiredMinutes * 0.5) {
    isValidAttendance = false;
    creditWeight = 0.5;
    recommendedStatus = 'Half Day';
    validityReasonKh = `មិនគ្រប់ម៉ោងតម្រូវ (${workedHours}h / ${flex.requiredHoursPerDay}h) · គិត 0.5 ថ្ងៃ`;
  } else {
    isValidAttendance = false;
    creditWeight = 0;
    recommendedStatus = 'Half Day';
    validityReasonKh = `ម៉ោងតិចជាង 50% (${workedHours}h / ${flex.requiredHoursPerDay}h) · 0 ថ្ងៃ`;
  }

  return {
    requiredHoursPerDay: flex.requiredHoursPerDay,
    requiredMinutes,
    coreStartTime: flex.coreStartTime,
    coreEndTime: flex.coreEndTime,
    graceMinutes,
    closedWorkedMinutes,
    workedMinutes,
    workedHours,
    remainingMinutes,
    completionPercent,
    metDuration,
    metCoreArrival,
    metCoreDeparture,
    metCoreHours,
    coreLateMinutes,
    coreEarlyLeaveMinutes,
    uncoveredCoreMinutes,
    isValidAttendance,
    creditWeight,
    recommendedStatus,
    validityReasonKh,
    targetCheckOutTime,
  };
}

export function resolveActiveScannerShiftState(params: {
  empMode: EmployeeShiftMode;
  todayRecords: AttendanceRecord[];
  shiftConfig: CompanyShiftConfig;
  now?: Date;
  scheduledShifts?: DailyShiftSlot[];
  isDayOff?: boolean;
  dayOffReason?: string;
  flexibleConfig?: FlexibleShiftConfig | null;
  graceMinutes?: number;
}): ResolvedScannerShiftState {
  const { empMode, todayRecords, shiftConfig } = params;
  const d = params.now ?? new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();

  if (params.flexibleConfig?.enabled) {
    const flex = sanitizeFlexibleShiftConfig(params.flexibleConfig);
    const isDayOff = Boolean(params.isDayOff);
    const openRec = todayRecords.find((r) => Boolean(r.check_in && !r.check_out));
    const closedRecs = todayRecords.filter((r) => Boolean(r.check_in && r.check_out));
    const flexEval = evaluateFlexibleAttendanceValidity({
      records: todayRecords,
      flexibleConfig: flex,
      graceMinutes: params.graceMinutes ?? shiftConfig.graceMinutes,
      now: d,
      includeOpenSession: Boolean(openRec),
    });

    const slots: ScannerShiftSlot[] = todayRecords.map((rec, idx) => ({
      shiftId: normalizeShiftId(rec.shift_id) || `shift${idx + 1}`,
      def: {
        id: normalizeShiftId(rec.shift_id) || `shift${idx + 1}`,
        name:
          todayRecords.length > 1
            ? `ម៉ោងបត់បែន · វគ្គ ${idx + 1}`
            : 'ម៉ោងបត់បែន (Flex)',
        startTime: flex.coreStartTime,
        endTime: flex.coreEndTime,
      },
      record: rec,
      state: rec.check_out ? 'completed' : 'checked_in',
      weightEarned: rec.check_out ? flexEval.creditWeight : 0,
    }));

    const canStartAnotherSession =
      !isDayOff &&
      !openRec &&
      (todayRecords.length === 0 ||
        (Boolean(flex.allowSplitSessions) &&
          flexEval.closedWorkedMinutes < flexEval.requiredMinutes &&
          todayRecords.length < 3));

    if (canStartAnotherSession) {
      const nextIdx = todayRecords.length + 1;
      const nextShiftId = `shift${nextIdx}`;
      slots.push({
        shiftId: nextShiftId,
        def: {
          id: nextShiftId,
          name:
            nextIdx > 1 ? `ម៉ោងបត់បែន · វគ្គ ${nextIdx}` : 'ម៉ោងបត់បែន (Flex)',
          startTime: flex.coreStartTime,
          endTime: flex.coreEndTime,
        },
        state: 'pending',
        weightEarned: 0,
      });
    }

    const activeOpenShiftId =
      openRec ? normalizeShiftId(openRec.shift_id) || 'shift1' : undefined;
    const pendingSlot = slots.find((s) => s.state === 'pending');

    return {
      empMode,
      slots,
      activeOpenRecord: openRec,
      activeOpenShiftId,
      recommendedShiftId: activeOpenShiftId ?? pendingSlot?.shiftId ?? null,
      nextWaitingSlot: undefined,
      isWaitingForNextShift: false,
      isDayComplete: isDayOff ? !openRec : !openRec && !pendingSlot,
      isDayOff,
      dayOffReason: params.dayOffReason,
      hasAnyScannedToday: todayRecords.length > 0,
      allAssignedCompleted:
        !openRec && closedRecs.length > 0 && flexEval.isValidAttendance,
      completedShiftsCount: closedRecs.length,
      missedSlotsCount: 0,
      requiredShiftsCount: Math.max(1, slots.length),
      totalEarnedDayWeight: openRec ? 0 : flexEval.creditWeight,
    };
  }

  const activeDefs: DailyShiftSlot[] =
    params.scheduledShifts !== undefined
      ? params.scheduledShifts
      : getLegacyShiftDefinitionsForMode(empMode, shiftConfig);

  const isDayOff = Boolean(params.isDayOff) || activeDefs.length === 0;
  const shiftCount = activeDefs.length;
  const perShiftWeight = shiftCount > 0 ? 1 / shiftCount : 1;

  const cutoffMinutes = Math.max(
    0,
    Number(shiftConfig.checkInCutoffMinutes ?? DEFAULT_COMPANY_SHIFT_CONFIG.checkInCutoffMinutes ?? 60)
  );
  const openBeforeMinutes = Math.max(
    0,
    Number(
      shiftConfig.nextShiftOpenBeforeMinutes ??
        DEFAULT_COMPANY_SHIFT_CONFIG.nextShiftOpenBeforeMinutes ??
        30
    )
  );

  // Assign each today record to a matching shift slot
  const recordByShift = new Map<ShiftId, AttendanceRecord>();
  const unassignedRecords: AttendanceRecord[] = [];
  const allowedIds = activeDefs.map((s) => s.id);

  for (const rec of todayRecords) {
    const recShiftId = normalizeShiftId(rec.shift_id);
    if (recShiftId && allowedIds.includes(recShiftId) && !recordByShift.has(recShiftId)) {
      recordByShift.set(recShiftId, rec);
    } else if (!recShiftId) {
      unassignedRecords.push(rec);
    }
  }

  for (const rec of unassignedRecords) {
    const freeSlot = allowedIds.find((sId) => !recordByShift.has(sId));
    if (freeSlot) {
      recordByShift.set(freeSlot, rec);
    }
  }

  const slots: ScannerShiftSlot[] = activeDefs.map((def, idx) => {
    const rec = recordByShift.get(def.id);
    let state: ScannerShiftSlot['state'] = 'pending';
    let weightEarned = 0;

    const startMin = timeHHMMToMinutes(def.startTime);
    const endMin = timeHHMMToMinutes(def.endTime);
    const isOvernight = endMin <= startMin;
    const openMin = Math.max(0, startMin - openBeforeMinutes);
    const effectiveCutoffMin = endMin;
    const warningCutoffMin =
      !isOvernight && cutoffMinutes > 0
        ? Math.min(endMin, Math.max(startMin + 1, startMin + cutoffMinutes))
        : endMin;

    const openAtTime = minutesToTimeHHMM(openMin);
    const cutoffTime = minutesToTimeHHMM(effectiveCutoffMin);
    const warningCutoffTime = minutesToTimeHHMM(warningCutoffMin);
    const isPastWarningCutoff =
      !isOvernight &&
      cutoffMinutes > 0 &&
      nowMin > warningCutoffMin &&
      nowMin <= endMin;
    let minutesUntilOpen: number | undefined;
    let lockReason: ScannerShiftSlot['lockReason'];

    if (rec?.check_in && rec?.check_out) {
      state = 'completed';
      weightEarned = rec.status === 'Half Day' ? perShiftWeight * 0.5 : perShiftWeight;
    } else if (rec?.check_in) {
      state = 'checked_in';
      weightEarned = rec.status === 'Half Day' ? perShiftWeight * 0.5 : perShiftWeight;
    } else if (!isOvernight) {
      if (nowMin > endMin) {
        state = 'missed';
        lockReason = 'ended';
      } else if (
        shiftCount >= 2 && (idx > 0 || openBeforeMinutes > 0) && nowMin < openMin
      ) {
        state = 'waiting';
        minutesUntilOpen = Math.max(1, openMin - nowMin);
        lockReason = 'waiting';
      }
    } else if (shiftCount >= 2 && openBeforeMinutes > 0 && nowMin < openMin && nowMin > endMin) {
      state = 'waiting';
      minutesUntilOpen = Math.max(1, openMin - nowMin);
      lockReason = 'waiting';
    }

    return {
      shiftId: def.id,
      def,
      record: rec,
      state,
      weightEarned,
      openAtTime,
      cutoffTime,
      warningCutoffTime,
      isPastWarningCutoff,
      minutesUntilOpen,
      lockReason,
    };
  });

  // Also preserve checkout ability if employee has an open record even on a day off / modified schedule
  const openSlot = slots.find((s) => s.state === 'checked_in');
  const fallbackOpenRecord = openSlot?.record ?? todayRecords.find((r) => Boolean(r.check_in && !r.check_out));
  const activeOpenShiftId = openSlot?.shiftId ?? fallbackOpenRecord?.shift_id;
  const pendingSlots = isDayOff ? [] : slots.filter((s) => s.state === 'pending');
  const waitingSlots = isDayOff ? [] : slots.filter((s) => s.state === 'waiting');
  const nextWaitingSlot =
    waitingSlots.length > 0
      ? [...waitingSlots].sort(
          (a, b) =>
            (a.minutesUntilOpen ?? Number.MAX_SAFE_INTEGER) -
            (b.minutesUntilOpen ?? Number.MAX_SAFE_INTEGER)
        )[0]
      : undefined;

  let recommendedShiftId: ShiftId | null = null;
  if (fallbackOpenRecord && activeOpenShiftId) {
    recommendedShiftId = activeOpenShiftId;
  } else if (pendingSlots.length === 1) {
    recommendedShiftId = pendingSlots[0].shiftId;
  } else if (pendingSlots.length > 1) {
    // 1. Prefer a pending shift whose active window [start - openBefore, cutoff] contains nowMin
    const activeWindowSlot = pendingSlots.find((s) => {
      const start = timeHHMMToMinutes(s.def.startTime);
      const end = timeHHMMToMinutes(s.def.endTime);
      const isOvernight = end <= start;
      if (isOvernight) {
        return nowMin >= start - openBeforeMinutes || nowMin <= end;
      }
      return nowMin >= start - openBeforeMinutes && nowMin <= end;
    });

    if (activeWindowSlot) {
      recommendedShiftId = activeWindowSlot.shiftId;
    } else {
      // 2. Otherwise pick nearest upcoming shift, or closest by startTime
      const upcoming = pendingSlots
        .filter((s) => timeHHMMToMinutes(s.def.startTime) >= nowMin)
        .sort(
          (a, b) => timeHHMMToMinutes(a.def.startTime) - timeHHMMToMinutes(b.def.startTime)
        );
      if (upcoming.length > 0) {
        recommendedShiftId = upcoming[0].shiftId;
      } else {
        const sortedByClosest = [...pendingSlots].sort(
          (a, b) =>
            Math.abs(nowMin - timeHHMMToMinutes(a.def.startTime)) -
            Math.abs(nowMin - timeHHMMToMinutes(b.def.startTime))
        );
        recommendedShiftId = sortedByClosest[0].shiftId;
      }
    }
  }

  const completedShiftsCount = slots.filter((s) => s.state === 'completed').length;
  const missedSlotsCount = slots.filter((s) => s.state === 'missed').length;
  const isWaitingForNextShift =
    !fallbackOpenRecord && pendingSlots.length === 0 && Boolean(nextWaitingSlot);
  const rawEarned = slots.reduce((sum, s) => sum + s.weightEarned, 0);
  const totalEarnedDayWeight =
    completedShiftsCount === shiftCount && shiftCount > 0 && slots.every((s) => s.record?.status !== 'Half Day')
      ? 1
      : Number(Math.min(1, rawEarned).toFixed(2));

  return {
    empMode,
    slots,
    activeOpenRecord: fallbackOpenRecord,
    activeOpenShiftId,
    recommendedShiftId,
    nextWaitingSlot,
    isWaitingForNextShift,
    isDayComplete: !fallbackOpenRecord && pendingSlots.length === 0 && !nextWaitingSlot,
    isDayOff,
    dayOffReason: params.dayOffReason,
    hasAnyScannedToday: todayRecords.length > 0,
    allAssignedCompleted: shiftCount > 0 && slots.every((s) => s.state === 'completed'),
    completedShiftsCount,
    missedSlotsCount,
    requiredShiftsCount: shiftCount,
    totalEarnedDayWeight,
  };
}

export function computeFlexibleDailyCreditWeight(params: {
  records: AttendanceRecord[];
  expectedShiftsCount: number;
  flexibleConfig?: FlexibleShiftConfig | null;
  graceMinutes?: number;
}): { weight: number; primaryRecord: AttendanceRecord | null; orderedRecords: AttendanceRecord[] } {
  const { records, expectedShiftsCount, flexibleConfig, graceMinutes } = params;
  if (records.length === 0) {
    return { weight: 0, primaryRecord: null, orderedRecords: [] };
  }

  const sorted = [...records].sort((a, b) => {
    const ordDiff = getShiftOrdinal(a.shift_id) - getShiftOrdinal(b.shift_id);
    if (ordDiff !== 0) return ordDiff;
    return (a.check_in || '').localeCompare(b.check_in || '');
  });

  if (flexibleConfig?.enabled) {
    const flexEval = evaluateFlexibleAttendanceValidity({
      records: sorted,
      flexibleConfig,
      graceMinutes,
      includeOpenSession: false,
    });
    const hasOpenOnly = sorted.every((r) => !r.check_out);
    const weight = hasOpenOnly ? 0.5 : flexEval.creditWeight;
    return {
      weight,
      primaryRecord: sorted[0],
      orderedRecords: sorted,
    };
  }

  if (expectedShiftsCount <= 1) {
    let bestWeight = 0;
    let bestRec = sorted[0];
    for (const att of sorted) {
      const w = att.status === 'Half Day' ? 0.5 : 1;
      if (w > bestWeight || (w === bestWeight && !bestRec.check_out && att.check_out)) {
        bestWeight = w;
        bestRec = att;
      }
    }
    return { weight: bestWeight, primaryRecord: bestRec, orderedRecords: [bestRec] };
  }

  const bySlot = new Map<ShiftId, AttendanceRecord>();
  for (const att of sorted) {
    const slot: ShiftId =
      normalizeShiftId(att.shift_id) || `shift${bySlot.size + 1}`;
    const prev = bySlot.get(slot);
    if (!prev || (!prev.check_out && att.check_out)) {
      bySlot.set(slot, att);
    }
  }

  const orderedRecords = Array.from(bySlot.entries())
    .sort(([a], [b]) => getShiftOrdinal(a) - getShiftOrdinal(b))
    .map(([, rec]) => rec);

  const perShift = 1 / expectedShiftsCount;
  let totalWeight = 0;
  for (const rec of orderedRecords) {
    totalWeight += rec.status === 'Half Day' ? perShift * 0.5 : perShift;
  }

  // Round cleanly to 2 decimals or quarter if close to 1.0
  const capped = Math.min(1, totalWeight);
  const weight =
    Math.abs(1 - capped) < 0.02
      ? 1
      : Number(capped.toFixed(2));

  return {
    weight,
    primaryRecord: orderedRecords[0] || sorted[0],
    orderedRecords,
  };
}

export interface AttendanceTimingStatus {
  kind: 'early' | 'on_time' | 'late' | 'overtime' | 'pending' | 'dayoff' | 'unknown';
  label: string;
  minutes: number;
}

export interface EvaluatedRecordInOutStatuses {
  scheduledStart: string | null;
  scheduledEnd: string | null;
  isScheduledDayOff: boolean;
  checkInStatus: AttendanceTimingStatus;
  checkOutStatus: AttendanceTimingStatus;
}

export function formatDurationHHMM(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function evaluateRecordInOutStatuses(params: {
  record: AttendanceRecord;
  employee?: Pick<Employee, 'emp_id' | 'shift_assignment'> | null;
  shiftConfig?: CompanyShiftConfig;
  weeklySchedulesMap?: Record<string, EmployeeWeeklySchedule>;
  dayOffConfig?: DayOffScheduleConfig;
}): EvaluatedRecordInOutStatuses {
  const { record, employee, shiftConfig, weeklySchedulesMap, dayOffConfig } = params;
  const cfg = shiftConfig || DEFAULT_COMPANY_SHIFT_CONFIG;

  const daySchedule = resolveEmployeeScheduleForDate({
    empId: record.emp_id,
    dateStr: record.date,
    empMode: employee?.shift_assignment || 'shift1',
    shiftConfig: cfg,
    weeklySchedulesMap,
    dayOffConfig,
  });

  if (record.log_id === 'DAY-OFF' || record.status === 'On Leave') {
    const label = record.log_id === 'DAY-OFF' ? 'Day Off' : 'សុំច្បាប់';
    return {
      scheduledStart: null,
      scheduledEnd: null,
      isScheduledDayOff: true,
      checkInStatus: { kind: 'dayoff', label, minutes: 0 },
      checkOutStatus: { kind: 'dayoff', label: '—', minutes: 0 },
    };
  }

  let scheduledStart: string | null = record.scheduled_start
    ? normalizeTimeHHMM(record.scheduled_start, '08:00')
    : null;
  let scheduledEnd: string | null = record.scheduled_end
    ? normalizeTimeHHMM(record.scheduled_end, '17:00')
    : null;

  if (!scheduledStart || !scheduledEnd) {
    const matchedShift =
      (record.shift_id
        ? daySchedule.shifts.find((s) => s.id === record.shift_id)
        : undefined) || daySchedule.shifts[0];

    if (matchedShift) {
      scheduledStart = scheduledStart || matchedShift.startTime;
      scheduledEnd = scheduledEnd || matchedShift.endTime;
    } else if (!daySchedule.isDayOff) {
      const fallbackShift =
        record.shift_id === 'shift2' ? cfg.shift2 : cfg.shift1;
      scheduledStart = scheduledStart || fallbackShift.startTime;
      scheduledEnd = scheduledEnd || fallbackShift.endTime;
    }
  }

  const graceMinutes = Math.max(0, Number(daySchedule.graceMinutes ?? cfg.graceMinutes ?? 5));

  if (daySchedule.isFlexibleShift && daySchedule.flexibleConfig) {
    const flexEval = evaluateFlexibleAttendanceValidity({
      records: [record],
      flexibleConfig: daySchedule.flexibleConfig,
      graceMinutes,
      includeOpenSession: false,
    });
    const flexStart = daySchedule.flexibleConfig.coreStartTime;
    const flexEnd = daySchedule.flexibleConfig.coreEndTime;
    const checkInMin = parseClockTimeToMinutes(record.check_in);
    const coreStartMin = timeHHMMToMinutes(flexStart);
    let checkInStatus: AttendanceTimingStatus = {
      kind: 'on_time',
      label: 'ទាន់ Core Hours',
      minutes: 0,
    };
    if (checkInMin !== null) {
      const diffIn = checkInMin - coreStartMin;
      if (diffIn > graceMinutes) {
        checkInStatus = {
          kind: 'late',
          label: `យឺត Core ${formatDurationHHMM(diffIn)} នាទី`,
          minutes: diffIn,
        };
      } else if (diffIn < 0) {
        checkInStatus = {
          kind: 'early',
          label: `មុន Core ${formatDurationHHMM(Math.abs(diffIn))} នាទី`,
          minutes: Math.abs(diffIn),
        };
      }
    }

    let checkOutStatus: AttendanceTimingStatus;
    if (!record.check_out || record.check_out === '—') {
      checkOutStatus = {
        kind: 'pending',
        label: 'មិនទាន់ចេញ',
        minutes: 0,
      };
    } else if (!flexEval.metCoreDeparture) {
      checkOutStatus = {
        kind: 'early',
        label: `ចេញមុន Core ${formatDurationHHMM(flexEval.coreEarlyLeaveMinutes)} នាទី`,
        minutes: flexEval.coreEarlyLeaveMinutes,
      };
    } else if (!flexEval.metDuration) {
      checkOutStatus = {
        kind: 'early',
        label: `ខ្វះម៉ោង ${formatDurationHHMM(flexEval.remainingMinutes)} (${flexEval.workedHours}h/${flexEval.requiredHoursPerDay}h)`,
        minutes: flexEval.remainingMinutes,
      };
    } else if (flexEval.workedMinutes > flexEval.requiredMinutes) {
      const extraMins = flexEval.workedMinutes - flexEval.requiredMinutes;
      checkOutStatus = {
        kind: 'overtime',
        label: `គ្រប់ ${flexEval.requiredHoursPerDay}h (+${formatDurationHHMM(extraMins)})`,
        minutes: extraMins,
      };
    } else {
      checkOutStatus = {
        kind: 'on_time',
        label: `គ្រប់ ${flexEval.requiredHoursPerDay}h · ត្រឹមត្រូវ`,
        minutes: 0,
      };
    }

    return {
      scheduledStart: flexStart,
      scheduledEnd: flexEnd,
      isScheduledDayOff: daySchedule.isDayOff,
      checkInStatus,
      checkOutStatus,
    };
  }

  // 1. Evaluate Check-In Status
  let checkInStatus: AttendanceTimingStatus = {
    kind: 'unknown',
    label: record.status || '—',
    minutes: 0,
  };

  const checkInMin = parseClockTimeToMinutes(record.check_in);
  if (scheduledStart && scheduledEnd && checkInMin !== null) {
    const startMin = timeHHMMToMinutes(scheduledStart);
    const endMin = timeHHMMToMinutes(scheduledEnd);
    const isOvernight = endMin <= startMin;
    const adjustedIn =
      isOvernight && checkInMin < startMin - 180 ? checkInMin + 24 * 60 : checkInMin;
    const diffIn = adjustedIn - startMin; // < 0: early, > 0: after scheduled start

    const recordedLate =
      record.late_minutes != null && record.late_minutes > 0
        ? Math.round(record.late_minutes)
        : 0;

    if (record.status === 'Late' || recordedLate > 0 || diffIn > graceMinutes) {
      const lateMins = recordedLate > 0 ? recordedLate : Math.max(0, diffIn);
      checkInStatus = {
        kind: 'late',
        label: lateMins > 0 ? `យឺត ${formatDurationHHMM(lateMins)} នាទី` : 'យឺត',
        minutes: lateMins,
      };
    } else if (diffIn < 0) {
      const earlyMins = Math.abs(diffIn);
      checkInStatus = {
        kind: 'early',
        label: `មុនម៉ោង ${formatDurationHHMM(earlyMins)} នាទី`,
        minutes: earlyMins,
      };
    } else if (diffIn > 0) {
      checkInStatus = {
        kind: 'on_time',
        label: `ទាន់ពេល (+${formatDurationHHMM(diffIn)} នាទី)`,
        minutes: diffIn,
      };
    } else {
      checkInStatus = {
        kind: 'on_time',
        label: 'ទាន់ពេល',
        minutes: 0,
      };
    }
  } else {
    const recordedLate =
      record.late_minutes != null && record.late_minutes > 0
        ? Math.round(record.late_minutes)
        : 0;
    if (record.status === 'Late' || recordedLate > 0) {
      checkInStatus = {
        kind: 'late',
        label: recordedLate > 0 ? `យឺត ${formatDurationHHMM(recordedLate)} នាទី` : 'យឺត',
        minutes: recordedLate,
      };
    } else if (record.status === 'Present') {
      checkInStatus = {
        kind: 'on_time',
        label: 'ទាន់ពេល',
        minutes: 0,
      };
    }
  }

  // 2. Evaluate Check-Out Status
  let checkOutStatus: AttendanceTimingStatus;
  if (!record.check_out || record.check_out === '—') {
    checkOutStatus = {
      kind: 'pending',
      label: 'មិនទាន់ចេញ',
      minutes: 0,
    };
  } else {
    const checkOutMin = parseClockTimeToMinutes(record.check_out);
    const recordedEarlyOut =
      record.early_leave_minutes != null && record.early_leave_minutes > 0
        ? Math.round(record.early_leave_minutes)
        : 0;

    if (scheduledStart && scheduledEnd && checkOutMin !== null) {
      const startMin = timeHHMMToMinutes(scheduledStart);
      const endMin = timeHHMMToMinutes(scheduledEnd);
      const isOvernight = endMin <= startMin;
      const adjustedEnd = isOvernight ? endMin + 24 * 60 : endMin;
      const adjustedOut =
        isOvernight && checkOutMin < startMin - 180 ? checkOutMin + 24 * 60 : checkOutMin;
      const diffOut = adjustedOut - adjustedEnd; // < 0: left early, > 0: stayed after end

      if (recordedEarlyOut > 0 || diffOut < 0) {
        const earlyMins = recordedEarlyOut > 0 ? recordedEarlyOut : Math.abs(diffOut);
        checkOutStatus = {
          kind: 'early',
          label: earlyMins > 0 ? `មុនម៉ោង ${formatDurationHHMM(earlyMins)} នាទី` : 'ចេញមុនម៉ោង',
          minutes: earlyMins,
        };
      } else if (diffOut > 0) {
        checkOutStatus = {
          kind: 'overtime',
          label: `លើសម៉ោង ${formatDurationHHMM(diffOut)} នាទី`,
          minutes: diffOut,
        };
      } else {
        checkOutStatus = {
          kind: 'on_time',
          label: 'ទាន់ពេល',
          minutes: 0,
        };
      }
    } else if (recordedEarlyOut > 0) {
      checkOutStatus = {
        kind: 'early',
        label: `មុនម៉ោង ${formatDurationHHMM(recordedEarlyOut)} នាទី`,
        minutes: recordedEarlyOut,
      };
    } else {
      checkOutStatus = {
        kind: 'on_time',
        label: 'ទាន់ពេល',
        minutes: 0,
      };
    }
  }

  return {
    scheduledStart,
    scheduledEnd,
    isScheduledDayOff: daySchedule.isDayOff,
    checkInStatus,
    checkOutStatus,
  };
}


