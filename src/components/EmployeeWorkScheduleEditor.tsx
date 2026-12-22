import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CompanyShiftConfig,
  DailyShiftSlot,
  DayOffScheduleConfig,
  Employee,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
  WeekdayKey,
} from '../types';
import {
  WEEKDAY_DEFINITIONS,
  computeShiftDurationMinutes,
  createDefaultWeeklyScheduleForEmployee,
  formatTimeHHMM12h,
  getDefaultShiftName,
  resolveEmployeeShiftMode,
  sanitizeEmployeeWeeklySchedule,
  summarizeWeeklySchedule,
  validateDayShiftsOverlap,
} from '../services/shifts';
import { useFeedback } from './ui/FeedbackSystem';

interface EmployeeWorkScheduleEditorProps {
  empId: string;
  empName?: string;
  shiftMode: EmployeeShiftMode;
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

function formatOrdinalSlotLabel(index: number): string {
  const n = index + 1;
  if (n === 1) return '1st Check in/out';
  if (n === 2) return '2nd Check in/out';
  if (n === 3) return '3rd Check in/out';
  return `${n}th Check in/out`;
}

export function validateWeeklyScheduleDraft(
  schedule: EmployeeWeeklySchedule
): Partial<Record<WeekdayKey, string>> {
  const errors: Partial<Record<WeekdayKey, string>> = {};
  if (!schedule.enabled) return errors;
  for (const wd of WEEKDAY_DEFINITIONS) {
    const day = schedule.days[wd.key];
    if (!day?.isWorkingDay) continue;
    if (!day.shifts || day.shifts.length === 0) {
      errors[wd.key] = 'ថ្ងៃធ្វើការត្រូវតែមានយ៉ាងតិច ១ Shift។';
      continue;
    }
    const overlapErr = validateDayShiftsOverlap(day.shifts);
    if (overlapErr) {
      errors[wd.key] = overlapErr;
    }
  }
  return errors;
}

export const EmployeeWorkScheduleEditor: React.FC<EmployeeWorkScheduleEditorProps> = ({
  empId,
  empName,
  shiftMode,
  value,
  employees,
  shiftConfig,
  dayOffConfig,
  weeklySchedules,
  isEditing,
  onChange,
  onCopyToEmployees,
}) => {
  const { confirm, toast } = useFeedback();

  const [copyDaySourceKey, setCopyDaySourceKey] = useState<WeekdayKey | null>(null);
  const [copyDayTargets, setCopyDayTargets] = useState<Record<WeekdayKey, boolean>>({
    mon: false,
    tue: false,
    wed: false,
    thu: false,
    fri: false,
    sat: false,
    sun: false,
  });

  const [showCopyEmployeesPanel, setShowCopyEmployeesPanel] = useState<boolean>(false);
  const [copyEmpSearch, setCopyEmpSearch] = useState<string>('');
  const [copyEmpDept, setCopyEmpDept] = useState<string>('all');
  const [selectedTargetEmpIds, setSelectedTargetEmpIds] = useState<Record<string, boolean>>({});

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'Active'),
    [employees]
  );
  const selectableEmployees = activeEmployees.length > 0 ? activeEmployees : employees;

  const employeesWithSchedules = useMemo(
    () =>
      selectableEmployees.filter(
        (e) => e.emp_id !== empId && Boolean(weeklySchedules[e.emp_id]?.enabled)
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

  const copyCandidateEmployees = useMemo(() => {
    return selectableEmployees.filter((e) => {
      if (e.emp_id === empId) return false;
      const matchesDept = copyEmpDept === 'all' || e.department === copyEmpDept;
      const q = copyEmpSearch.trim().toLowerCase();
      const matchesQuery =
        !q ||
        e.name.toLowerCase().includes(q) ||
        e.emp_id.toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q);
      return matchesDept && matchesQuery;
    });
  }, [selectableEmployees, empId, copyEmpDept, copyEmpSearch]);

  const selectedCopyCount = useMemo(
    () => Object.values(selectedTargetEmpIds).filter(Boolean).length,
    [selectedTargetEmpIds]
  );

  const dayValidationErrors = useMemo(() => validateWeeklyScheduleDraft(value), [value]);
  const hasValidationErrors = Object.keys(dayValidationErrors).length > 0;
  const summary = useMemo(() => summarizeWeeklySchedule(value), [value]);

  const toggleWorkingDay = (key: WeekdayKey, isWorking: boolean) => {
    const existingDay = value.days[key];
    const nextShifts: DailyShiftSlot[] =
      isWorking && existingDay.shifts.length === 0
        ? [
            {
              id: 'shift1',
              name: getDefaultShiftName(0),
              startTime: shiftConfig.shift1.startTime,
              endTime: shiftConfig.shift1.endTime,
            },
          ]
        : existingDay.shifts;
    onChange({
      ...value,
      days: {
        ...value.days,
        [key]: {
          isWorkingDay: isWorking,
          shifts: nextShifts,
        },
      },
    });
  };

  const handleUpdateShiftField = (
    dayKey: WeekdayKey,
    shiftIdx: number,
    field: 'name' | 'startTime' | 'endTime',
    nextVal: string
  ) => {
    const day = value.days[dayKey];
    const nextShifts = day.shifts.map((s, idx) =>
      idx === shiftIdx ? { ...s, [field]: nextVal } : s
    );
    onChange({
      ...value,
      days: {
        ...value.days,
        [dayKey]: {
          ...day,
          shifts: nextShifts,
        },
      },
    });
  };

  const handleAddShift = (dayKey: WeekdayKey) => {
    const day = value.days[dayKey];
    const nextIdx = day.shifts.length;
    const lastShift = day.shifts[day.shifts.length - 1];
    let defaultStart = shiftConfig.shift2.startTime;
    let defaultEnd = shiftConfig.shift2.endTime;
    if (lastShift) {
      if (lastShift.endTime === '12:00') {
        defaultStart = '13:00';
        defaultEnd = '21:00';
      } else if (lastShift.endTime < '17:00') {
        defaultStart = '17:00';
        defaultEnd = '21:00';
      } else {
        defaultStart = '18:00';
        defaultEnd = '22:00';
      }
    }
    const nextShift: DailyShiftSlot = {
      id: `shift${nextIdx + 1}`,
      name: getDefaultShiftName(nextIdx),
      startTime: defaultStart,
      endTime: defaultEnd,
    };
    onChange({
      ...value,
      days: {
        ...value.days,
        [dayKey]: {
          isWorkingDay: true,
          shifts: [...day.shifts, nextShift],
        },
      },
    });
  };

  const handleRemoveShift = async (dayKey: WeekdayKey, shiftIdx: number) => {
    const day = value.days[dayKey];
    const wdLabel = WEEKDAY_DEFINITIONS.find((w) => w.key === dayKey)?.labelEn || dayKey;
    const targetSlot = day.shifts[shiftIdx];
    const decision = await confirm({
      title: 'បញ្ជាក់ការលុបវេន (Shift)',
      message: `តើអ្នកចង់លុប "${targetSlot?.name || `Shift ${shiftIdx + 1}`}" នៅថ្ងៃ ${wdLabel} ចេញពីកាលវិភាគមែនទេ?`,
      tone: 'warning',
      confirmText: 'យល់ព្រម លុប Shift',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    const filtered = day.shifts
      .filter((_, idx) => idx !== shiftIdx)
      .map((s, idx) => ({
        ...s,
        id: `shift${idx + 1}`,
      }));
    onChange({
      ...value,
      days: {
        ...value.days,
        [dayKey]: {
          isWorkingDay: filtered.length > 0 ? day.isWorkingDay : false,
          shifts: filtered,
        },
      },
    });
    toast({
      type: 'info',
      title: `បានលុប Shift នៅថ្ងៃ ${wdLabel}`,
      durationMs: 2400,
    });
  };

  const openCopyToDays = (sourceKey: WeekdayKey) => {
    if (copyDaySourceKey === sourceKey) {
      setCopyDaySourceKey(null);
      return;
    }
    setCopyDaySourceKey(sourceKey);
    setCopyDayTargets({
      mon: false,
      tue: false,
      wed: false,
      thu: false,
      fri: false,
      sat: false,
      sun: false,
    });
  };

  const applyCopyToSelectedDays = (sourceKey: WeekdayKey) => {
    const sourceDay = value.days[sourceKey];
    const targetKeys = WEEKDAY_DEFINITIONS.map((w) => w.key).filter(
      (k) => k !== sourceKey && copyDayTargets[k]
    );
    if (targetKeys.length === 0) {
      toast({
        type: 'warning',
        title: 'មិនទាន់បានជ្រើសរើសថ្ងៃគោលដៅ',
        message: 'សូមធីកជ្រើសរើសយ៉ាងតិច ១ ថ្ងៃដើម្បីចម្លងម៉ោងទៅ។',
      });
      return;
    }

    const nextDays = { ...value.days };
    for (const k of targetKeys) {
      nextDays[k] = {
        isWorkingDay: sourceDay.isWorkingDay,
        shifts: sourceDay.shifts.map((s, idx) => ({
          ...s,
          id: `shift${idx + 1}`,
        })),
      };
    }
    onChange({ ...value, days: nextDays });
    setCopyDaySourceKey(null);
    toast({
      type: 'success',
      title: `បានចម្លងម៉ោងទៅកាន់ ${targetKeys.length} ថ្ងៃផ្សេងទៀតរួចរាល់`,
      durationMs: 2600,
    });
  };

  const handleResetDefault = async () => {
    const decision = await confirm({
      title: 'បញ្ជាក់ការកំណត់កាលវិភាគឡើងវិញ',
      message: 'កាលវិភាគប្រចាំថ្ងៃទាំងអស់ (Mon–Sun) នឹងត្រូវកំណត់ទៅតាមលំនាំដើមរបស់ក្រុមហ៊ុន។ តើអ្នកយល់ព្រមទេ?',
      tone: 'warning',
      confirmText: 'យល់ព្រម កំណត់ឡើងវិញ',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    const weeklyOff = empId ? (dayOffConfig?.weeklyDefaults?.[empId] ?? null) : null;
    const def = createDefaultWeeklyScheduleForEmployee(empId, shiftMode, shiftConfig, weeklyOff);
    onChange({
      ...def,
      enabled: true,
    });
    toast({
      type: 'info',
      title: 'បានកំណត់កាលវិភាគទៅលំនាំដើមវិញ',
      durationMs: 2600,
    });
  };

  const handleCopyFromEmployee = async (sourceEmpId: string) => {
    if (!sourceEmpId) return;
    const sourceEmp = employees.find((e) => e.emp_id === sourceEmpId);
    const decision = await confirm({
      title: 'បញ្ជាក់ការចម្លងកាលវិភាគ',
      message: `តើអ្នកចង់យកកាលវិភាគពីបុគ្គលិក "${sourceEmp?.name || sourceEmpId}" មកជំនួសកាលវិភាគបច្ចុប្បន្នមែនទេ?`,
      tone: 'primary',
      confirmText: 'យល់ព្រម ចម្លងចូល',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    const sourceSchedule = weeklySchedules[sourceEmpId];
    if (sourceSchedule) {
      const cloned = sanitizeEmployeeWeeklySchedule(
        {
          ...sourceSchedule,
          emp_id: empId,
          enabled: true,
          days: JSON.parse(JSON.stringify(sourceSchedule.days)),
        },
        empId,
        shiftConfig
      );
      cloned.enabled = true;
      onChange(cloned);
      toast({
        type: 'success',
        title: `បានចម្លងកាលវិភាគពី ${sourceEmp?.name || sourceEmpId} រួចរាល់`,
        durationMs: 2800,
      });
      return;
    }
    if (sourceEmp) {
      const def = createDefaultWeeklyScheduleForEmployee(
        empId,
        resolveEmployeeShiftMode(sourceEmp),
        shiftConfig,
        dayOffConfig?.weeklyDefaults?.[sourceEmp.emp_id] ?? null
      );
      onChange({ ...def, enabled: true });
      toast({
        type: 'success',
        title: `បានទាញយកកាលវិភាគពី ${sourceEmp.name}`,
        durationMs: 2800,
      });
    }
  };

  const handleApplyCopyToEmployees = async () => {
    if (!onCopyToEmployees) return;
    if (hasValidationErrors) {
      toast({
        type: 'error',
        title: 'កាលវិភាគមានម៉ោងជាន់គ្នា',
        message: 'សូមកែតម្រូវម៉ោង Shift ដែលជាន់គ្នាជាមុនសិន មុនពេលចម្លងទៅបុគ្គលិកផ្សេង។',
      });
      return;
    }
    const targets = Object.entries(selectedTargetEmpIds)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (targets.length === 0) {
      toast({
        type: 'warning',
        title: 'មិនទាន់បានជ្រើសរើសបុគ្គលិក',
        message: 'សូមធីកជ្រើសរើសបុគ្គលិកយ៉ាងតិច ១ នាក់។',
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការចម្លងកាលវិភាគទៅបុគ្គលិកផ្សេង',
      message: `កាលវិភាគបច្ចុប្បន្ននឹងត្រូវរក្សាទុក និងចម្លងទៅកាន់បុគ្គលិកចំនួន ${targets.length} នាក់។ តើអ្នកយល់ព្រមទេ?`,
      tone: 'primary',
      confirmText: `យល់ព្រម ចម្លង (${targets.length} នាក់)`,
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    try {
      const count = onCopyToEmployees(targets, value);
      setSelectedTargetEmpIds({});
      setShowCopyEmployeesPanel(false);
      toast({
        type: 'success',
        title: `បានចម្លងកាលវិភាគទៅកាន់បុគ្គលិក ${count} នាក់ដោយជោគជ័យ`,
      });
    } catch (err: unknown) {
      toast({
        type: 'error',
        title: 'មិនអាចចម្លងកាលវិភាគបានទេ',
        message: err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការចម្លងកាលវិភាគ។',
      });
    }
  };

  return (
    <div className="p-4 sm:p-5 bg-white space-y-4">
      {/* Control Toolbar: Grace + Copy From + Reset + Copy To Employees */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3.5 border-b border-slate-200">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
              អនុគ្រោះមកយឺត (Grace)
            </label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={120}
                value={value.graceMinutes ?? shiftConfig.graceMinutes}
                onChange={(e) =>
                  onChange({
                    ...value,
                    graceMinutes: Math.max(
                      0,
                      Math.min(120, Math.round(Number(e.target.value) || 0))
                    ),
                  })
                }
                className="w-full min-h-[42px] pl-3 pr-12 py-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-slate-600">
                នាទី
              </span>
            </div>
          </div>

          {employeesWithSchedules.length > 0 && (
            <div className="min-w-[210px] max-w-[260px]">
              <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
                ចម្លងពីបុគ្គលិកផ្សេង
              </label>
              <select
                value=""
                onChange={(e) => void handleCopyFromEmployee(e.target.value)}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:outline-none cursor-pointer"
              >
                <option value="">-- រើសគំរូកាលវិភាគ --</option>
                {employeesWithSchedules.map((emp) => (
                  <option key={emp.emp_id} value={emp.emp_id}>
                    {emp.name} ({emp.emp_id})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleResetDefault()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>លំនាំដើម</span>
          </button>

          {isEditing && onCopyToEmployees && (
            <button
              type="button"
              onClick={() => setShowCopyEmployeesPanel((prev) => !prev)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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

      {/* Live Tabular Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-sm text-slate-800 bg-slate-100/90 rounded-xl px-4 py-2.5 border border-slate-200 font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            ធ្វើការ <strong className="text-slate-950">{summary.workingDaysCount}/7</strong> ថ្ងៃ
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>
            Day Off <strong className="text-sky-800">{summary.offDaysCount}</strong> ថ្ងៃ
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>
            សរុប <strong className="text-indigo-700">{summary.totalShiftsCount}</strong> Shifts
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span>
            <strong className="text-emerald-800">{summary.totalHoursPerWeek}h</strong>/សប្តាហ៍
          </span>
        </div>
        {summary.workingDayLabels.length > 0 && (
          <span className="text-[13px] text-slate-700 font-semibold">
            {summary.workingDayLabels.join(', ')}
          </span>
        )}
      </div>

      {/* Copy To Other Employees Inline Panel (Edit Mode) */}
      {showCopyEmployeesPanel && isEditing && onCopyToEmployees && (
        <div className="rounded-xl border border-indigo-300 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-700 shrink-0" />
                <span>ចម្លងកាលវិភាគរបស់ {empName || empId} ទៅបុគ្គលិកផ្សេង</span>
              </div>
              <div className="text-[13px] text-slate-700 mt-0.5">
                ជ្រើសរើសបុគ្គលិកដែលត្រូវទទួលយកកាលវិភាគដូចគ្នានេះ
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCopyEmployeesPanel(false)}
              className="px-3 py-1.5 rounded-lg text-[13px] font-semibold text-slate-700 hover:bg-white cursor-pointer"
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
              className="flex-1 min-w-[180px] min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
            <select
              value={copyEmpDept}
              onChange={(e) => setCopyEmpDept(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              <option value="all">នាយកដ្ឋានទាំងអស់</option>
              {departmentsList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const next: Record<string, boolean> = { ...selectedTargetEmpIds };
                copyCandidateEmployees.forEach((e) => {
                  next[e.emp_id] = true;
                });
                setSelectedTargetEmpIds(next);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              រើសទាំងអស់
            </button>
            <button
              type="button"
              onClick={() => setSelectedTargetEmpIds({})}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              សម្អាត
            </button>
          </div>

          <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 border border-slate-300 rounded-xl bg-white">
            {copyCandidateEmployees.length > 0 ? (
              copyCandidateEmployees.map((emp) => (
                <label
                  key={emp.emp_id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer text-sm"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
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
                  <span className="text-[13px] text-slate-600 truncate">{emp.department}</span>
                </label>
              ))
            ) : (
              <div className="py-5 text-center text-sm text-slate-600">
                មិនមានបុគ្គលិកផ្សេងត្រូវនឹងការស្វែងរកទេ
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-mono tabular-nums font-semibold text-slate-800">
              បានជ្រើសរើស {selectedCopyCount} នាក់
            </span>
            <button
              type="button"
              disabled={selectedCopyCount === 0 || hasValidationErrors}
              onClick={() => void handleApplyCopyToEmployees()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>អនុវត្តចម្លង ({selectedCopyCount})</span>
            </button>
          </div>
        </div>
      )}

      {/* Monday - Sunday Daily Schedule List */}
      <div className="rounded-xl border border-slate-300 divide-y divide-slate-200 overflow-hidden">
        {WEEKDAY_DEFINITIONS.map((wd) => {
          const dayCfg = value.days[wd.key];
          const dayErr = dayValidationErrors[wd.key];
          const isWorking = dayCfg.isWorkingDay;
          const dayMinutes = isWorking
            ? dayCfg.shifts.reduce(
                (sum, s) => sum + computeShiftDurationMinutes(s.startTime, s.endTime),
                0
              )
            : 0;
          const isCopyPopoverOpen = copyDaySourceKey === wd.key;

          return (
            <div
              key={wd.key}
              className={`p-3.5 sm:px-4 transition-colors ${
                dayErr ? 'bg-rose-50/40' : isWorking ? 'bg-white' : 'bg-slate-50/90'
              }`}
            >
              {/* Day Header Row */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[38px]">
                  <input
                    type="checkbox"
                    checked={isWorking}
                    onChange={(ev) => toggleWorkingDay(wd.key, ev.target.checked)}
                    className="w-4.5 h-4.5 rounded border-slate-400 accent-indigo-600 cursor-pointer shrink-0"
                  />
                  <span className="flex items-baseline gap-2">
                    <span
                      className={`text-sm sm:text-[15px] font-bold ${
                        isWorking ? 'text-slate-900' : 'text-slate-600'
                      }`}
                    >
                      {wd.labelEn}
                    </span>
                    <span className="text-[13px] text-slate-600 font-medium">
                      ({wd.labelKh})
                    </span>
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {isWorking ? (
                    <span className="text-[13px] font-mono tabular-nums font-bold text-slate-700">
                      {dayCfg.shifts.length} Shift · {(dayMinutes / 60).toFixed(1)}h
                    </span>
                  ) : (
                    <span className="text-[13px] font-bold text-sky-800">
                      Day Off (ថ្ងៃឈប់សម្រាក)
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => openCopyToDays(wd.key)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    title="ចម្លងម៉ោងថ្ងៃនេះទៅថ្ងៃផ្សេង"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>ចម្លងទៅថ្ងៃផ្សេង</span>
                  </button>

                  {isWorking && (
                    <button
                      type="button"
                      onClick={() => handleAddShift(wd.key)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>បន្ថែម Shift</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Copy to Other Days Drawer */}
              {isCopyPopoverOpen && (
                <div className="mt-3 p-3 rounded-xl border border-indigo-300 bg-indigo-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[13px] font-bold text-slate-800">ចម្លងទៅ៖</span>
                    {WEEKDAY_DEFINITIONS.filter((other) => other.key !== wd.key).map((other) => (
                      <label
                        key={other.key}
                        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-800 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(copyDayTargets[other.key])}
                          onChange={(ev) =>
                            setCopyDayTargets((prev) => ({
                              ...prev,
                              [other.key]: ev.target.checked,
                            }))
                          }
                          className="w-4 h-4 rounded border-slate-400 accent-indigo-600 cursor-pointer"
                        />
                        <span>{other.shortEn}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCopyDaySourceKey(null)}
                      className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 text-[13px] font-semibold cursor-pointer"
                    >
                      បិទ
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCopyToSelectedDays(wd.key)}
                      className="min-h-[36px] px-3.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[13px] font-bold cursor-pointer"
                    >
                      អនុវត្តចម្លង
                    </button>
                  </div>
                </div>
              )}

              {/* Shift Time Slots for Working Day */}
              {isWorking ? (
                <div className="mt-3 space-y-2.5 pl-0 sm:pl-6">
                  {dayCfg.shifts.map((slot, idx) => {
                    const slotMins = computeShiftDurationMinutes(slot.startTime, slot.endTime);
                    return (
                      <div
                        key={`${wd.key}_${idx}`}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-bold text-slate-900">
                              {formatOrdinalSlotLabel(idx)} <span className="text-rose-600">*</span>
                            </span>
                            <input
                              type="text"
                              value={slot.name}
                              onChange={(ev) =>
                                handleUpdateShiftField(wd.key, idx, 'name', ev.target.value)
                              }
                              placeholder={getDefaultShiftName(idx)}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[13.5px] text-slate-900 w-32 sm:w-36 focus:border-indigo-600 focus:outline-none"
                            />
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[13px] font-mono tabular-nums font-bold text-slate-700">
                              {(slotMins / 60).toFixed(1)}h
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleRemoveShift(wd.key, idx)}
                              title="លុប Shift នេះ"
                              aria-label="លុប Shift នេះ"
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="flex items-center gap-2.5">
                            <span className="text-[13px] font-bold text-slate-700 uppercase w-8 shrink-0">
                              IN
                            </span>
                            <input
                              type="time"
                              value={slot.startTime}
                              onChange={(ev) =>
                                handleUpdateShiftField(wd.key, idx, 'startTime', ev.target.value)
                              }
                              className="flex-1 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                            />
                            <span className="text-[12.5px] font-mono tabular-nums font-bold text-indigo-700 whitespace-nowrap shrink-0">
                              {formatTimeHHMM12h(slot.startTime)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-[13px] font-bold text-slate-700 uppercase w-8 shrink-0">
                              OUT
                            </span>
                            <input
                              type="time"
                              value={slot.endTime}
                              onChange={(ev) =>
                                handleUpdateShiftField(wd.key, idx, 'endTime', ev.target.value)
                              }
                              className="flex-1 min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                            />
                            <span className="text-[12.5px] font-mono tabular-nums font-bold text-indigo-700 whitespace-nowrap shrink-0">
                              {formatTimeHHMM12h(slot.endTime)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {dayErr && (
                    <div
                      role="alert"
                      className="text-[13.5px] text-rose-700 font-semibold flex items-center gap-1.5 pt-1"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                      <span>{dayErr}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-1.5 pl-0 sm:pl-7 text-[13px] text-slate-600">
                  ថ្ងៃឈប់សម្រាក — មិនអនុញ្ញាតឱ្យ Scan និងមិនរាប់ជាថ្ងៃអវត្តមាន (Absent) ទេ
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
