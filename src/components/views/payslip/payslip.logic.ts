import type { DailySalaryCategory, DailySalaryEntry } from '../../../utils/payrollFormula';

export type PaySlipTab = 'payslip' | 'daily' | 'history' | 'loans';
export type DailyFilter = 'all' | 'scanned' | 'leave_off' | 'absent';

export const CALENDAR_WEEKDAY_HEADERS = ['ច', 'អ', 'ព', 'ព្រ', 'សុ', 'ស', 'អា'];

export function getShortKhmerDayName(weekday: number): string {
  const names = ['អាទិត្យ', 'ចន្ទ', 'អង្គារ', 'ពុធ', 'ព្រហស្បតិ៍', 'សុក្រ', 'សៅរ៍'];
  return names[weekday] || '';
}

export function getCategoryCellStyle(category: DailySalaryCategory, isSelected: boolean): string {
  const ring = isSelected ? 'ring-2 ring-indigo-600 ring-offset-1' : '';
  switch (category) {
    case 'scanned_full':
      return `bg-emerald-50/70 border-emerald-200 text-emerald-900 ${ring}`;
    case 'scanned_half':
      return `bg-amber-50/70 border-amber-200 text-amber-900 ${ring}`;
    case 'paid_day_off':
    case 'paid_leave':
      return `bg-sky-50/70 border-sky-200 text-sky-900 ${ring}`;
    case 'unpaid_day_off':
    case 'unpaid_leave':
      return `bg-slate-100 border-slate-200 text-slate-600 ${ring}`;
    case 'absent':
      return `bg-rose-50/60 border-rose-200 text-rose-800 ${ring}`;
    case 'upcoming':
    default:
      return `bg-white border-slate-200/80 text-slate-400 ${ring}`;
  }
}

export function getCategoryShortTag(entry: DailySalaryEntry): string {
  switch (entry.category) {
    case 'scanned_full':
      return entry.attendanceStatus === 'Late' ? 'Scan យឺត' : entry.shiftSummary || 'Scan 1d';
    case 'scanned_half':
      return entry.shiftSummary ? `${entry.shiftSummary} · 0.5d` : 'Half 0.5d';
    case 'paid_day_off':
      return 'Day Off';
    case 'paid_leave':
      return 'ច្បាប់ 0៛';
    case 'unpaid_day_off':
      return 'Off 0៛';
    case 'unpaid_leave':
      return 'ច្បាប់ 0៛';
    case 'absent':
      return 'អវត្តមាន';
    case 'upcoming':
    default:
      return '—';
  }
}

export function getCategoryTextColor(category: DailySalaryCategory): string {
  switch (category) {
    case 'scanned_full':
      return 'text-emerald-700';
    case 'scanned_half':
      return 'text-amber-700';
    case 'paid_day_off':
    case 'paid_leave':
      return 'text-sky-700';
    case 'absent':
      return 'text-rose-700';
    case 'unpaid_day_off':
    case 'unpaid_leave':
      return 'text-slate-600';
    case 'upcoming':
    default:
      return 'text-slate-400';
  }
}
