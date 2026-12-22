import React from 'react';
import {
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  Clock,
  FlaskConical,
  MapPinOff,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { CompanyShiftConfig, Employee } from '../../../types';
import { formatClockString12h, formatTimeRange12h } from '../../../services/shifts';
import type { ScannerShiftState } from './scanner.logic';

interface ScannerWarningCardsProps {
  emp: Employee | undefined;
  isDeviceMismatch: boolean;
  isFinished: boolean;
  isWaitingForNextShift: boolean;
  isLocating: boolean;
  isLocationReady: boolean;
  gpsError: string | null;
  isAccuracyValid: boolean;
  roundedAccuracy: number | null;
  maxAccuracyMeters: number;
  distance: number | null;
  allowedRadius: number;
  isStaff: boolean;
  simulationMode: boolean;
  lateCheckInWarning?: {
    shiftName: string;
    endTime: string;
    lateMinutesEstimate: number;
  } | null;
  onRetryGps: () => void;
}

export const ScannerWarningCards: React.FC<ScannerWarningCardsProps> = ({
  emp,
  isDeviceMismatch,
  isFinished,
  isWaitingForNextShift,
  isLocating,
  isLocationReady,
  gpsError,
  isAccuracyValid,
  roundedAccuracy,
  maxAccuracyMeters,
  distance,
  allowedRadius,
  isStaff,
  simulationMode,
  lateCheckInWarning,
  onRetryGps,
}) => {
  const isOutOfRadius =
    distance !== null && Number.isFinite(distance) && distance > allowedRadius;
  const isWeakAccuracy =
    roundedAccuracy !== null && !isAccuracyValid && !gpsError;
  const showGpsWarning =
    !isFinished &&
    !isWaitingForNextShift &&
    !isLocationReady &&
    (Boolean(gpsError) || isOutOfRadius || isWeakAccuracy);

  return (
    <div className="space-y-3 text-left">
      {isDeviceMismatch && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-rose-900">
              ឧបករណ៍នេះមិនត្រូវនឹងឧបករណ៍ដែលបានចង (Device Mismatch)
            </p>
            <p className="text-xs text-rose-700 mt-1 leading-relaxed">
              គណនី {emp?.name || ''} ត្រូវបានចងជាមួយឧបករណ៍ «
              {emp?.bound_device_label || 'Registered Device'}»។ សូមប្រើឧបករណ៍ដើម ឬទាក់ទង Admin ដើម្បី Reset ឧបករណ៍។
            </p>
          </div>
        </div>
      )}

      {lateCheckInWarning && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-3">
          <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-amber-950">
              កំពុងស្កេនចូលយឺត · {lateCheckInWarning.shiftName} (~{lateCheckInWarning.lateMinutesEstimate} នាទី)
            </p>
            <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
              ប្រព័ន្ធនៅតែអនុញ្ញាតឱ្យស្កេន Check-In រហូតដល់ម៉ោងចប់វេន ({formatClockString12h(lateCheckInWarning.endTime)}) ប៉ុន្តែនាទីយឺតក្រោយ Grace Period នឹងត្រូវគណនាកាត់ប្រាក់តាមនាទីជាក់ស្តែង (បង្គត់ឡើងទៅ 100 ៛)។
            </p>
          </div>
        </div>
      )}

      {!isStaff && simulationMode && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-3">
          <FlaskConical className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-bold text-amber-900">
              កំពុងប្រើ Test Mode (Admin / Manager)
            </p>
            <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
              អ្នកអាចចុចប៊ូតុងសាកល្បង Check-In / Check-Out ដោយមិនចាំបាច់បើកកាមេរ៉ាស្កេន QR។
            </p>
          </div>
        </div>
      )}

      {showGpsWarning && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            {gpsError ? (
              <MapPinOff className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-rose-900">
                {gpsError
                  ? 'មិនអាចចាប់ទីតាំង GPS បាន'
                  : isOutOfRadius
                    ? `អ្នកស្ថិតនៅក្រៅដែនកំណត់ (${distance}m > ${allowedRadius}m)`
                    : `សញ្ញា GPS មិនទាន់ច្បាស់លាស់ (±${roundedAccuracy}m > ±${maxAccuracyMeters}m)`}
              </p>
              <p className="text-xs text-rose-700 mt-1 leading-relaxed">
                {gpsError ||
                  (isOutOfRadius
                    ? 'សូមចូលទៅជិតទីតាំងស្ថាប័ន រួចចុច «វាស់ GPS ម្តងទៀត»។'
                    : 'សូមចេញមកកន្លែងស្រឡះ ឬបើក Location Accuracy រួចសាកល្បងម្តងទៀត។')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onRetryGps}
            disabled={isLocating}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-xs font-bold text-rose-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>សាកម្តងទៀត</span>
          </button>
        </div>
      )}
    </div>
  );
};

interface ScannerLockedStatusCardProps {
  isFinished: boolean;
  isBlockedDayOff: boolean;
  isWaitingForNextShift: boolean;
  shiftState: ScannerShiftState;
  activeShiftConfig: CompanyShiftConfig;
  waitingCountdownText: string | null;
}

export const ScannerLockedStatusCard: React.FC<ScannerLockedStatusCardProps> = ({
  isFinished,
  isBlockedDayOff,
  isWaitingForNextShift,
  shiftState,
  activeShiftConfig,
  waitingCountdownText,
}) => {
  if (isBlockedDayOff) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center space-y-2.5">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <CalendarOff className="w-6 h-6" />
        </div>
        <h3 className="text-base sm:text-lg font-bold text-amber-950">
          ថ្ងៃនេះជាថ្ងៃឈប់សម្រាក (Day Off)
        </h3>
        <p className="text-xs sm:text-sm text-amber-800 leading-relaxed max-w-md mx-auto">
          {shiftState.dayOffReason ||
            'តាមកាលវិភាគប្រចាំសប្តាហ៍ អ្នកមិនមានវេនធ្វើការសម្រាប់ថ្ងៃនេះទេ។'}
        </p>
      </div>
    );
  }

  if (isWaitingForNextShift && shiftState.nextWaitingSlot) {
    const nextSlot = shiftState.nextWaitingSlot;
    const openLabel = formatClockString12h(nextSlot.openAtTime || nextSlot.def.startTime);
    const openBeforeMins = activeShiftConfig.nextShiftOpenBeforeMinutes ?? 30;
    return (
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-bold text-slate-900">
            កំពុងរង់ចាំបើកស្កេន · {nextSlot.def.name}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600">
            ម៉ោងវេន: {formatTimeRange12h(nextSlot.def.startTime, nextSlot.def.endTime)} · បើកស្កេនមុន{' '}
            {openBeforeMins} នាទី (ម៉ោង {openLabel})
          </p>
        </div>
        {waitingCountdownText && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-indigo-200 font-mono text-lg font-extrabold text-indigo-700">
            <span>{waitingCountdownText}</span>
          </div>
        )}
      </div>
    );
  }

  if (isFinished) {
    return (
      <div
        className={`rounded-2xl border p-5 text-center space-y-2.5 ${
          shiftState.allAssignedCompleted
            ? 'border-emerald-200 bg-emerald-50/80'
            : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div
          className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${
            shiftState.allAssignedCompleted
              ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
              : 'bg-slate-200 border-slate-300 text-slate-600'
          }`}
        >
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="text-base sm:text-lg font-bold text-slate-900">
          {shiftState.allAssignedCompleted
            ? 'បានបញ្ចប់វត្តមានថ្ងៃនេះរួចរាល់'
            : shiftState.hasAnyScannedToday
              ? 'បានបញ្ចប់ការស្កេនសម្រាប់ថ្ងៃនេះ'
              : 'វេនធ្វើការថ្ងៃនេះបានផុតម៉ោងហើយ'}
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          {shiftState.allAssignedCompleted
            ? `អ្នកបានស្កេនគ្រប់ ${shiftState.completedShiftsCount}/${shiftState.requiredShiftsCount} វេន (ទម្ងន់សរុប ${shiftState.totalEarnedDayWeight} ថ្ងៃ)។`
            : shiftState.hasAnyScannedToday
              ? `អ្នកបានស្កេន ${shiftState.completedShiftsCount}/${shiftState.requiredShiftsCount} វេនរួចហើយ ហើយវេនដែលនៅសល់បានផុតម៉ោងអនុញ្ញាត។`
              : 'មិនអាចស្កេនចូលបន្ថែមបានទេ ដោយសារហួសម៉ោងកំណត់នៃវេនធ្វើការថ្ងៃនេះ។'}
        </p>
      </div>
    );
  }

  return null;
};
