import type {
  DayOffOverride,
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  DayOffSelectionMode,
  DayOffSwapRequest,
  DayOffWeekday,
  Employee,
  SystemSettings,
} from '../types/index.ts';

export const DEFAULT_MONTHLY_DAY_OFF_QUOTA = 4;
export const DEFAULT_MAX_CONCURRENT_DAY_OFF = 2;
export const EARLY_MONTH_SUBMISSION_START_DAY = 1;
export const EARLY_MONTH_SUBMISSION_END_DAY = 5;

export const KHMER_WEEKDAYS: Array<{
  value: DayOffWeekday;
  short: string;
  label: string;
}> = [
  { value: 1, short: 'ច', label: 'ថ្ងៃចន្ទ' },
  { value: 2, short: 'អ', label: 'ថ្ងៃអង្គារ' },
  { value: 3, short: 'ព', label: 'ថ្ងៃពុធ' },
  { value: 4, short: 'ព្រ', label: 'ថ្ងៃព្រហស្បតិ៍' },
  { value: 5, short: 'សុ', label: 'ថ្ងៃសុក្រ' },
  { value: 6, short: 'ស', label: 'ថ្ងៃសៅរ៍' },
  { value: 0, short: 'អា', label: 'ថ្ងៃអាទិត្យ' },
];

export function getKhmerWeekdayShort(weekday: number): string {
  const found = KHMER_WEEKDAYS.find((w) => w.value === weekday);
  return found ? found.short : '—';
}

export function getKhmerWeekdayLabel(weekday: number | null | undefined): string {
  if (weekday == null) return 'ឆ្លាស់ថ្ងៃតាមខែ';
  const found = KHMER_WEEKDAYS.find((w) => w.value === weekday);
  return found ? found.label : 'ឆ្លាស់ថ្ងៃតាមខែ';
}

export function getWeekdayOfIsoDate(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) return 0;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return d.getUTCDay();
}

export function enumerateMonthDates(monthYear: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec((monthYear || '').trim());
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) : now.getMonth() + 1;
  const daysCount = new Date(year, month, 0).getDate();
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const out: string[] = [];
  for (let day = 1; day <= daysCount; day++) {
    out.push(`${prefix}-${String(day).padStart(2, '0')}`);
  }
  return out;
}

export function parseDayOffConfigFromSettings(
  settings: Partial<SystemSettings> | Record<string, string> | null | undefined
): DayOffScheduleConfig {
  const rawQuota = Number(settings?.Day_Off_Monthly_Quota);
  const monthlyQuotaDays =
    Number.isFinite(rawQuota) && rawQuota >= 0 && rawQuota <= 31
      ? Math.round(rawQuota)
      : DEFAULT_MONTHLY_DAY_OFF_QUOTA;

  const rawMax = Number(settings?.Day_Off_Max_Concurrent);
  const maxConcurrentOff =
    Number.isFinite(rawMax) && rawMax >= 1 && rawMax <= 100
      ? Math.round(rawMax)
      : DEFAULT_MAX_CONCURRENT_DAY_OFF;

  let weeklyDefaults: Record<string, DayOffWeekday | null> = {};
  const rawDefaults = settings?.Day_Off_Weekly_Defaults_Json;
  if (typeof rawDefaults === 'string' && rawDefaults.trim()) {
    try {
      const parsed = JSON.parse(rawDefaults);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [empId, val] of Object.entries(parsed)) {
          if (val === null) {
            weeklyDefaults[empId] = null;
          } else {
            const num = Number(val);
            if (Number.isInteger(num) && num >= 0 && num <= 6) {
              weeklyDefaults[empId] = num as DayOffWeekday;
            }
          }
        }
      }
    } catch {
      weeklyDefaults = {};
    }
  }

  let overrides: DayOffOverride[] = [];
  const rawOverrides = settings?.Day_Off_Overrides_Json;
  if (typeof rawOverrides === 'string' && rawOverrides.trim()) {
    try {
      const parsed = JSON.parse(rawOverrides);
      if (Array.isArray(parsed)) {
        overrides = parsed
          .filter(
            (o): o is DayOffOverride =>
              Boolean(o) &&
              typeof o.emp_id === 'string' &&
              typeof o.date === 'string' &&
              (o.mode === 'off' || o.mode === 'work')
          )
          .map((o) => ({
            emp_id: o.emp_id,
            date: o.date.slice(0, 10),
            mode: o.mode,
            note: o.note ? String(o.note) : undefined,
            updated_by: o.updated_by ? String(o.updated_by) : undefined,
            updated_at: o.updated_at ? String(o.updated_at) : undefined,
          }));
      }
    } catch {
      overrides = [];
    }
  }

  const rawMode = String(settings?.Day_Off_Selection_Mode || '').trim();
  const selectionMode: DayOffSelectionMode =
    rawMode === 'open' || rawMode === 'closed' ? rawMode : 'auto';

  return {
    monthlyQuotaDays,
    maxConcurrentOff,
    selectionMode,
    weeklyDefaults,
    overrides,
  };
}

export function parseDayOffSwapsFromSettings(
  settings: Partial<SystemSettings> | Record<string, string> | null | undefined
): DayOffSwapRequest[] {
  const raw = settings?.Day_Off_Swaps_Json;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is DayOffSwapRequest =>
        Boolean(s) &&
        typeof s.id === 'string' &&
        typeof s.requester_emp_id === 'string' &&
        typeof s.from_date === 'string' &&
        typeof s.to_date === 'string'
    );
  } catch {
    return [];
  }
}

export function normalizeMonthDateList(dates: unknown, monthYear: string): string[] {
  if (!Array.isArray(dates)) return [];
  const prefix = `${monthYear}-`;
  const validSet = new Set<string>();
  for (const item of dates) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean) && clean.startsWith(prefix)) {
      validSet.add(clean);
    }
  }
  return Array.from(validSet).sort();
}

export function parseDayOffSubmissionsFromSettings(
  settings: Partial<SystemSettings> | Record<string, string> | null | undefined
): DayOffPreferenceSubmission[] {
  const raw = settings?.Day_Off_Monthly_Submissions_Json;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is DayOffPreferenceSubmission =>
          Boolean(s) &&
          typeof s.id === 'string' &&
          typeof s.emp_id === 'string' &&
          typeof s.month_year === 'string' &&
          Array.isArray(s.requested_dates)
      )
      .map((s) => {
        const monthYear = s.month_year.slice(0, 7);
        const requested = normalizeMonthDateList(s.requested_dates, monthYear);
        const approved = Array.isArray(s.approved_dates)
          ? normalizeMonthDateList(s.approved_dates, monthYear)
          : requested;
        return {
          ...s,
          month_year: monthYear,
          requested_dates: requested,
          approved_dates: approved,
          status: s.status === 'Finalized' ? 'Finalized' : 'Pending',
        };
      });
  } catch {
    return [];
  }
}

export interface EarlyMonthSubmissionWindowState {
  currentMonthYear: string;
  currentDayOfMonth: number;
  isCurrentMonth: boolean;
  isOpen: boolean;
  selectionMode: DayOffSelectionMode;
  phase: 'open' | 'admin_open' | 'admin_closed' | 'closed_late' | 'future' | 'past';
  daysRemaining: number;
}

export function getEarlyMonthSubmissionWindowState(
  targetMonthYear: string,
  todayDateStr: string,
  selectionMode: DayOffSelectionMode = 'auto'
): EarlyMonthSubmissionWindowState {
  const cleanToday = (todayDateStr || '').slice(0, 10);
  const currentMonthYear = cleanToday.slice(0, 7);
  const currentDayOfMonth = Math.max(1, Number(cleanToday.slice(8, 10)) || 1);
  const cleanTarget = (targetMonthYear || '').slice(0, 7);
  const mode: DayOffSelectionMode =
    selectionMode === 'open' || selectionMode === 'closed' ? selectionMode : 'auto';

  if (cleanTarget < currentMonthYear) {
    return {
      currentMonthYear,
      currentDayOfMonth,
      isCurrentMonth: false,
      isOpen: false,
      selectionMode: mode,
      phase: 'past',
      daysRemaining: 0,
    };
  }

  if (mode === 'closed') {
    return {
      currentMonthYear,
      currentDayOfMonth,
      isCurrentMonth: cleanTarget === currentMonthYear,
      isOpen: false,
      selectionMode: mode,
      phase: cleanTarget > currentMonthYear ? 'future' : 'admin_closed',
      daysRemaining: 0,
    };
  }

  if (mode === 'open') {
    return {
      currentMonthYear,
      currentDayOfMonth,
      isCurrentMonth: cleanTarget === currentMonthYear,
      isOpen: true,
      selectionMode: mode,
      phase: 'admin_open',
      daysRemaining: 0,
    };
  }

  if (cleanTarget > currentMonthYear) {
    return {
      currentMonthYear,
      currentDayOfMonth,
      isCurrentMonth: false,
      isOpen: false,
      selectionMode: mode,
      phase: 'future',
      daysRemaining: 0,
    };
  }

  const isOpen =
    currentDayOfMonth >= EARLY_MONTH_SUBMISSION_START_DAY &&
    currentDayOfMonth <= EARLY_MONTH_SUBMISSION_END_DAY;
  return {
    currentMonthYear,
    currentDayOfMonth,
    isCurrentMonth: true,
    isOpen,
    selectionMode: mode,
    phase: isOpen ? 'open' : 'closed_late',
    daysRemaining: isOpen ? Math.max(0, EARLY_MONTH_SUBMISSION_END_DAY - currentDayOfMonth + 1) : 0,
  };
}

export interface ResolvedDayOffStatus {
  isDayOff: boolean;
  source: 'override' | 'weekly' | 'none';
  overrideMode?: 'off' | 'work';
  weeklyDefault: DayOffWeekday | null;
}

export function resolveEmployeeDayOffStatus(
  empId: string,
  dateStr: string,
  config: DayOffScheduleConfig
): ResolvedDayOffStatus {
  const weeklyDefault =
    config.weeklyDefaults[empId] !== undefined ? config.weeklyDefaults[empId] : null;
  const cleanDate = (dateStr || '').slice(0, 10);

  const override = config.overrides.find(
    (o) => o.emp_id === empId && o.date === cleanDate
  );
  if (override) {
    return {
      isDayOff: override.mode === 'off',
      source: 'override',
      overrideMode: override.mode,
      weeklyDefault,
    };
  }

  if (weeklyDefault !== null) {
    const weekday = getWeekdayOfIsoDate(cleanDate);
    if (weekday === weeklyDefault) {
      return {
        isDayOff: true,
        source: 'weekly',
        weeklyDefault,
      };
    }
  }

  return {
    isDayOff: false,
    source: 'none',
    weeklyDefault,
  };
}

export interface EmployeeMonthDayOffSummary {
  dates: string[];
  count: number;
  quota: number;
  remaining: number;
  excess: number;
  isOverQuota: boolean;
}

export function getEmployeeMonthDayOffSummary(
  empId: string,
  monthYear: string,
  config: DayOffScheduleConfig
): EmployeeMonthDayOffSummary {
  const monthDates = enumerateMonthDates(monthYear);
  const offDates: string[] = [];
  for (const dateStr of monthDates) {
    if (resolveEmployeeDayOffStatus(empId, dateStr, config).isDayOff) {
      offDates.push(dateStr);
    }
  }
  const quota = Math.max(0, config.monthlyQuotaDays);
  const count = offDates.length;
  return {
    dates: offDates,
    count,
    quota,
    remaining: Math.max(0, quota - count),
    excess: Math.max(0, count - quota),
    isOverQuota: count > quota,
  };
}

export interface DayOverlapEntry {
  dateStr: string;
  weekday: number;
  offEmployees: Employee[];
  count: number;
  isOverCapacity: boolean;
}

export function getMonthDayOverlapSummary(
  employees: Employee[],
  monthYear: string,
  config: DayOffScheduleConfig
): DayOverlapEntry[] {
  const activeEmployees = employees.filter((e) => e.status === 'Active');
  const monthDates = enumerateMonthDates(monthYear);
  const threshold = Math.max(1, config.maxConcurrentOff);

  return monthDates.map((dateStr) => {
    const offEmployees = activeEmployees.filter(
      (emp) => resolveEmployeeDayOffStatus(emp.emp_id, dateStr, config).isDayOff
    );
    return {
      dateStr,
      weekday: getWeekdayOfIsoDate(dateStr),
      offEmployees,
      count: offEmployees.length,
      isOverCapacity: offEmployees.length >= threshold,
    };
  });
}
