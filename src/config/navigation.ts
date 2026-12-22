import type { ComponentType } from 'react';
import {
  LayoutDashboard,
  QrCode,
  CalendarDays,
  CalendarRange,
  Users,
  Building2,
  FileSpreadsheet,
  BarChart3,
  Calculator,
  Wallet,
  Settings,
  UserCog,
  ClipboardList,
  FileText,
} from 'lucide-react';
import type { Employee, UserRole } from '../types';
import { canUserView } from '../utils/helpers';

export type NavSectionId = 'operations' | 'people' | 'finance' | 'system';

export interface SidebarSectionMeta {
  id: NavSectionId;
  label: string;
}

export const SIDEBAR_SECTIONS: SidebarSectionMeta[] = [
  { id: 'operations', label: 'ប្រតិបត្តិការប្រចាំថ្ងៃ' },
  { id: 'people', label: 'ធនធានមនុស្ស និងរបាយការណ៍' },
  { id: 'finance', label: 'ហិរញ្ញវត្ថុ និងបៀវត្ស' },
  { id: 'system', label: 'ការកំណត់ និងប្រព័ន្ធ' },
];

export interface AppNavItem {
  id: string;
  label: string;
  mobileLabel: string;
  tabLabel: string;
  group: 'main' | 'system';
  section: NavSectionId;
  icon: ComponentType<{ className?: string }>;
  tileClass: string;
  activeRingClass: string;
}

export const VIEW_TITLES: Record<string, { full: string; short: string }> = {
  dashboard: { full: 'ផ្ទាំងគ្រប់គ្រង (Dashboard)', short: 'ផ្ទាំងគ្រប់គ្រង' },
  scanner: { full: 'កត់ត្រាវត្តមាន (Office QR + GPS)', short: 'កត់ត្រាវត្តមាន' },
  leaves: { full: 'សុំច្បាប់ឈប់សម្រាក (Leave Requests)', short: 'សុំច្បាប់ឈប់' },
  dayoff: { full: 'កាលវិភាគបុគ្គលិក', short: 'កាលវិភាគបុគ្គលិក' },
  employees: { full: 'គ្រប់គ្រងបុគ្គលិក (Employee Management)', short: 'បុគ្គលិក' },
  departments: { full: 'គ្រប់គ្រងនាយកដ្ឋាន (Departments)', short: 'នាយកដ្ឋាន' },
  reports: { full: 'របាយការណ៍វត្តមាន (Attendance Reports)', short: 'របាយការណ៍' },
  my_reports: { full: 'របាយការណ៍វត្តមានផ្ទាល់ខ្លួន (My Reports & Trends)', short: 'របាយការណ៍ខ្ញុំ' },
  payroll: { full: 'គណនាប្រាក់ខែ (Payroll & Payslip)', short: 'គណនាប្រាក់ខែ' },
  payslip: { full: 'ប័ណ្ណបើកប្រាក់បៀវត្សរ៍ (Pay Slip)', short: 'Pay Slip' },
  accounting: { full: 'គណនេយ្យ (Income & Expense)', short: 'គណនេយ្យ' },
  settings: { full: 'ការកំណត់ប្រព័ន្ធ (System Settings)', short: 'ការកំណត់ប្រព័ន្ធ' },
  personal_settings: { full: 'ការកំណត់ផ្ទាល់ខ្លួន (Personal Settings)', short: 'កំណត់ផ្ទាល់ខ្លួន' },
  auditlog: { full: 'Audit Log & សកម្មភាពប្រព័ន្ធ', short: 'Audit Log' },
};

export const APP_NAV_ITEMS: AppNavItem[] = [
  {
    id: 'dashboard',
    label: 'ផ្ទាំងគ្រប់គ្រង',
    mobileLabel: 'ផ្ទាំងគ្រប់គ្រង',
    tabLabel: 'ផ្ទាំងដើម',
    group: 'main',
    section: 'operations',
    icon: LayoutDashboard,
    tileClass: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
    activeRingClass: 'ring-2 ring-indigo-500/30 border-indigo-300 bg-indigo-50/40',
  },
  {
    id: 'scanner',
    label: 'កត់ត្រាវត្តមាន (QR)',
    mobileLabel: 'ស្កេន QR',
    tabLabel: 'ស្កេន QR',
    group: 'main',
    section: 'operations',
    icon: QrCode,
    tileClass: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    activeRingClass: 'ring-2 ring-emerald-500/30 border-emerald-300 bg-emerald-50/40',
  },
  {
    id: 'leaves',
    label: 'សុំច្បាប់ឈប់សម្រាក',
    mobileLabel: 'សុំច្បាប់',
    tabLabel: 'សុំច្បាប់',
    group: 'main',
    section: 'operations',
    icon: CalendarDays,
    tileClass: 'bg-amber-50 text-amber-600 border-amber-200/80',
    activeRingClass: 'ring-2 ring-amber-500/30 border-amber-300 bg-amber-50/40',
  },
  {
    id: 'dayoff',
    label: 'កាលវិភាគបុគ្គលិក',
    mobileLabel: 'កាលវិភាគ',
    tabLabel: 'កាលវិភាគ',
    group: 'main',
    section: 'operations',
    icon: CalendarRange,
    tileClass: 'bg-orange-50 text-orange-600 border-orange-200/80',
    activeRingClass: 'ring-2 ring-orange-500/30 border-orange-300 bg-orange-50/40',
  },
  {
    id: 'employees',
    label: 'គ្រប់គ្រងបុគ្គលិក',
    mobileLabel: 'បុគ្គលិក',
    tabLabel: 'បុគ្គលិក',
    group: 'main',
    section: 'people',
    icon: Users,
    tileClass: 'bg-sky-50 text-sky-600 border-sky-200/80',
    activeRingClass: 'ring-2 ring-sky-500/30 border-sky-300 bg-sky-50/40',
  },
  {
    id: 'departments',
    label: 'គ្រប់គ្រងនាយកដ្ឋាន',
    mobileLabel: 'នាយកដ្ឋាន',
    tabLabel: 'នាយកដ្ឋាន',
    group: 'main',
    section: 'people',
    icon: Building2,
    tileClass: 'bg-cyan-50 text-cyan-600 border-cyan-200/80',
    activeRingClass: 'ring-2 ring-cyan-500/30 border-cyan-300 bg-cyan-50/40',
  },
  {
    id: 'reports',
    label: 'របាយការណ៍វត្តមាន',
    mobileLabel: 'របាយការណ៍',
    tabLabel: 'របាយការណ៍',
    group: 'main',
    section: 'people',
    icon: FileSpreadsheet,
    tileClass: 'bg-blue-50 text-blue-600 border-blue-200/80',
    activeRingClass: 'ring-2 ring-blue-500/30 border-blue-300 bg-blue-50/40',
  },
  {
    id: 'my_reports',
    label: 'របាយការណ៍ផ្ទាល់ខ្លួន',
    mobileLabel: 'របាយការណ៍ខ្ញុំ',
    tabLabel: 'ស្ថិតិខ្ញុំ',
    group: 'main',
    section: 'people',
    icon: BarChart3,
    tileClass: 'bg-rose-50 text-rose-600 border-rose-200/80',
    activeRingClass: 'ring-2 ring-rose-500/30 border-rose-300 bg-rose-50/40',
  },
  {
    id: 'payroll',
    label: 'គណនាប្រាក់ខែ',
    mobileLabel: 'គណនាប្រាក់ខែ',
    tabLabel: 'ប្រាក់ខែ',
    group: 'main',
    section: 'finance',
    icon: Calculator,
    tileClass: 'bg-violet-50 text-violet-600 border-violet-200/80',
    activeRingClass: 'ring-2 ring-violet-500/30 border-violet-300 bg-violet-50/40',
  },
  {
    id: 'payslip',
    label: 'Pay Slip',
    mobileLabel: 'Pay Slip',
    tabLabel: 'Pay Slip',
    group: 'main',
    section: 'finance',
    icon: FileText,
    tileClass: 'bg-purple-50 text-purple-600 border-purple-200/80',
    activeRingClass: 'ring-2 ring-purple-500/30 border-purple-300 bg-purple-50/40',
  },
  {
    id: 'accounting',
    label: 'គណនេយ្យ',
    mobileLabel: 'គណនេយ្យ',
    tabLabel: 'គណនេយ្យ',
    group: 'main',
    section: 'finance',
    icon: Wallet,
    tileClass: 'bg-teal-50 text-teal-600 border-teal-200/80',
    activeRingClass: 'ring-2 ring-teal-500/30 border-teal-300 bg-teal-50/40',
  },
  {
    id: 'personal_settings',
    label: 'ការកំណត់ផ្ទាល់ខ្លួន',
    mobileLabel: 'កំណត់ផ្ទាល់ខ្លួន',
    tabLabel: 'គណនី',
    group: 'system',
    section: 'system',
    icon: UserCog,
    tileClass: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
    activeRingClass: 'ring-2 ring-indigo-500/30 border-indigo-300 bg-indigo-50/40',
  },
  {
    id: 'settings',
    label: 'ការកំណត់ប្រព័ន្ធ',
    mobileLabel: 'កំណត់ប្រព័ន្ធ',
    tabLabel: 'កំណត់',
    group: 'system',
    section: 'system',
    icon: Settings,
    tileClass: 'bg-slate-100 text-slate-700 border-slate-200/90',
    activeRingClass: 'ring-2 ring-slate-400/40 border-slate-300 bg-slate-100/60',
  },
  {
    id: 'auditlog',
    label: 'Audit Log',
    mobileLabel: 'Audit Log',
    tabLabel: 'Audit Log',
    group: 'system',
    section: 'system',
    icon: ClipboardList,
    tileClass: 'bg-zinc-100 text-zinc-700 border-zinc-200/90',
    activeRingClass: 'ring-2 ring-zinc-400/40 border-zinc-300 bg-zinc-100/60',
  },
];

export function getAllowedNavItems(actor: Employee | UserRole): {
  mainItems: AppNavItem[];
  systemItems: AppNavItem[];
  allAllowed: AppNavItem[];
} {
  const allAllowed = APP_NAV_ITEMS.filter((item) => canUserView(actor, item.id));
  return {
    mainItems: allAllowed.filter((item) => item.group === 'main'),
    systemItems: allAllowed.filter((item) => item.group === 'system'),
    allAllowed,
  };
}

export function getMobileQuickTabs(actor: Employee | UserRole, maxTabs = 3): AppNavItem[] {
  const isManagementOrFinance =
    canUserView(actor, 'payroll') ||
    canUserView(actor, 'dashboard') ||
    canUserView(actor, 'accounting');

  const priorityIds = isManagementOrFinance
    ? [
        'dashboard',
        'scanner',
        'dayoff',
        'accounting',
        'payroll',
        'leaves',
        'payslip',
        'reports',
        'employees',
        'departments',
        'settings',
        'auditlog',
      ]
    : [
        'scanner',
        'leaves',
        'payslip',
        'dayoff',
        'dashboard',
        'accounting',
        'payroll',
        'reports',
        'employees',
        'departments',
        'settings',
        'auditlog',
      ];

  const byId = new Map(APP_NAV_ITEMS.map((item) => [item.id, item]));
  const picked: AppNavItem[] = [];

  for (const id of priorityIds) {
    if (picked.length >= maxTabs) break;
    const item = byId.get(id);
    if (item && canUserView(actor, item.id)) {
      picked.push(item);
    }
  }

  return picked;
}
