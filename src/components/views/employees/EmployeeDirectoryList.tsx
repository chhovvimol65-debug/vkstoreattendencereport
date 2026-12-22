import React from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  Clock,
  Edit,
  Hash,
  KeyRound,
  Lock,
  Mail,
  MonitorSmartphone,
  Phone,
  RotateCcw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wallet,
} from 'lucide-react';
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
import { formatMoney, summarizePermissionDelta } from '../../../utils/helpers';
import {
  getEmployeeAvatarTone,
  getEmployeeInitials,
  getRoleBadgeStyle,
} from './employees.logic';

interface EmployeeDirectoryListProps {
  employeesTotalCount: number;
  filtered: Employee[];
  userRole: UserRole;
  activeShiftConfig: CompanyShiftConfig;
  weeklySchedules: Record<string, EmployeeWeeklySchedule>;
  canEdit: boolean;
  canDelete: boolean;
  canToggle: boolean;
  canResetDevice: boolean;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onOpenEdit: (emp: Employee) => void;
  onResetDevice: (emp: Employee) => void;
  onToggleStatus: (emp: Employee) => void;
  onDeleteEmployee: (emp: Employee) => void;
}

export const EmployeeDirectoryList: React.FC<EmployeeDirectoryListProps> = ({
  employeesTotalCount,
  filtered,
  userRole,
  activeShiftConfig,
  weeklySchedules,
  canEdit,
  canDelete,
  canToggle,
  canResetDevice,
  hasActiveFilters,
  onClearFilters,
  onOpenEdit,
  onResetDevice,
  onToggleStatus,
  onDeleteEmployee,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Directory Summary Strip */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
            <Users className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>បញ្ជីបុគ្គលិក ({filtered.length})</span>
          </span>
          <span className="text-slate-300" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-semibold text-emerald-700 font-mono tabular-nums">
            សកម្ម {filtered.filter((e) => e.status === 'Active').length} នាក់
          </span>
          {filtered.length !== employeesTotalCount && (
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / សរុប {employeesTotalCount} នាក់
            </span>
          )}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>សម្អាតតម្រង</span>
          </button>
        )}
      </div>

      {filtered.length > 0 ? (
        <>
          {/* Mobile Card List (< md) */}
          <div className="md:hidden divide-y divide-slate-200/80">
            {filtered.map((emp) => {
              const isProtectedAccount =
                userRole !== 'Admin' && (emp.role === 'Admin' || emp.role === 'Manager');
              const permDiff = summarizePermissionDelta(emp);
              const isCustomSchedule = Boolean(
                weeklySchedules[emp.emp_id]?.enabled ||
                  weeklySchedules[emp.emp_id]?.flexibleShift?.enabled
              );
              const shiftText = formatShiftModeSummary(
                resolveEmployeeShiftMode(emp),
                activeShiftConfig,
                weeklySchedules[emp.emp_id]
              );

              return (
                <div
                  key={emp.id}
                  className={`p-4 space-y-3.5 transition-colors ${
                    emp.status === 'Inactive' ? 'bg-slate-50/60' : 'bg-white'
                  }`}
                >
                  {/* Card Header: Avatar + Name + ID + Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-xl border flex items-center justify-center font-bold text-base shrink-0 ${getEmployeeAvatarTone(
                          emp
                        )}`}
                      >
                        {getEmployeeInitials(emp.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-base leading-snug truncate">
                          {emp.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 font-mono text-xs font-bold text-indigo-700">
                            <Hash className="w-3 h-3 shrink-0" />
                            <span>{emp.emp_id}</span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-bold ${getRoleBadgeStyle(
                              emp.role
                            )}`}
                          >
                            {emp.role === 'Staff' ? (
                              <Shield className="w-3 h-3 shrink-0" />
                            ) : (
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                            )}
                            <span>{emp.role}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${
                        emp.status === 'Active'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          emp.status === 'Active' ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      <span>{emp.status}</span>
                    </span>
                  </div>

                  {/* Card Details Grid */}
                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50/90 border border-slate-200/70 text-xs">
                    <div className="min-w-0">
                      <div className="text-slate-500 flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>នាយកដ្ឋាន</span>
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5 truncate">
                        {emp.department || '—'}
                      </div>
                    </div>

                    <div className="min-w-0 text-right">
                      <div className="text-slate-500 inline-flex items-center justify-end gap-1 w-full">
                        <Wallet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>ប្រាក់ខែមូលដ្ឋាន</span>
                      </div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
                        {formatMoney(emp.base_salary)}
                      </div>
                    </div>

                    <div className="min-w-0 col-span-2 pt-2 border-t border-slate-200/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <Briefcase className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{emp.position || '—'}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                            isCustomSchedule ? 'text-indigo-700 font-bold' : 'text-slate-600'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{shiftText}</span>
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 col-span-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{emp.phone || '—'}</span>
                      </div>
                      {emp.email && (
                        <div className="inline-flex items-center gap-1 font-mono text-slate-600 truncate max-w-full">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{emp.email}</span>
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 col-span-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2">
                      {emp.role.toLowerCase() === 'admin' ? (
                        <div className="inline-flex items-center gap-1.5 min-w-0 text-indigo-700 font-semibold">
                          <MonitorSmartphone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="truncate">ច្រើនឧបករណ៍ (Admin)</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          <Smartphone
                            className={`w-3.5 h-3.5 shrink-0 ${
                              emp.is_device_bound || emp.bound_device_id
                                ? 'text-emerald-600'
                                : 'text-slate-400'
                            }`}
                          />
                          <span
                            className={`font-semibold truncate ${
                              emp.is_device_bound || emp.bound_device_id
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {emp.is_device_bound || emp.bound_device_id
                              ? `បានចង (${emp.bound_device_label || 'បានផ្ទៀងផ្ទាត់'})`
                              : 'មិនទាន់ចងឧបករណ៍'}
                          </span>
                        </div>
                      )}
                      <div
                        className={`inline-flex items-center gap-1 font-mono ${
                          emp.has_pin || emp.login_pin
                            ? 'text-slate-700 font-semibold'
                            : 'text-amber-800 font-bold'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {emp.has_pin || emp.login_pin ? 'PIN: ••••••' : 'គ្មាន PIN'}
                        </span>
                      </div>
                    </div>

                    {permDiff.totalCustom > 0 && (
                      <div className="col-span-2 text-xs font-mono text-indigo-700 font-semibold">
                        សិទ្ធិកំណត់ផ្ទាល់ (
                        {permDiff.added > 0 ? `+${permDiff.added}` : ''}
                        {permDiff.added > 0 && permDiff.removed > 0 ? ' / ' : ''}
                        {permDiff.removed > 0 ? `-${permDiff.removed}` : ''})
                      </div>
                    )}
                  </div>

                  {/* Mobile Touch Action Bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    {canResetDevice && (emp.is_device_bound || emp.bound_device_id) && (
                      <button
                        type="button"
                        onClick={() => onResetDevice(emp)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {emp.role.toLowerCase() === 'admin'
                            ? 'បិទគ្រប់ឧបករណ៍'
                            : 'Reset ឧបករណ៍'}
                        </span>
                      </button>
                    )}
                    {canEdit && !isProtectedAccount && (
                      <button
                        type="button"
                        onClick={() => onOpenEdit(emp)}
                        className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Edit className="w-4 h-4 shrink-0" />
                        <span>កែសម្រួល</span>
                      </button>
                    )}
                    {canToggle && !isProtectedAccount && (
                      <button
                        type="button"
                        onClick={() => onToggleStatus(emp)}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          emp.status === 'Active'
                            ? 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                            : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        {emp.status === 'Active' ? (
                          <>
                            <UserX className="w-4 h-4 shrink-0" />
                            <span>បិទ</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-4 h-4 shrink-0" />
                            <span>បើក</span>
                          </>
                        )}
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteEmployee(emp)}
                        className="min-h-[42px] min-w-[42px] p-2 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:bg-rose-50 text-slate-600 hover:text-rose-700 inline-flex items-center justify-center cursor-pointer"
                        aria-label={`លុប ${emp.name}`}
                        title="លុប"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    {isProtectedAccount && !canDelete && !canResetDevice && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Admin Only</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Fit-Content Table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/95 text-slate-700 text-xs sm:text-[13px] font-bold border-b border-slate-200">
                  <th className="w-px whitespace-nowrap py-3.5 pl-4 pr-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>កូដ</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-3 min-w-[230px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>ឈ្មោះបុគ្គលិក</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>នាយកដ្ឋាន</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-3 min-w-[180px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>តួនាទី និងវេន</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>សិទ្ធិ</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 px-3 text-right">
                    <span className="inline-flex items-center justify-end gap-1.5 w-full">
                      <Wallet className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>ប្រាក់ខែមូលដ្ឋាន</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>ឧបករណ៍ &amp; PIN</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 px-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>ស្ថានភាព</span>
                    </span>
                  </th>
                  <th className="w-px whitespace-nowrap py-3.5 pl-3 pr-4 text-center">
                    <span className="inline-flex items-center justify-center gap-1.5 w-full">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>សកម្មភាព</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75">
                {filtered.map((emp) => {
                  const isProtectedAccount =
                    userRole !== 'Admin' && (emp.role === 'Admin' || emp.role === 'Manager');
                  const permDiff = summarizePermissionDelta(emp);
                  const isCustomSchedule = Boolean(
                    weeklySchedules[emp.emp_id]?.enabled ||
                      weeklySchedules[emp.emp_id]?.flexibleShift?.enabled
                  );

                  return (
                    <tr
                      key={emp.id}
                      className={`transition-colors hover:bg-indigo-50/35 ${
                        emp.status === 'Inactive' ? 'bg-slate-50/50' : 'bg-white'
                      }`}
                    >
                      {/* Emp ID */}
                      <td className="w-px whitespace-nowrap py-3.5 pl-4 pr-3 align-middle">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-50/80 border border-indigo-200/80 font-mono text-xs font-bold text-indigo-700 tabular-nums">
                          {emp.emp_id}
                        </span>
                      </td>

                      {/* Name + Avatar + Contact */}
                      <td className="py-3.5 px-3 align-middle">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center font-bold text-sm shrink-0 ${getEmployeeAvatarTone(
                              emp
                            )}`}
                          >
                            {getEmployeeInitials(emp.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-[15px] leading-snug truncate">
                              {emp.name}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{emp.phone || '—'}</span>
                              </span>
                              {emp.email && (
                                <span
                                  className="inline-flex items-center gap-1 max-w-[180px] truncate"
                                  title={emp.email}
                                >
                                  <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="truncate">{emp.email}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Department */}
                      <td className="w-px whitespace-nowrap py-3.5 px-3 align-middle">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/80 border border-slate-200/80 text-slate-800 text-xs font-semibold">
                          <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{emp.department || '—'}</span>
                        </span>
                      </td>

                      {/* Position & Shift */}
                      <td className="py-3.5 px-3 align-middle">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <Briefcase className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{emp.position || '—'}</span>
                        </div>
                        <div
                          className={`flex items-center gap-1 text-xs font-mono tabular-nums mt-0.5 whitespace-nowrap ${
                            isCustomSchedule ? 'text-indigo-700 font-bold' : 'text-slate-600'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {formatShiftModeSummary(
                              resolveEmployeeShiftMode(emp),
                              activeShiftConfig,
                              weeklySchedules[emp.emp_id]
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="w-px whitespace-nowrap py-3.5 px-3 align-middle">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${getRoleBadgeStyle(
                            emp.role
                          )}`}
                        >
                          {emp.role === 'Staff' ? (
                            <Shield className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{emp.role}</span>
                        </span>
                        {permDiff.totalCustom > 0 && (
                          <div className="text-xs font-mono tabular-nums text-indigo-700 font-semibold mt-1 whitespace-nowrap">
                            · ផ្ទាល់ (
                            {permDiff.added > 0 ? `+${permDiff.added}` : ''}
                            {permDiff.added > 0 && permDiff.removed > 0 ? ' / ' : ''}
                            {permDiff.removed > 0 ? `-${permDiff.removed}` : ''})
                          </div>
                        )}
                      </td>

                      {/* Base Salary (Right-aligned) */}
                      <td className="w-px whitespace-nowrap py-3.5 px-3 text-right align-middle font-mono tabular-nums font-bold text-slate-900 text-[15px]">
                        {formatMoney(emp.base_salary)}
                      </td>

                      {/* Device & PIN */}
                      <td className="w-px whitespace-nowrap py-3.5 px-3 align-middle">
                        {emp.role.toLowerCase() === 'admin' ? (
                          <div className="text-xs">
                            <span className="font-bold text-indigo-700 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/80">
                              <MonitorSmartphone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>ច្រើនឧបករណ៍ (Admin)</span>
                            </span>
                          </div>
                        ) : emp.is_device_bound || emp.bound_device_id ? (
                          <div className="text-xs">
                            <span className="font-bold text-emerald-700 inline-flex items-center gap-1.5">
                              <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>បានចង</span>
                              <span
                                className="text-slate-600 font-mono font-medium max-w-[140px] truncate"
                                title={emp.bound_device_label || 'បានផ្ទៀងផ្ទាត់'}
                              >
                                · {emp.bound_device_label || 'បានផ្ទៀងផ្ទាត់'}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>មិនទាន់ចង</span>
                          </span>
                        )}
                        {emp.has_pin || emp.login_pin ? (
                          <div className="text-xs text-slate-700 font-mono mt-1 inline-flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>PIN: ••••••</span>
                          </div>
                        ) : (
                          <div className="text-xs text-amber-800 font-semibold mt-1 inline-flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>មិនទាន់មាន PIN</span>
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="w-px whitespace-nowrap py-3.5 px-3 align-middle">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${
                            emp.status === 'Active'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-rose-50 border-rose-200 text-rose-700'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              emp.status === 'Active' ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          <span>{emp.status}</span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="w-px whitespace-nowrap py-3.5 pl-3 pr-4 text-center align-middle">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          {canResetDevice && (emp.is_device_bound || emp.bound_device_id) && (
                            <button
                              type="button"
                              onClick={() => onResetDevice(emp)}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                              title={
                                emp.role.toLowerCase() === 'admin'
                                  ? 'បិទសម័យប្រើប្រាស់គ្រប់ឧបករណ៍ (Admin Only)'
                                  : 'Reset ការចងឧបករណ៍ (Admin Only)'
                              }
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                              <span>Reset</span>
                            </button>
                          )}
                          {canEdit && !isProtectedAccount && (
                            <button
                              type="button"
                              onClick={() => onOpenEdit(emp)}
                              className="min-h-[36px] min-w-[36px] p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer flex items-center justify-center"
                              title="កែសម្រួល"
                              aria-label={`កែសម្រួល ${emp.name}`}
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          {canToggle && !isProtectedAccount && (
                            <button
                              type="button"
                              onClick={() => onToggleStatus(emp)}
                              className={`min-h-[36px] min-w-[36px] p-2 rounded-lg border border-slate-200 bg-white transition-colors cursor-pointer flex items-center justify-center ${
                                emp.status === 'Active'
                                  ? 'text-amber-700 hover:border-amber-300 hover:bg-amber-50'
                                  : 'text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50'
                              }`}
                              title={emp.status === 'Active' ? 'បិទដំណើរការ' : 'បើកដំណើរការ'}
                              aria-label={
                                emp.status === 'Active'
                                  ? `បិទដំណើរការ ${emp.name}`
                                  : `បើកដំណើរការ ${emp.name}`
                              }
                            >
                              {emp.status === 'Active' ? (
                                <UserX className="w-4 h-4" />
                              ) : (
                                <UserCheck className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteEmployee(emp)}
                              className="min-h-[36px] min-w-[36px] p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer flex items-center justify-center"
                              title="លុប"
                              aria-label={`លុប ${emp.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                          {isProtectedAccount && !canDelete && !canResetDevice && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 whitespace-nowrap px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>Admin Only</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="py-14 px-4 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-base font-bold text-slate-900">
              រកមិនឃើញបុគ្គលិកត្រូវនឹងការស្វែងរកទេ
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              សូមសាកល្បងផ្លាស់ប្តូរពាក្យស្វែងរក ឬសម្អាតតម្រងដើម្បីមើលបញ្ជីបុគ្គលិកទាំងអស់។
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>បង្ហាញបុគ្គលិកទាំងអស់វិញ</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
