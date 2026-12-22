import React from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  History,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import type {
  AttendanceRecord,
  CompanyShiftConfig,
  EmployeeShiftMode,
  ShiftId,
} from '../../../types';
import {
  formatClockString12h,
  formatTimeRange12h,
  type FlexibleAttendanceEvaluation,
  type ResolvedEmployeeDateSchedule,
} from '../../../services/shifts';
import type { ScannerShiftState } from './scanner.logic';

interface ScannerScheduleSidebarProps {
  todaySchedule: ResolvedEmployeeDateSchedule;
  empShiftMode: EmployeeShiftMode;
  activeShiftConfig: CompanyShiftConfig;
  shiftState: ScannerShiftState;
  flexibleEval: FlexibleAttendanceEvaluation | null;
  effectiveTodayRecords: AttendanceRecord[];
  latestActivityRecord: AttendanceRecord | undefined;
  isFinished: boolean;
  isCheckingOutOpenShift: boolean;
  targetShiftId: ShiftId;
  onSelectShift: (shiftId: ShiftId) => void;
}

export const ScannerScheduleSidebar: React.FC<ScannerScheduleSidebarProps> = ({
  todaySchedule,
  empShiftMode,
  activeShiftConfig,
  shiftState,
  flexibleEval,
  effectiveTodayRecords,
  latestActivityRecord,
  isFinished,
  isCheckingOutOpenShift,
  targetShiftId,
  onSelectShift,
}) => {
  const modeSummary = todaySchedule.isFlexibleShift
    ? 'ម៉ោងបត់បែន (Flex Shift)'
    : todaySchedule.isCustomWeeklySchedule
      ? 'កាលវិភាគប្រចាំសប្តាហ៍'
      : empShiftMode === 'both'
        ? '២ វេន (ព្រឹក + រសៀល)'
        : empShiftMode === 'shift2'
          ? activeShiftConfig.shift2.name
          : activeShiftConfig.shift1.name;

  const getSlotStatusBadge = (
    state: 'pending' | 'waiting' | 'checked_in' | 'completed' | 'missed',
    isPastWarningCutoff?: boolean
  ) => {
    switch (state) {
      case 'completed':
        return {
          label: 'រួចរាល់',
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        };
      case 'checked_in':
        return {
          label: 'កំពុងធ្វើការ',
          cls: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        };
      case 'waiting':
        return {
          label: 'រង់ចាំម៉ោង',
          cls: 'bg-amber-100 text-amber-800 border-amber-200',
        };
      case 'missed':
        return {
          label: 'ផុតម៉ោង',
          cls: 'bg-slate-100 text-slate-600 border-slate-200',
        };
      default:
        return isPastWarningCutoff
          ? {
              label: 'យឺត · ស្កេនបាន',
              cls: 'bg-amber-100 text-amber-800 border-amber-200',
            }
          : {
              label: 'អាចស្កេនបាន',
              cls: 'bg-sky-100 text-sky-800 border-sky-200',
            };
    }
  };

  const validRecords = effectiveTodayRecords.filter(
    (r) => r.log_id !== 'DAY-OFF' && r.status !== 'On Leave'
  );

  return (
    <aside className="lg:col-span-5 space-y-4">
      {/* Today's Shift Plan Card */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                កាលវិភាគថ្ងៃនេះ
              </h3>
              <p className="text-xs text-slate-500 truncate">{modeSummary}</p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-500 shrink-0">
            {todaySchedule.dateStr}
          </span>
        </div>

        {/* Flexible Shift Progress Panel */}
        {todaySchedule.isFlexibleShift && todaySchedule.flexibleConfig && flexibleEval ? (
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Core Hours: {formatTimeRange12h(flexibleEval.coreStartTime, flexibleEval.coreEndTime)}</span>
              </span>
              <span className="text-xs font-bold text-indigo-700">
                {flexibleEval.workedHours}h / {flexibleEval.requiredHoursPerDay}h
              </span>
            </div>

            <progress
              max={100}
              value={Math.min(100, Math.max(0, flexibleEval.completionPercent))}
              className={`w-full h-2.5 rounded-full overflow-hidden bg-indigo-100 [&::-webkit-progress-bar]:bg-indigo-100 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full ${
                flexibleEval.isValidAttendance
                  ? '[&::-webkit-progress-value]:bg-emerald-600 [&::-moz-progress-bar]:bg-emerald-600'
                  : '[&::-webkit-progress-value]:bg-indigo-600 [&::-moz-progress-bar]:bg-indigo-600'
              }`}
            />

            <p className="text-xs text-slate-700 leading-relaxed">
              {flexibleEval.validityReasonKh}
              {flexibleEval.targetCheckOutTime && (
                <span className="block text-indigo-700 font-semibold mt-1">
                  គោលដៅ Check-Out: {formatClockString12h(flexibleEval.targetCheckOutTime)}
                </span>
              )}
            </p>
          </div>
        ) : todaySchedule.isDayOff && shiftState.slots.length === 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs font-semibold text-amber-900">
            {todaySchedule.dayOffReason || 'ថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍ (Day Off)'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {shiftState.slots.map((slot) => {
              const badge = getSlotStatusBadge(slot.state, slot.isPastWarningCutoff);
              const isSelected = slot.shiftId === targetShiftId;
              const isSelectable =
                slot.state === 'pending' && !isCheckingOutOpenShift && !isFinished;

              return (
                <button
                  key={slot.shiftId}
                  type="button"
                  disabled={!isSelectable}
                  onClick={() => isSelectable && onSelectShift(slot.shiftId)}
                  className={`w-full text-left rounded-2xl border p-3 transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/20'
                      : 'border-slate-200 bg-slate-50/60'
                  } ${isSelectable ? 'hover:border-indigo-300 cursor-pointer' : 'cursor-default'}`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {slot.def.name}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 pl-5">
                      {formatTimeRange12h(slot.def.startTime, slot.def.endTime)}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold shrink-0 ${badge.cls}`}
                  >
                    {slot.state === 'completed' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : slot.state === 'missed' || slot.state === 'waiting' ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    <span>{badge.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Today's Attendance Logs Card */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                កំណត់ត្រាវត្តមានថ្ងៃនេះ
              </h3>
              <p className="text-xs text-slate-500">
                {validRecords.length > 0
                  ? `មាន ${validRecords.length} កំណត់ត្រាសម្រាប់ថ្ងៃនេះ`
                  : 'មិនទាន់មានកំណត់ត្រាស្កេនថ្ងៃនេះទេ'}
              </p>
            </div>
          </div>
        </div>

        {validRecords.length > 0 ? (
          <div className="space-y-2.5">
            {validRecords.map((rec) => {
              const isLatest = latestActivityRecord?.log_id === rec.log_id;
              return (
                <div
                  key={rec.log_id || rec.id}
                  className={`rounded-xl border p-3 space-y-1.5 ${
                    isLatest
                      ? 'border-slate-300 bg-slate-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      {rec.shift_label || rec.shift_id || 'វេនធ្វើការ'}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                        rec.status === 'Late'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {rec.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 pt-1">
                    <div>
                      <span className="text-slate-500 block text-[11px]">ចូល (In)</span>
                      <span className="font-mono font-bold">
                        {formatClockString12h(rec.check_in)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[11px]">ចេញ (Out)</span>
                      <span className="font-mono font-bold">
                        {rec.check_out ? formatClockString12h(rec.check_out) : 'កំពុងធ្វើការ'}
                      </span>
                    </div>
                  </div>

                  {(rec.work_hours || rec.late_minutes || rec.early_leave_minutes) ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-600">
                      {typeof rec.work_hours === 'number' && rec.work_hours > 0 && (
                        <span>សរុប: {rec.work_hours.toFixed(2)}h</span>
                      )}
                      {typeof rec.late_minutes === 'number' && rec.late_minutes > 0 && (
                        <span className="text-amber-700 font-semibold">
                          យឺត {rec.late_minutes} នាទី
                        </span>
                      )}
                      {typeof rec.early_leave_minutes === 'number' &&
                        rec.early_leave_minutes > 0 && (
                          <span className="text-rose-700 font-semibold">
                            ចេញមុន {rec.early_leave_minutes} នាទី
                          </span>
                        )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-6 text-center text-xs text-slate-500">
            កំណត់ត្រាចូល និងចេញរបស់អ្នកនឹងបង្ហាញនៅទីនេះបន្ទាប់ពីស្កេន QR Code។
          </div>
        )}
      </section>
    </aside>
  );
};
