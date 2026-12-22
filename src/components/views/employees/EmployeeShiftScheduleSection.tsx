import React from 'react';
import { Clock } from 'lucide-react';
import {
  CompanyShiftConfig,
  DayOffScheduleConfig,
  Employee,
  EmployeeShiftMode,
  EmployeeWeeklySchedule,
} from '../../../types';
import {
  DEFAULT_FLEXIBLE_SHIFT_CONFIG,
  formatEmployeeWeeklyScheduleSummary,
  formatFlexibleShiftSummary,
  formatTimeHHMM12h,
  formatTimeRange12h,
} from '../../../services/shifts';
import { EmployeeWorkScheduleEditor } from '../../EmployeeWorkScheduleEditor';
import { FlexibleShiftEditor } from '../../FlexibleShiftEditor';
import { FormFieldError } from '../../ui/FeedbackSystem';

interface EmployeeShiftScheduleSectionProps {
  empId: string;
  empName: string;
  editingId: string | null;
  employees: Employee[];
  activeShiftConfig: CompanyShiftConfig;
  dayOffConfig?: DayOffScheduleConfig;
  weeklySchedules: Record<string, EmployeeWeeklySchedule>;
  shiftAssignment: EmployeeShiftMode;
  weeklyDraft: EmployeeWeeklySchedule;
  weeklyScheduleError?: string;
  canAdd: boolean;
  canEdit: boolean;
  isShiftEditorOpen: boolean;
  editShift1Start: string;
  editShift1End: string;
  editShift2Start: string;
  editShift2End: string;
  editGraceMinutes: number;
  editCutoffMinutes: number;
  editOpenBeforeMinutes: number;
  onUpdateShiftConfig?: (config: CompanyShiftConfig) => CompanyShiftConfig;
  onSaveWeeklySchedule?: (
    empId: string,
    schedule: EmployeeWeeklySchedule
  ) => EmployeeWeeklySchedule | void;
  onCopyWeeklySchedule?: (
    sourceEmpId: string,
    targetEmpIds: string[],
    sourceSchedule: EmployeeWeeklySchedule
  ) => number;
  onChangeWeeklyDraft: (next: EmployeeWeeklySchedule) => void;
  onClearWeeklyScheduleError: () => void;
  onChangeShiftAssignment: (mode: EmployeeShiftMode) => void;
  onToggleShiftEditorOpen: () => void;
  onCloseShiftEditor: () => void;
  onChangeEditShift1Start: (val: string) => void;
  onChangeEditShift1End: (val: string) => void;
  onChangeEditShift2Start: (val: string) => void;
  onChangeEditShift2End: (val: string) => void;
  onChangeEditGraceMinutes: (val: number) => void;
  onChangeEditCutoffMinutes: (val: number) => void;
  onChangeEditOpenBeforeMinutes: (val: number) => void;
  onSaveGlobalShiftHours: () => void;
}

export const EmployeeShiftScheduleSection: React.FC<EmployeeShiftScheduleSectionProps> = ({
  empId,
  empName,
  editingId,
  employees,
  activeShiftConfig,
  dayOffConfig,
  weeklySchedules,
  shiftAssignment,
  weeklyDraft,
  weeklyScheduleError,
  canAdd,
  canEdit,
  isShiftEditorOpen,
  editShift1Start,
  editShift1End,
  editShift2Start,
  editShift2End,
  editGraceMinutes,
  editCutoffMinutes,
  editOpenBeforeMinutes,
  onUpdateShiftConfig,
  onSaveWeeklySchedule,
  onCopyWeeklySchedule,
  onChangeWeeklyDraft,
  onClearWeeklyScheduleError,
  onChangeShiftAssignment,
  onToggleShiftEditorOpen,
  onCloseShiftEditor,
  onChangeEditShift1Start,
  onChangeEditShift1End,
  onChangeEditShift2Start,
  onChangeEditShift2End,
  onChangeEditGraceMinutes,
  onChangeEditCutoffMinutes,
  onChangeEditOpenBeforeMinutes,
  onSaveGlobalShiftHours,
}) => {
  return (
    <div className="rounded-2xl border border-slate-300 bg-slate-50/60 overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-100/90 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>ម៉ោងធ្វើការ និងវេន (Work Shift Schedule)</span>
          </div>
          <div className="text-[13px] text-slate-700 mt-0.5 font-mono tabular-nums font-medium">
            {weeklyDraft.flexibleShift?.enabled
              ? formatFlexibleShiftSummary(weeklyDraft)
              : weeklyDraft.enabled
                ? formatEmployeeWeeklyScheduleSummary(weeklyDraft)
                : `${activeShiftConfig.shift1.name}: ${formatTimeRange12h(activeShiftConfig.shift1.startTime, activeShiftConfig.shift1.endTime)} · ${activeShiftConfig.shift2.name}: ${formatTimeRange12h(activeShiftConfig.shift2.startTime, activeShiftConfig.shift2.endTime)} · យឺតអនុគ្រោះ ${activeShiftConfig.graceMinutes} នាទី`}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSaveWeeklySchedule && (
            <div className="inline-flex flex-wrap rounded-xl border border-slate-300 bg-white p-1 gap-0.5">
              <button
                type="button"
                onClick={() => {
                  onCloseShiftEditor();
                  onChangeWeeklyDraft({
                    ...weeklyDraft,
                    emp_id: empId.trim(),
                    enabled: true,
                    flexibleShift: weeklyDraft.flexibleShift
                      ? { ...weeklyDraft.flexibleShift, enabled: false }
                      : undefined,
                  });
                }}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  weeklyDraft.enabled && !weeklyDraft.flexibleShift?.enabled
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                កាលវិភាគប្រចាំថ្ងៃ (Mon–Sun)
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseShiftEditor();
                  onChangeWeeklyDraft({
                    ...weeklyDraft,
                    emp_id: empId.trim(),
                    enabled: false,
                    flexibleShift: {
                      ...(weeklyDraft.flexibleShift || DEFAULT_FLEXIBLE_SHIFT_CONFIG),
                      enabled: true,
                    },
                  });
                }}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  weeklyDraft.flexibleShift?.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                ម៉ោងបត់បែន (Flexible)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeWeeklyDraft({
                    ...weeklyDraft,
                    enabled: false,
                    flexibleShift: weeklyDraft.flexibleShift
                      ? { ...weeklyDraft.flexibleShift, enabled: false }
                      : undefined,
                  })
                }
                className={`min-h-[36px] px-3 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
                  !weeklyDraft.enabled && !weeklyDraft.flexibleShift?.enabled
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                ម៉ោងវេនរួម (Fixed)
              </button>
            </div>
          )}

          {!weeklyDraft.enabled &&
            !weeklyDraft.flexibleShift?.enabled &&
            onUpdateShiftConfig &&
            (canAdd || canEdit) && (
              <button
                type="button"
                onClick={onToggleShiftEditorOpen}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isShiftEditorOpen ? 'បិទការកែម៉ោងវេន' : 'កែម៉ោងវេនរួម (Edit Shifts)'}
              </button>
            )}
        </div>
      </div>

      {weeklyDraft.flexibleShift?.enabled && onSaveWeeklySchedule ? (
        <>
          <FlexibleShiftEditor
            empId={empId.trim()}
            empName={empName.trim()}
            value={weeklyDraft}
            employees={employees}
            shiftConfig={activeShiftConfig}
            dayOffConfig={dayOffConfig}
            weeklySchedules={weeklySchedules}
            isEditing={Boolean(editingId)}
            onChange={(next) => {
              onChangeWeeklyDraft(next);
              if (weeklyScheduleError) {
                onClearWeeklyScheduleError();
              }
            }}
            onCopyToEmployees={
              onCopyWeeklySchedule
                ? (targets, sourceSched) => {
                    const cleanId = empId.trim();
                    onSaveWeeklySchedule(cleanId, sourceSched);
                    return onCopyWeeklySchedule(cleanId, targets, sourceSched);
                  }
                : undefined
            }
          />
          {weeklyScheduleError && (
            <div className="px-4 pb-3 bg-white">
              <FormFieldError message={weeklyScheduleError} />
            </div>
          )}
        </>
      ) : weeklyDraft.enabled && onSaveWeeklySchedule ? (
        <>
          <EmployeeWorkScheduleEditor
            empId={empId.trim()}
            empName={empName.trim()}
            shiftMode={shiftAssignment}
            value={weeklyDraft}
            employees={employees}
            shiftConfig={activeShiftConfig}
            dayOffConfig={dayOffConfig}
            weeklySchedules={weeklySchedules}
            isEditing={Boolean(editingId)}
            onChange={(next) => {
              onChangeWeeklyDraft(next);
              if (weeklyScheduleError) {
                onClearWeeklyScheduleError();
              }
            }}
            onCopyToEmployees={
              onCopyWeeklySchedule
                ? (targets, sourceSched) => {
                    const cleanId = empId.trim();
                    onSaveWeeklySchedule(cleanId, sourceSched);
                    return onCopyWeeklySchedule(cleanId, targets, sourceSched);
                  }
                : undefined
            }
          />
          {weeklyScheduleError && (
            <div className="px-4 pb-3 bg-white">
              <FormFieldError message={weeklyScheduleError} />
            </div>
          )}
        </>
      ) : (
        <>
          {isShiftEditorOpen && onUpdateShiftConfig && (
            <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="text-[13px] text-slate-700 font-medium">
                កំណត់ម៉ោងវេនទី ១ និងវេនទី ២ រួមសម្រាប់ប្រព័ន្ធ (ប្រើសម្រាប់កំណត់ការ Scan និងម៉ោងមកយឺត)៖
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-300 bg-white p-3.5 space-y-2.5">
                  <div className="text-sm font-bold text-slate-900">
                    {activeShiftConfig.shift1.name} (ព្រឹក / Shift 1)
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                        ម៉ោងចូល{' '}
                        <span className="font-mono text-indigo-700">
                          ({formatTimeHHMM12h(editShift1Start)})
                        </span>
                      </label>
                      <input
                        type="time"
                        value={editShift1Start}
                        onChange={(ev) => onChangeEditShift1Start(ev.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                        ម៉ោងចេញ{' '}
                        <span className="font-mono text-indigo-700">
                          ({formatTimeHHMM12h(editShift1End)})
                        </span>
                      </label>
                      <input
                        type="time"
                        value={editShift1End}
                        onChange={(ev) => onChangeEditShift1End(ev.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-300 bg-white p-3.5 space-y-2.5">
                  <div className="text-sm font-bold text-slate-900">
                    {activeShiftConfig.shift2.name} (រសៀល / Shift 2)
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                        ម៉ោងចូល{' '}
                        <span className="font-mono text-indigo-700">
                          ({formatTimeHHMM12h(editShift2Start)})
                        </span>
                      </label>
                      <input
                        type="time"
                        value={editShift2Start}
                        onChange={(ev) => onChangeEditShift2Start(ev.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                        ម៉ោងចេញ{' '}
                        <span className="font-mono text-indigo-700">
                          ({formatTimeHHMM12h(editShift2End)})
                        </span>
                      </label>
                      <input
                        type="time"
                        value={editShift2End}
                        onChange={(ev) => onChangeEditShift2End(ev.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    នាទីអនុគ្រោះយឺត (Grace)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={editGraceMinutes}
                    onChange={(ev) => onChangeEditGraceMinutes(Number(ev.target.value))}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    Cutoff បិទវេន១ (នាទី)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={480}
                    value={editCutoffMinutes}
                    onChange={(ev) => onChangeEditCutoffMinutes(Number(ev.target.value))}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                    បើកមុនវេន២ (នាទី)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={editOpenBeforeMinutes}
                    onChange={(ev) => onChangeEditOpenBeforeMinutes(Number(ev.target.value))}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={onSaveGlobalShiftHours}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  រក្សាទុកម៉ោងវេន
                </button>
              </div>
            </div>
          )}

          <div className="p-4 bg-white grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  mode: 'shift1' as const,
                  title: activeShiftConfig.shift1.name,
                  hours: formatTimeRange12h(
                    activeShiftConfig.shift1.startTime,
                    activeShiftConfig.shift1.endTime
                  ),
                  rule: 'Scan ១ ដង = 1.0 ថ្ងៃ',
                },
                {
                  mode: 'shift2' as const,
                  title: activeShiftConfig.shift2.name,
                  hours: formatTimeRange12h(
                    activeShiftConfig.shift2.startTime,
                    activeShiftConfig.shift2.endTime
                  ),
                  rule: 'Scan ១ ដង = 1.0 ថ្ងៃ',
                },
                {
                  mode: 'both' as const,
                  title: 'ទាំង ២ វេន (ព្រឹក+រសៀល)',
                  hours: `${formatTimeRange12h(activeShiftConfig.shift1.startTime, activeShiftConfig.shift1.endTime)} & ${formatTimeRange12h(activeShiftConfig.shift2.startTime, activeShiftConfig.shift2.endTime)}`,
                  rule: 'Scan ២ ដង · 0.5 ថ្ងៃ/វេន',
                },
              ]
            ).map((opt) => {
              const selected = shiftAssignment === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onChangeShiftAssignment(opt.mode)}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50/70'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-bold ${
                        selected ? 'text-indigo-950' : 'text-slate-900'
                      }`}
                    >
                      {opt.title}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        selected ? 'border-indigo-600' : 'border-slate-400'
                      }`}
                    >
                      {selected && <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />}
                    </span>
                  </div>
                  <div className="text-[13px] font-mono tabular-nums text-slate-700 mt-1">
                    {opt.hours}
                  </div>
                  <div
                    className={`text-[13px] font-mono tabular-nums mt-1 ${
                      selected ? 'text-indigo-700 font-bold' : 'text-slate-600'
                    }`}
                  >
                    {opt.rule}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
