import {
  AttendanceRecord,
  CompanyShiftConfig,
  CurrentUser,
  ShiftId,
  SystemSettings,
} from '../../../types';
import type { resolveActiveScannerShiftState } from '../../../services/shifts';

export type ScannerShiftState = ReturnType<typeof resolveActiveScannerShiftState>;

export interface ScannerViewProps {
  currentUser: CurrentUser | null;
  settings: SystemSettings;
  todayRecord?: AttendanceRecord;
  todayRecords?: AttendanceRecord[];
  shiftConfig?: CompanyShiftConfig;
  onCheckIn: (params: {
    empId: string;
    shiftId?: ShiftId;
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number | null;
    distanceMeters?: number;
    withinRadius?: boolean;
    customTime?: string;
    qrToken?: string;
    simulationMode?: boolean;
  }) => Promise<AttendanceRecord>;
  onCheckOut: (params: {
    empId: string;
    logId?: string;
    shiftId?: ShiftId;
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number | null;
    distanceMeters?: number;
    withinRadius?: boolean;
    customTime?: string;
    qrToken?: string;
    simulationMode?: boolean;
  }) => Promise<AttendanceRecord>;
  onRefreshSettings?: () => Promise<SystemSettings>;
  onSyncTodayAttendance?: (empId: string) => Promise<AttendanceRecord[]>;
  onVerifyOfficeQr?: (rawData: string) => Promise<{ matched: boolean; reason?: string }>;
  onSendTelegramNotification?: (
    message: string
  ) => Promise<{ success: boolean; message: string }>;
}

export function makeTaggedScanError(
  category: 'location' | 'scan' | 'locked',
  detail: string
): Error & { scanCategory?: 'location' | 'scan' | 'locked' } {
  const err = new Error(detail) as Error & {
    scanCategory?: 'location' | 'scan' | 'locked';
  };
  err.scanCategory = category;
  return err;
}

export function parseStoreCoordinates(s: SystemSettings) {
  const latStr = (s.Store_Latitude || '').trim();
  const lngStr = (s.Store_Longitude || '').trim();
  const lat = Number.parseFloat(latStr);
  const lng = Number.parseFloat(lngStr);
  const isConfigured =
    latStr !== '' &&
    lngStr !== '' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const parsedRadius = Number.parseFloat((s.Allowed_Radius_Meters || '').trim());
  const allowedRadius =
    Number.isFinite(parsedRadius) && parsedRadius > 0 ? Math.round(parsedRadius) : 150;

  const parsedMaxAccuracy = Number.parseFloat((s.Max_GPS_Accuracy_Meters || '').trim());
  const maxAccuracyMeters =
    Number.isFinite(parsedMaxAccuracy) && parsedMaxAccuracy > 0
      ? Math.round(parsedMaxAccuracy)
      : 300;

  return {
    isConfigured,
    storeLat: Number.isFinite(lat) ? lat : 0,
    storeLng: Number.isFinite(lng) ? lng : 0,
    allowedRadius,
    maxAccuracyMeters,
  };
}

export function computeWaitingCountdownText(
  openHHMM: string | undefined,
  nowEpochMs: number
): string | null {
  if (!openHHMM) return null;
  const [oh, om] = openHHMM.split(':').map(Number);
  if (!Number.isFinite(oh) || !Number.isFinite(om)) return null;
  const nowD = new Date(nowEpochMs);
  const target = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate(), oh, om, 0, 0);
  const diffSec = Math.max(0, Math.floor((target.getTime() - nowEpochMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeScannerHeaderStatusText(params: {
  isBlockedDayOff: boolean;
  isFinished: boolean;
  isCheckedIn: boolean;
  isWaitingForNextShift: boolean;
  activeShiftTitle: string;
  shiftState: ScannerShiftState;
}): string {
  const {
    isBlockedDayOff,
    isFinished,
    isCheckedIn,
    isWaitingForNextShift,
    activeShiftTitle,
    shiftState,
  } = params;

  if (isBlockedDayOff) return 'ថ្ងៃឈប់សម្រាក';
  if (isFinished) {
    if (shiftState.allAssignedCompleted) return 'បញ្ចប់វត្តមាន';
    return shiftState.hasAnyScannedToday
      ? `បានស្កេន ${shiftState.completedShiftsCount}/${shiftState.requiredShiftsCount} វេន`
      : 'ផុតម៉ោងវេន';
  }
  if (isCheckedIn) return `កំពុងធ្វើការ (${activeShiftTitle})`;
  if (isWaitingForNextShift) return 'រង់ចាំម៉ោងវេនបន្ទាប់';
  return shiftState.completedShiftsCount > 0
    ? `រួច ${shiftState.completedShiftsCount}/${shiftState.requiredShiftsCount} វេន`
    : 'មិនទាន់ស្កេន';
}
