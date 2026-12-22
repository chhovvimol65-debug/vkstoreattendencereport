import React from 'react';
import {
  Clock,
  FlaskConical,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { Employee } from '../../../types';
import type { ScannerShiftState } from './scanner.logic';

interface ScannerEmployeeHeaderProps {
  emp: Employee | undefined;
  headerStatusText: string;
  shiftState: ScannerShiftState;
  isFinished: boolean;
  isCheckedIn: boolean;
}

export const ScannerEmployeeHeader: React.FC<ScannerEmployeeHeaderProps> = ({
  emp,
  headerStatusText,
  shiftState,
  isFinished,
  isCheckedIn,
}) => {
  const empInitials = (emp?.name || 'VK')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  const statusToneClass = shiftState.isDayOff && !isCheckedIn
    ? 'bg-amber-500/20 text-amber-200 border-amber-400/30'
    : isFinished
      ? shiftState.allAssignedCompleted
        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
        : 'bg-slate-500/30 text-slate-200 border-slate-400/30'
      : isCheckedIn
        ? 'bg-indigo-500/25 text-indigo-100 border-indigo-400/40'
        : 'bg-white/10 text-slate-100 border-white/20';

  return (
    <div className="bg-slate-900 text-white px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-2xl bg-indigo-500/25 border border-indigo-400/30 text-indigo-100 font-bold text-sm flex items-center justify-center shrink-0">
          {empInitials || <UserCheck className="w-5 h-5" />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-white truncate">
              {emp?.name || 'បុគ្គលិក'}
            </h2>
            {emp?.emp_id && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/10 text-slate-300 border border-white/10">
                {emp.emp_id}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300 truncate mt-0.5">
            {[emp?.department, emp?.position].filter(Boolean).join(' · ') || 'ប្រព័ន្ធស្កេនវត្តមាន'}
          </p>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 shrink-0">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap ${statusToneClass}`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>{headerStatusText}</span>
        </span>
        {shiftState.requiredShiftsCount > 1 && (
          <span className="text-[11px] text-slate-400 font-medium">
            ទម្ងន់ថ្ងៃនេះ: {shiftState.totalEarnedDayWeight} / 1 ថ្ងៃ
          </span>
        )}
      </div>
    </div>
  );
};

interface ScannerClockAndGpsStripProps {
  currentTime: string;
  hasCompanyCoords: boolean;
  isLocating: boolean;
  isLocationReady: boolean;
  distance: number | null;
  allowedRadius: number;
  roundedAccuracy: number | null;
  isAccuracyValid: boolean;
  maxAccuracyMeters: number;
  isStaff: boolean;
  simulationMode: boolean;
  onCaptureLocation: () => void;
  onToggleSimulationMode: () => void;
}

export const ScannerClockAndGpsStrip: React.FC<ScannerClockAndGpsStripProps> = ({
  currentTime,
  hasCompanyCoords,
  isLocating,
  isLocationReady,
  distance,
  allowedRadius,
  roundedAccuracy,
  isAccuracyValid,
  maxAccuracyMeters,
  isStaff,
  simulationMode,
  onCaptureLocation,
  onToggleSimulationMode,
}) => {
  const gpsCardTone = !hasCompanyCoords
    ? 'border-amber-200 bg-amber-50/70'
    : isLocationReady
      ? 'border-emerald-200 bg-emerald-50/70'
      : 'border-slate-200 bg-slate-50';

  const gpsText = !hasCompanyCoords
    ? 'មិនទាន់កំណត់ទីតាំងស្ថាប័ន'
    : isLocating && distance === null
      ? 'កំពុងវាស់ទីតាំង GPS...'
      : distance !== null
        ? `ចម្ងាយ ${distance}m / ${allowedRadius}m · ភាពជាក់លាក់ ±${roundedAccuracy ?? '?'}m`
        : 'មិនទាន់ចាប់បានទីតាំង GPS';

  return (
    <div className="space-y-3">
      {/* Live Digital Clock */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-slate-600 text-xs sm:text-sm font-semibold">
          <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>ម៉ោងបច្ចុប្បន្ន</span>
        </div>
        <div className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight text-slate-900">
          {currentTime}
        </div>
      </div>

      {/* GPS Status Bar */}
      <div
        className={`rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left transition-colors ${gpsCardTone}`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              isLocationReady
                ? 'bg-emerald-600 text-white'
                : hasCompanyCoords
                  ? 'bg-slate-200 text-slate-700'
                  : 'bg-amber-200 text-amber-800'
            }`}
          >
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-[13px] font-bold text-slate-800 truncate">
              {gpsText}
            </p>
            {hasCompanyCoords && roundedAccuracy !== null && !isAccuracyValid && (
              <p className="text-[11px] font-semibold text-amber-700">
                ភាពជាក់លាក់ GPS (±{roundedAccuracy}m) លើសកម្រិតអនុញ្ញាត (±{maxAccuracyMeters}m)
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isStaff && (
            <button
              type="button"
              onClick={onToggleSimulationMode}
              title="បើក/បិទមុខងារសាកល្បងសម្រាប់ Admin/Manager"
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                simulationMode
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span>{simulationMode ? 'Test ON' : 'Test Mode'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCaptureLocation}
            disabled={isLocating}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-60 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'កំពុងវាស់...' : 'វាស់ GPS'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
