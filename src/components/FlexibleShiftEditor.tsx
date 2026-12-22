import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Clock, RotateCcw, Users } from 'lucide-react';
import {
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeWeeklySchedule,
  FlexibleShiftConfig,
  WeekdayKey,
} from '../types';
import {
  DEFAULT_FLEXIBLE_SHIFT_CONFIG,
  WEEKDAY_DEFINITIONS,
  computeShiftDurationMinutes,
  formatTimeHHMM12h,
  formatTimeRange12h,
  sanitizeEmployeeWeeklySchedule,
  sanitizeFlexibleShiftConfig,
  timeHHMMToMinutes,
} from '../services/shifts';
import { useFeedback } from './ui/FeedbackSystem';

interface FlexibleShiftEditorProps {
  empId: string;
  empName?: string;
  value: EmployeeWeeklySchedule;
  employees: Employee[];
  shiftConfig: CompanyShiftConfig;
  dayOffConfig?: DayOffScheduleConfig;
  weeklySchedules: Record<string, EmployeeWeeklySchedule>;
  isEditing: boolean;
  onChange: (next: EmployeeWeeklySchedule) => void;
  onCopyToEmployees?: (
    targetEmpIds: string[],
    sourceSchedule: EmployeeWeeklySchedule
  ) => number;
}

const HOUR_PRESETS = [6, 7, 8, 9] as const;

export function validateFlexibleShiftDraft(
  schedule: EmployeeWeeklySchedule
): string | null {
  if (!schedule.flexibleShift?.enabled) return null;
  const flex = sanitizeFlexibleShiftConfig(schedule.flexibleShift);
  if (!Number.isFinite(flex.requiredHoursPerDay) || flex.requiredHoursPerDay < 1 || flex.requiredHoursPerDay > 16) {
    return 'ចំនួនម៉ោងតម្រូវប្រចាំថ្ងៃត្រូវតែនៅចន្លោះ 1 ដល់ 16 ម៉ោង។';
  }
  const coreStartMin = timeHHMMToMinutes(flex.coreStartTime);
  const coreEndMin = timeHHMMToMinutes(flex.coreEndTime);
  if (coreEndMin <= coreStartMin) {
    return 'ម៉ោងបញ្ចប់ Core Hours ត្រូវតែធំជាងម៉ោងចាប់ផ្តើម Core Hours។';
  }
  const workingDaysCount = WEEKDAY_DEFINITIONS.filter(
    (wd) => schedule.days?.[wd.key]?.isWorkingDay
  ).length;
  if (workingDaysCount === 0) {
    return 'សូមជ្រើសរើសថ្ងៃធ្វើការយ៉ាងតិច ១ ថ្ងៃក្នុងសប្តាហ៍។';
  }
  return null;
}

export const FlexibleShiftEditor: React.FC<FlexibleShiftEditorProps> = ({
  empId,
  empName,
  value,
  employees,
  shiftConfig,
  weeklySchedules,
  isEditing,
  onChange,
  onCopyToEmployees,
}) => {
  const { confirm, toast } = useFeedback();

  const [showCopyEmployeesPanel, setShowCopyEmployeesPanel] = useState(false);
  const [copyEmpSearch, setCopyEmpSearch] = useState('');
  const [copyEmpDept, setCopyEmpDept] = useState('all');
  const [selectedTargetEmpIds, setSelectedTargetEmpIds] = useState<Record<string, boolean>>({});

  const flex = useMemo(
    () =>
      sanitizeFlexibleShiftConfig({
        ...DEFAULT_FLEXIBLE_SHIFT_CONFIG,
        ...value.flexibleShift,
        enabled: true,
      }),
    [value.flexibleShift]
  );

  const coreDurationMinutes = useMemo(
    () => computeShiftDurationMinutes(flex.coreStartTime, flex.coreEndTime),
    [flex.coreStartTime, flex.coreEndTime]
  );

  const validationError = useMemo(() => validateFlexibleShiftDraft(value), [value]);

  const workingDaysCount = useMemo(
    () => WEEKDAY_DEFINITIONS.filter((wd) => value.days?.[wd.key]?.isWorkingDay).length,
    [value.days]
  );
  const totalWeeklyHours = Number((workingDaysCount * flex.requiredHoursPerDay).toFixed(1));

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Active'),
    [employees]
  );
  const selectableEmployees = activeEmployees.length > 0 ? activeEmployees : employees;

  const employeesWithFlexible = useMemo(
    () =>
      selectableEmployees.filter(
        (e) => e.emp_id !== empId && Boolean(weeklySchedules[e.emp_id]?.flexibleShift?.enabled)
      ),
    [selectableEmployees, empId, weeklySchedules]
  );

  const departmentsList = useMemo(() => {
    const set = new Set<string>();
    for (const emp of selectableEmployees) {
      if (emp.department) set.add(emp.department);
    }
    return Array.from(set);
  }, [selectableEmployees]);

  const copyCandidateEmployees = useMemo(
    () =>
      selectableEmployees.filter((e) => {
        if (e.emp_id === empId) return false;
        const matchesDept = copyEmpDept === 'all' || e.department === copyEmpDept;
        const q = copyEmpSearch.trim().toLowerCase();
        const matchesQuery =
          !q ||
          e.name.toLowerCase().includes(q) ||
          e.emp_id.toLowerCase().includes(q) ||
          (e.department || '').toLowerCase().includes(q);
        return matchesDept && matchesQuery;
      }),
    [selectableEmployees, empId, copyEmpDept, copyEmpSearch]
  );

  const selectedCopyCount = useMemo(
    () => Object.values(selectedTargetEmpIds).filter(Boolean).length,
    [selectedTargetEmpIds]
  );

  const updateFlexField = (patch: Partial<FlexibleShiftConfig>) => {
    const nextFlex: FlexibleShiftConfig = {
      ...flex,
      ...patch,
      enabled: true,
    };
    onChange({
      ...value,
      enabled: false,
      flexibleShift: nextFlex,
    });
  };

  const toggleWorkingDay = (key: WeekdayKey, isWorking: boolean) => {
    const existing = value.days[key];
    onChange({
      ...value,
      enabled: false,
      flexibleShift: flex,
      days: {
        ...value.days,
        [key]: {
          ...existing,
          isWorkingDay: isWorking,
        },
      },
    });
  };

  const handleResetDefault = () => {
    const nextDays = { ...value.days };
    for (const wd of WEEKDAY_DEFINITIONS) {
      nextDays[wd.key] = {
        ...nextDays[wd.key],
        isWorkingDay: wd.key !== 'sun',
      };
    }
    onChange({
      ...value,
      enabled: false,
      graceMinutes: shiftConfig.graceMinutes,
      flexibleShift: {
        ...DEFAULT_FLEXIBLE_SHIFT_CONFIG,
        enabled: true,
      },
      days: nextDays,
    });
    toast({
      type: 'info',
      title: 'បានកំណត់ម៉ោងបត់បែនទៅលំនាំដើមវិញ',
      durationMs: 2200,
    });
  };

  const handleCopyFromEmployee = (sourceEmpId: string) => {
    if (!sourceEmpId) return;
    const sourceSchedule = weeklySchedules[sourceEmpId];
    if (!sourceSchedule?.flexibleShift?.enabled) return;
    const cloned = sanitizeEmployeeWeeklySchedule(
      {
        ...sourceSchedule,
        emp_id: empId,
        days: JSON.parse(JSON.stringify(sourceSchedule.days)),
      },
      empId,
      shiftConfig
    );
    cloned.enabled = false;
    onChange(cloned);
    toast({
      type: 'success',
      title: 'បានចម្លងការកំណត់ម៉ោងបត់បែនរួចរាល់',
      durationMs: 2400,
    });
  };

  const handleApplyCopyToEmployees = async () => {
    if (!onCopyToEmployees) return;
    if (validationError) {
      toast({
        type: 'error',
        title: 'ការកំណត់ម៉ោងបត់បែនមិនទាន់ត្រឹមត្រូវ',
        message: validationError,
      });
      return;
    }
    const targets = Object.entries(selectedTargetEmpIds)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (targets.length === 0) return;

    const decision = await confirm({
      title: 'បញ្ជាក់ការចម្លងម៉ោងបត់បែន',
      message: `ការកំណត់ Flexible Shift របស់ ${empName || empId} នឹងត្រូវចម្លងទៅកាន់បុគ្គលិក ${targets.length} នាក់។`,
      tone: 'primary',
      confirmText: `យល់ព្រម ចម្លង (${targets.length} នាក់)`,
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    const count = onCopyToEmployees(targets, value);
    setSelectedTargetEmpIds({});
    setShowCopyEmployeesPanel(false);
    toast({
      type: 'success',
      title: `បានចម្លង Flexible Shift ទៅបុគ្គលិក ${count} នាក់រួចរាល់`,
    });
  };

  const coreInvalid =
    timeHHMMToMinutes(flex.coreEndTime) <= timeHHMMToMinutes(flex.coreStartTime);

  return (
    <div className="p-4 sm:p-5 bg-white space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>កំណត់ម៉ោងធ្វើការបត់បែន (Flexible Shift)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {employeesWithFlexible.length > 0 && (
            <select
              value=""
              onChange={(e) => handleCopyFromEmployee(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-[13px] font-medium text-slate-800 focus:border-indigo-600 focus:outline-none cursor-pointer"
            >
              <option value="">-- យកគំរូពីបុគ្គលិក --</option>
              {employeesWithFlexible.map((emp) => (
                <option key={emp.emp_id} value={emp.emp_id}>
                  {emp.name} ({emp.emp_id})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleResetDefault}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>លំនាំដើម</span>
          </button>

          {isEditing && onCopyToEmployees && (
            <button
              type="button"
              onClick={() => setShowCopyEmployeesPanel((prev) => !prev)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showCopyEmployeesPanel
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>ចម្លងទៅបុគ្គលិកផ្សេង</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Hairline Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-800 bg-slate-100/90 rounded-xl px-4 py-2.5 border border-slate-200 font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            តម្រូវ <strong className="text-indigo-700">{flex.requiredHoursPerDay}h</strong>/ថ្ងៃ
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>
            Core Hours{' '}
            <strong className="text-slate-950">
              {formatTimeRange12h(flex.coreStartTime, flex.coreEndTime)}
            </strong>{' '}
            {!coreInvalid && (
              <span className="text-slate-600 text-xs">
                ({(coreDurationMinutes / 60).toFixed(1)}h)
              </span>
            )}
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="text-emerald-800">{workingDaysCount}</strong> ថ្ងៃ/សប្តាហ៍ (
            <strong className="text-slate-900">{totalWeeklyHours}h</strong>)
          </span>
        </div>
        <span className="text-[12.5px] font-sans text-slate-600">
          Grace {value.graceMinutes ?? shiftConfig.graceMinutes} នាទី
        </span>
      </div>

      {/* Copy To Employees Drawer */}
      {showCopyEmployeesPanel && isEditing && onCopyToEmployees && (
        <div className="rounded-xl border border-indigo-300 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-slate-900">
              ចម្លង Flexible Shift ទៅបុគ្គលិកផ្សេង
            </div>
            <button
              type="button"
              onClick={() => setShowCopyEmployeesPanel(false)}
              className="px-3 py-1 rounded-lg text-[13px] font-semibold text-slate-700 hover:bg-white cursor-pointer"
            >
              បិទ
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="ស្វែងរកឈ្មោះ ឬ ID..."
              value={copyEmpSearch}
              onChange={(e) => setCopyEmpSearch(e.target.value)}
              className="flex-1 min-w-[180px] min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
            <select
              value={copyEmpDept}
              onChange={(e) => setCopyEmpDept(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              <option value="all">នាយកដ្ឋានទាំងអស់</option>
              {departmentsList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 border border-slate-300 rounded-xl bg-white">
            {copyCandidateEmployees.map((emp) => (
              <label
                key={emp.emp_id}
                className="flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-slate-50 cursor-pointer text-sm"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedTargetEmpIds[emp.emp_id])}
                    onChange={(ev) =>
                      setSelectedTargetEmpIds((prev) => ({
                        ...prev,
                        [emp.emp_id]: ev.target.checked,
                      }))
                    }
                    className="w-4 h-4 rounded border-slate-300 accent-indigo-600 cursor-pointer shrink-0"
                  />
                  <span className="font-semibold text-slate-900 truncate">{emp.name}</span>
                  <span className="font-mono text-indigo-700 text-[13px] font-bold shrink-0">
                    {emp.emp_id}
                  </span>
                </span>
                <span className="text-[12.5px] text-slate-600 truncate">{emp.department}</span>
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-mono tabular-nums font-semibold text-slate-800">
              បានជ្រើសរើស {selectedCopyCount} នាក់
            </span>
            <button
              type="button"
              disabled={selectedCopyCount === 0 || Boolean(validationError)}
              onClick={() => void handleApplyCopyToEmployees()}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>អនុវត្តចម្លង ({selectedCopyCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Inputs Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Daily Required Duration */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[13.5px] font-bold text-slate-900">
              ចំនួនម៉ោងតម្រូវប្រចាំថ្ងៃ (Required Hours)
            </label>
            <span className="text-xs font-mono tabular-nums font-bold text-indigo-700">
              {flex.requiredHoursPerDay} ម៉ោង
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="number"
                min={1}
                max={16}
                step={0.5}
                value={flex.requiredHoursPerDay}
                onChange={(e) => {
                  const val = Number.parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    updateFlexField({
                      requiredHoursPerDay: Math.max(1, Math.min(16, Math.round(val * 4) / 4)),
                    });
                  }
                }}
                className="w-full min-h-[42px] pl-3.5 pr-14 py-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums font-bold focus:border-indigo-600 focus:outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                ម៉ោង/ថ្ងៃ
              </span>
            </div>

            <div className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5 shrink-0">
              {HOUR_PRESETS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => updateFlexField({ requiredHoursPerDay: h })}
                  className={`min-h-[36px] px-2.5 rounded-lg text-xs font-mono font-bold transition-colors cursor-pointer ${
                    flex.requiredHoursPerDay === h
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            បុគ្គលិកអាចចូល-ចេញបត់បែន ឱ្យតែបំពេញគ្រប់ {flex.requiredHoursPerDay} ម៉ោង/ថ្ងៃ
            និងមានវត្តមានពេញ Core Hours។
          </p>
        </div>

        {/* Core Hours Range + Grace */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-bold text-slate-900">
              ចន្លោះម៉ោងស្នូល (Core Hours Range)
            </span>
            <span className="text-xs font-mono tabular-nums font-semibold text-slate-600">
              {formatTimeRange12h(flex.coreStartTime, flex.coreEndTime)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ចាប់ផ្តើម Core{' '}
                <span className="font-mono text-indigo-700">
                  ({formatTimeHHMM12h(flex.coreStartTime)})
                </span>
              </label>
              <input
                type="time"
                value={flex.coreStartTime}
                onChange={(e) => updateFlexField({ coreStartTime: e.target.value })}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                បញ្ចប់ Core{' '}
                <span className="font-mono text-indigo-700">
                  ({formatTimeHHMM12h(flex.coreEndTime)})
                </span>
              </label>
              <input
                type="time"
                value={flex.coreEndTime}
                onChange={(e) => updateFlexField({ coreEndTime: e.target.value })}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                អនុគ្រោះយឺត Core (Grace):
              </label>
              <div className="relative w-28">
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={value.graceMinutes ?? shiftConfig.graceMinutes}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      enabled: false,
                      flexibleShift: flex,
                      graceMinutes: Math.max(
                        0,
                        Math.min(120, Math.round(Number(e.target.value) || 0))
                      ),
                    })
                  }
                  className="w-full min-h-[36px] pl-2.5 pr-10 py-1 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] text-slate-500">
                  នាទី
                </span>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={Boolean(flex.allowSplitSessions)}
                onChange={(e) => updateFlexField({ allowSplitSessions: e.target.checked })}
                className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
              />
              <span>អនុញ្ញាតស្កេនបំបែកវគ្គ (Split Sessions)</span>
            </label>
          </div>
        </div>
      </div>

      {/* Working Days Checkboxes */}
      <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13.5px] font-bold text-slate-900">
            ថ្ងៃធ្វើការប្រចាំសប្តាហ៍ (Working Days)
          </span>
          <span className="text-xs text-slate-500">
            ថ្ងៃដែលមិនធីក នឹងក្លាយជាថ្ងៃឈប់សម្រាក (Day Off) ដោយស្វ័យប្រវត្តិ
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {WEEKDAY_DEFINITIONS.map((wd) => {
            const isWorking = Boolean(value.days?.[wd.key]?.isWorkingDay);
            return (
              <label
                key={wd.key}
                className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center gap-2 cursor-pointer select-none transition-colors ${
                  isWorking
                    ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isWorking}
                  onChange={(ev) => toggleWorkingDay(wd.key, ev.target.checked)}
                  className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
                />
                <span className="min-w-0 leading-tight">
                  <span className="block text-xs font-bold">{wd.shortEn}</span>
                  <span className="block text-[11px] opacity-80 truncate">{wd.labelKh}</span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="text-[13.5px] text-rose-700 font-semibold flex items-center gap-2 pt-0.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
};
