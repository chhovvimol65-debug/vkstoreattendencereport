import {
  CompanyShiftConfig,
  Employee,
  EmployeeWeeklySchedule,
  UserRole,
} from '../../../types';
import {
  formatShiftModeSummary,
  resolveEmployeeShiftMode,
} from '../../../services/shifts';

export interface EmployeeFieldErrors {
  empId?: string;
  name?: string;
  position?: string;
  baseSalary?: string;
  phone?: string;
  loginPin?: string;
  email?: string;
  weeklySchedule?: string;
}

export interface EmployeeFormSnapshotInput {
  empId: string;
  name: string;
  gender: string;
  department: string;
  position: string;
  role: string;
  baseSalary: number;
  status: string;
  phone: string;
  loginPin: string;
  email: string;
  username: string;
  shiftAssignment: string;
  weeklyDraft: EmployeeWeeklySchedule;
  permViews: Record<string, boolean>;
  permActions: Record<string, boolean>;
}

export function buildEmployeeFormSnapshot(data: EmployeeFormSnapshotInput): string {
  return JSON.stringify(data);
}

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-700 border-indigo-200',
  'bg-emerald-100 text-emerald-700 border-emerald-200',
  'bg-sky-100 text-sky-700 border-sky-200',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-violet-100 text-violet-700 border-violet-200',
  'bg-rose-100 text-rose-700 border-rose-200',
] as const;

export function getFirstGrapheme(word: string): string {
  const clean = word.trim();
  if (!clean) return '';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('km', { granularity: 'grapheme' });
    const first = segmenter.segment(clean)[Symbol.iterator]().next();
    return first.done ? '' : first.value.segment;
  }
  return Array.from(clean)[0] || '';
}

export function getEmployeeInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'ប';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (/[\u1780-\u17FF]/.test(clean) || parts.length === 1) {
    return getFirstGrapheme(parts[0]).toUpperCase();
  }
  const first = getFirstGrapheme(parts[0]);
  const last = getFirstGrapheme(parts[parts.length - 1]);
  return `${first}${last}`.toUpperCase();
}

export function getEmployeeAvatarTone(emp: Employee): string {
  if (emp.status === 'Inactive') {
    return 'bg-slate-100 text-slate-500 border-slate-200';
  }
  const seed = (emp.emp_id || emp.name || '')
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return AVATAR_TONES[seed % AVATAR_TONES.length];
}

export function getRoleBadgeStyle(empRole: UserRole): string {
  if (empRole === 'Admin') {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  if (empRole === 'Manager') {
    return 'bg-sky-50 text-sky-800 border-sky-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function filterEmployees(
  employees: Employee[],
  searchTerm: string,
  filterDept: string,
  filterStatus: string
): Employee[] {
  const lowerSearch = searchTerm.toLowerCase();
  return employees.filter((emp) => {
    const matchesSearch =
      emp.name.toLowerCase().includes(lowerSearch) ||
      emp.emp_id.toLowerCase().includes(lowerSearch) ||
      emp.phone.includes(searchTerm);
    const matchesDept = filterDept === 'all' || emp.department === filterDept;
    const matchesStatus =
      filterStatus === 'all' || emp.status.toLowerCase() === filterStatus.toLowerCase();
    return matchesSearch && matchesDept && matchesStatus;
  });
}

export function buildEmployeesExportRows(
  filtered: Employee[],
  activeShiftConfig: CompanyShiftConfig,
  weeklySchedules: Record<string, EmployeeWeeklySchedule>
) {
  return filtered.map((e) => ({
    'កូដបុគ្គលិក': e.emp_id,
    'ឈ្មោះបុគ្គលិក': e.name,
    'ភេទ': e.gender,
    'នាយកដ្ឋាន': e.department,
    'តួនាទី': e.position,
    'វេនធ្វើការ': formatShiftModeSummary(
      resolveEmployeeShiftMode(e),
      activeShiftConfig,
      weeklySchedules[e.emp_id]
    ),
    'សិទ្ធិប្រើប្រាស់': e.role,
    'ប្រាក់បៀវត្សរ៍មូលដ្ឋាន (៛)': e.base_salary,
    'លេខទូរស័ព្ទ': e.phone,
    'ស្ថានភាព': e.status,
  }));
}
