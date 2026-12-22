import {
  DayOffPreferenceSubmission,
  DayOffScheduleConfig,
  Employee,
} from '../../../types';
import {
  getKhmerWeekdayLabel,
  getWeekdayOfIsoDate,
  resolveEmployeeDayOffStatus,
} from '../../../services/dayOff';

export type DayOffTab = 'calendar' | 'submissions' | 'swaps';
export type SwapErrors = Partial<Record<'empAId' | 'dateA' | 'dateB', string>>;

export interface SwapSnapshot {
  empAId: string;
  dateA: string;
  empBId: string;
  dateB: string;
  reason: string;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr);
  const now = new Date();
  const y = match ? Number(match[1]) : now.getFullYear();
  const m = match ? Number(match[2]) - 1 : now.getMonth();
  const target = new Date(y, m + delta, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

export function formatDisplayDateDDMMYYYY(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildPersonalCalendarCells(monthDates: string[]): Array<{ dateStr: string | null }> {
  if (monthDates.length === 0) return [];
  const firstWeekday = getWeekdayOfIsoDate(monthDates[0]); // 0=Sun..6=Sat
  const leadingBlanks = (firstWeekday + 6) % 7; // Mon=0..Sun=6
  const cells: Array<{ dateStr: string | null }> = [];
  for (let i = 0; i < leadingBlanks; i++) {
    cells.push({ dateStr: null });
  }
  for (const dateStr of monthDates) {
    cells.push({ dateStr });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateStr: null });
  }
  return cells;
}

export function buildForecastOverlapMap(
  monthDates: string[],
  activeEmployees: Employee[],
  submissionByEmpMap: Map<string, DayOffPreferenceSubmission>,
  dayOffConfig: DayOffScheduleConfig
): Map<string, { count: number; isOverCapacity: boolean }> {
  const map = new Map<string, { count: number; isOverCapacity: boolean }>();
  const threshold = Math.max(1, dayOffConfig.maxConcurrentOff);
  for (const dateStr of monthDates) {
    let count = 0;
    for (const emp of activeEmployees) {
      const sub = submissionByEmpMap.get(emp.emp_id);
      if (sub && sub.status === 'Pending') {
        if (sub.approved_dates.includes(dateStr)) count += 1;
      } else if (resolveEmployeeDayOffStatus(emp.emp_id, dateStr, dayOffConfig).isDayOff) {
        count += 1;
      }
    }
    map.set(dateStr, {
      count,
      isOverCapacity: count >= threshold,
    });
  }
  return map;
}

export function buildOrderedSubmissionRoster(
  filteredEmployees: Employee[],
  submissionByEmpMap: Map<string, DayOffPreferenceSubmission>
): Employee[] {
  return [...filteredEmployees].sort((a, b) => {
    const subA = submissionByEmpMap.get(a.emp_id);
    const subB = submissionByEmpMap.get(b.emp_id);
    const rank = (sub?: DayOffPreferenceSubmission) =>
      !sub ? 2 : sub.status === 'Pending' ? 0 : 1;
    const diff = rank(subA) - rank(subB);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name);
  });
}

export function buildRosterExportRows(params: {
  filteredEmployees: Employee[];
  employeeSummaries: Map<string, { count: number; quota: number }>;
  dayOffConfig: DayOffScheduleConfig;
  monthDates: string[];
}): Array<Record<string, string | number>> {
  const { filteredEmployees, employeeSummaries, dayOffConfig, monthDates } = params;
  return filteredEmployees.map((emp) => {
    const sum = employeeSummaries.get(emp.emp_id);
    const weeklyLabel = getKhmerWeekdayLabel(
      dayOffConfig.weeklyDefaults[emp.emp_id] ?? null
    );
    const record: Record<string, string | number> = {
      'កូដបុគ្គលិក': emp.emp_id,
      'ឈ្មោះបុគ្គលិក': emp.name,
      'នាយកដ្ឋាន': emp.department,
      'ថ្ងៃឈប់ថេរប្រចាំសប្តាហ៍': weeklyLabel,
      'ឈប់សរុប (ថ្ងៃ)': sum?.count ?? 0,
      'កូតាខែ (ថ្ងៃ)': sum?.quota ?? dayOffConfig.monthlyQuotaDays,
    };
    for (const dateStr of monthDates) {
      const dayNum = dateStr.slice(8, 10);
      const isOff = resolveEmployeeDayOffStatus(emp.emp_id, dateStr, dayOffConfig).isDayOff;
      record[`ថ្ងៃទី ${dayNum}`] = isOff ? 'OFF' : '';
    }
    return record;
  });
}
