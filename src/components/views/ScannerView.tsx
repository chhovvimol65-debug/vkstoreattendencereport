import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Camera, ShieldCheck } from 'lucide-react';
import {
  AttendanceRecord,
  SystemSettings,
  ShiftId,
} from '../../types';
import {
  DEFAULT_COMPANY_SHIFT_CONFIG,
  evaluateFlexibleAttendanceValidity,
  formatClockString12h,
  formatTimeRange12h,
  parseCompanyShiftConfig,
  parseEmployeeWeeklySchedulesMap,
  resolveActiveScannerShiftState,
  resolveEmployeeScheduleForDate,
  resolveEmployeeShiftMode,
  timeHHMMToMinutes,
} from '../../services/shifts';
import { parseDayOffConfigFromSettings } from '../../services/dayOff';
import { CameraScanner, CameraScanValidationResult } from '../CameraScanner';
import { IosCameraPermissionGuideModal } from '../IosCameraPermissionGuideModal';
import {
  CameraPermissionState,
  detectIosBrowserEnvironment,
  subscribeCameraPermissionState,
  copyUrlToClipboard,
} from '../../utils/cameraSession';
import {
  formatClockTime,
  calculateDistanceMeters,
  getTodayDateString,
  getOrCreateDeviceId,
  getDeviceLabel,
  requiresStrictAttendance,
} from '../../utils/helpers';
import { verifyOfficeQrScanAsync } from '../../utils/qr';
import {
  sendTelegramNotification,
  buildAttendanceTelegramMessage,
} from '../../services/telegram';
import {
  computeScannerHeaderStatusText,
  computeWaitingCountdownText,
  makeTaggedScanError,
  parseStoreCoordinates,
  type ScannerViewProps,
} from './scanner/scanner.logic';
import {
  ScannerClockAndGpsStrip,
  ScannerEmployeeHeader,
} from './scanner/ScannerEmployeeClockBar';
import {
  ScannerLockedStatusCard,
  ScannerWarningCards,
} from './scanner/ScannerLockedStateCards';
import { ScannerAdvisorySection } from './scanner/ScannerAdvisorySection';
import { ScannerScheduleSidebar } from './scanner/ScannerScheduleSidebar';
import { ScannerPortals } from './scanner/ScannerPortals';

export const ScannerView: React.FC<ScannerViewProps> = ({
  currentUser,
  settings,
  todayRecord,
  todayRecords,
  shiftConfig,
  onCheckIn,
  onCheckOut,
  onRefreshSettings,
  onSyncTodayAttendance,
  onVerifyOfficeQr,
  onSendTelegramNotification,
}) => {
  const emp = currentUser?.employee;
  const isAdminAccount = (emp?.role || '').toLowerCase() === 'admin';
  const isStaff = requiresStrictAttendance(emp?.role || 'Staff');

  const activeShiftConfig = useMemo(
    () => shiftConfig || parseCompanyShiftConfig(settings) || DEFAULT_COMPANY_SHIFT_CONFIG,
    [shiftConfig, settings]
  );

  const effectiveTodayRecords = useMemo<AttendanceRecord[]>(() => {
    if (todayRecords && todayRecords.length > 0) return todayRecords;
    return todayRecord ? [todayRecord] : [];
  }, [todayRecords, todayRecord]);

  const empShiftMode = useMemo(
    () => resolveEmployeeShiftMode(emp, settings),
    [emp, settings]
  );

  const [currentTime, setCurrentTime] = useState<string>(formatClockTime());
  const [minuteBucket, setMinuteBucket] = useState<number>(() => Math.floor(Date.now() / 60_000));
  const [nowEpochMs, setNowEpochMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      const tickMs = Date.now();
      setNowEpochMs(tickMs);
      setCurrentTime(formatClockTime(new Date(tickMs)));
      const nextBucket = Math.floor(tickMs / 60_000);
      setMinuteBucket((prev) => (prev === nextBucket ? prev : nextBucket));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Verify live today's attendance from Supabase on mount / employee change so completed scans lock immediately
  useEffect(() => {
    if (isAdminAccount || !emp?.emp_id || !onSyncTodayAttendance) return;
    void onSyncTodayAttendance(emp.emp_id);
  }, [isAdminAccount, emp?.emp_id, onSyncTodayAttendance]);

  const dayOffConfig = useMemo(() => parseDayOffConfigFromSettings(settings), [settings]);
  const weeklySchedulesMap = useMemo(
    () => parseEmployeeWeeklySchedulesMap(settings),
    [settings]
  );

  const todaySchedule = useMemo(
    () =>
      resolveEmployeeScheduleForDate({
        empId: emp?.emp_id || '',
        dateStr: getTodayDateString(),
        empMode: empShiftMode,
        shiftConfig: activeShiftConfig,
        weeklySchedulesMap,
        dayOffConfig,
      }),
    [emp?.emp_id, empShiftMode, activeShiftConfig, weeklySchedulesMap, dayOffConfig, minuteBucket]
  );

  const shiftState = useMemo(
    () =>
      resolveActiveScannerShiftState({
        empMode: empShiftMode,
        todayRecords: effectiveTodayRecords,
        shiftConfig: activeShiftConfig,
        now: new Date(minuteBucket * 60_000),
        scheduledShifts: todaySchedule.shifts,
        isDayOff: todaySchedule.isDayOff,
        dayOffReason: todaySchedule.dayOffReason,
        flexibleConfig: todaySchedule.flexibleConfig,
        graceMinutes: todaySchedule.graceMinutes,
      }),
    [empShiftMode, effectiveTodayRecords, activeShiftConfig, minuteBucket, todaySchedule]
  );

  const flexibleEval = useMemo(() => {
    if (!todaySchedule.isFlexibleShift || !todaySchedule.flexibleConfig) return null;
    return evaluateFlexibleAttendanceValidity({
      records: effectiveTodayRecords,
      flexibleConfig: todaySchedule.flexibleConfig,
      graceMinutes: todaySchedule.graceMinutes,
      now: new Date(minuteBucket * 60_000),
      includeOpenSession: Boolean(shiftState.activeOpenRecord),
    });
  }, [todaySchedule, effectiveTodayRecords, minuteBucket, shiftState.activeOpenRecord]);

  const [selectedShiftId, setSelectedShiftId] = useState<ShiftId | null>(
    shiftState.recommendedShiftId
  );

  useEffect(() => {
    if (shiftState.activeOpenShiftId) {
      setSelectedShiftId(shiftState.activeOpenShiftId);
      return;
    }
    const pendingIds = shiftState.slots
      .filter((s) => s.state === 'pending')
      .map((s) => s.shiftId);
    if (pendingIds.length === 0) {
      setSelectedShiftId(null);
      return;
    }
    setSelectedShiftId((prev) =>
      prev && pendingIds.includes(prev) ? prev : shiftState.recommendedShiftId
    );
  }, [shiftState]);

  const targetShiftId: ShiftId =
    shiftState.activeOpenShiftId ||
    selectedShiftId ||
    shiftState.recommendedShiftId ||
    shiftState.slots[0]?.shiftId ||
    (empShiftMode === 'shift2' ? 'shift2' : 'shift1');

  const targetSlot =
    shiftState.slots.find((s) => s.shiftId === targetShiftId) || shiftState.slots[0];
  const isCheckingOutOpenShift = Boolean(
    shiftState.activeOpenRecord && shiftState.activeOpenShiftId
  );

  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [lastGpsAt, setLastGpsAt] = useState<number | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [isWithinRadius, setIsWithinRadius] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    title: string;
    detail?: string;
    type: 'success' | 'error';
  } | null>(null);
  const [toast, setToast] = useState<{
    title: string;
    detail?: string;
    type: 'success' | 'error';
  } | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<string | null>(null);
  const [simulationMode, setSimulationMode] = useState<boolean>(false);
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [isCameraInitializing, setIsCameraInitializing] = useState<boolean>(false);
  const [cameraPermState, setCameraPermState] = useState<CameraPermissionState>('unknown');
  const [isPermissionGuideOpen, setIsPermissionGuideOpen] = useState<boolean>(false);
  const [urlCopied, setUrlCopied] = useState<boolean>(false);
  const [chromeBannerDismissed, setChromeBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('vk_ios_chrome_cam_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const iosEnv = useMemo(() => detectIosBrowserEnvironment(), []);

  const lastSampleRef = useRef<{ accuracy: number | null; at: number } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (title: string, detail?: string, type: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      setToast({ title, detail, type });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 4000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return subscribeCameraPermissionState(setCameraPermState);
  }, []);

  useEffect(() => {
    if (!urlCopied) return;
    const t = setTimeout(() => setUrlCopied(false), 2500);
    return () => clearTimeout(t);
  }, [urlCopied]);

  const handleDismissChromeBanner = () => {
    setChromeBannerDismissed(true);
    try {
      window.localStorage.setItem('vk_ios_chrome_cam_banner_dismissed', '1');
    } catch {
      // Ignore storage failures
    }
  };

  const handleCopyLinkForSafari = async () => {
    const ok = await copyUrlToClipboard();
    if (ok) {
      setUrlCopied(true);
    }
  };

  const {
    isConfigured: hasCompanyCoords,
    storeLat,
    storeLng,
    allowedRadius,
    maxAccuracyMeters,
  } = parseStoreCoordinates(settings);

  const currentDeviceId = getOrCreateDeviceId();
  const currentDeviceLabel = getDeviceLabel();
  const isDeviceMismatch = Boolean(
    emp?.bound_device_id && emp.bound_device_id !== currentDeviceId
  );

  useEffect(() => {
    if (isStaff && simulationMode) {
      setSimulationMode(false);
    }
  }, [isStaff, simulationMode]);

  const fetchBestGpsPosition = useCallback(
    () =>
      new Promise<{ lat: number; lng: number; accuracy: number | null }>((resolve, reject) => {
        if (!navigator.geolocation) {
          reject(new Error('ឧបករណ៍ ឬកម្មវិធីរុករកមិនគាំទ្រ GPS ទេ'));
          return;
        }

        let settled = false;
        let watchId: number | null = null;
        let sampleWindowTimer: ReturnType<typeof setTimeout> | null = null;
        let hardTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
        let bestSample: { lat: number; lng: number; accuracy: number | null } | null = null;

        const cleanup = () => {
          if (watchId !== null) {
            navigator.geolocation.clearWatch(watchId);
            watchId = null;
          }
          if (sampleWindowTimer) {
            clearTimeout(sampleWindowTimer);
            sampleWindowTimer = null;
          }
          if (hardTimeoutTimer) {
            clearTimeout(hardTimeoutTimer);
            hardTimeoutTimer = null;
          }
        };

        const finishWithBest = () => {
          if (settled) return;
          settled = true;
          cleanup();
          if (bestSample) {
            resolve(bestSample);
          } else {
            reject(new Error('មិនទទួលបានសញ្ញា GPS ទាន់ពេលទេ'));
          }
        };

        hardTimeoutTimer = setTimeout(() => {
          if (bestSample) {
            finishWithBest();
          } else {
            settled = true;
            cleanup();
            reject(new Error('Location timeout'));
          }
        }, 10000);

        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
            const candidate = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: acc,
            };

            const currentBestAcc = bestSample?.accuracy ?? Number.POSITIVE_INFINITY;
            const candidateAcc = acc ?? Number.POSITIVE_INFINITY;

            if (!bestSample || candidateAcc < currentBestAcc) {
              bestSample = candidate;

              if (hasCompanyCoords) {
                const nowTs = Date.now();
                const liveDist = calculateDistanceMeters(
                  candidate.lat,
                  candidate.lng,
                  storeLat,
                  storeLng
                );
                lastSampleRef.current = { accuracy: candidate.accuracy, at: nowTs };
                setCurrentCoords({ lat: candidate.lat, lng: candidate.lng });
                setGpsAccuracy(candidate.accuracy);
                setLastGpsAt(nowTs);
                setDistance(liveDist);
                setIsWithinRadius(liveDist <= allowedRadius);
              }
            }

            if (acc !== null && acc <= 50) {
              finishWithBest();
              return;
            }

            if (!sampleWindowTimer) {
              sampleWindowTimer = setTimeout(finishWithBest, 3500);
            }
          },
          (err) => {
            if (bestSample) {
              finishWithBest();
            } else if (!settled) {
              settled = true;
              cleanup();
              reject(new Error(err.message || 'Location permission denied'));
            }
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
      }),
    [hasCompanyCoords, storeLat, storeLng, allowedRadius]
  );

  const captureRealLocation = useCallback(async () => {
    if (!hasCompanyCoords) {
      setIsLocating(false);
      setDistance(null);
      setIsWithinRadius(false);
      setGpsError('មិនទាន់កំណត់ទីតាំង GPS ការិយាល័យនៅក្នុង Settings ទេ។');
      return;
    }

    setIsLocating(true);
    setGpsError(null);
    lastSampleRef.current = null;

    try {
      const pos = await fetchBestGpsPosition();
      const nowTs = Date.now();
      const dist = calculateDistanceMeters(pos.lat, pos.lng, storeLat, storeLng);
      lastSampleRef.current = { accuracy: pos.accuracy, at: nowTs };
      setCurrentCoords({ lat: pos.lat, lng: pos.lng });
      setGpsAccuracy(pos.accuracy);
      setLastGpsAt(nowTs);
      setDistance(dist);
      setIsWithinRadius(dist <= allowedRadius);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || 'GPS Error';
      lastSampleRef.current = null;
      setCurrentCoords(null);
      setGpsAccuracy(null);
      setLastGpsAt(null);
      setDistance(null);
      setIsWithinRadius(false);
      setGpsError(`មិនអាចទាញយកទីតាំង GPS បានទេ (${msg})។`);
    } finally {
      setIsLocating(false);
    }
  }, [hasCompanyCoords, storeLat, storeLng, allowedRadius, fetchBestGpsPosition]);

  useEffect(() => {
    if (isAdminAccount) return;
    if (!hasCompanyCoords) {
      setCurrentCoords(null);
      setDistance(null);
      setIsWithinRadius(false);
      setGpsError('មិនទាន់កំណត់ទីតាំង GPS ការិយាល័យនៅក្នុង Settings ទេ។');
      return;
    }

    if (simulationMode && !isStaff) {
      const simLat = storeLat + 0.00008;
      const simLng = storeLng + 0.00008;
      const dist = calculateDistanceMeters(simLat, simLng, storeLat, storeLng);
      setCurrentCoords({ lat: simLat, lng: simLng });
      setGpsAccuracy(10);
      setLastGpsAt(Date.now());
      setDistance(dist);
      setIsWithinRadius(dist <= allowedRadius);
      setGpsError(null);
      return;
    }

    void captureRealLocation();

    if (!navigator.geolocation) return;

    const bgWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        const nowTs = Date.now();
        const prev = lastSampleRef.current;
        if (
          prev &&
          nowTs - prev.at < 15000 &&
          prev.accuracy !== null &&
          (acc === null || acc > prev.accuracy)
        ) {
          return;
        }
        const dist = calculateDistanceMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          storeLat,
          storeLng
        );
        lastSampleRef.current = { accuracy: acc, at: nowTs };
        setCurrentCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsAccuracy(acc);
        setLastGpsAt(nowTs);
        setDistance(dist);
        setIsWithinRadius(dist <= allowedRadius);
        setGpsError(null);
      },
      () => {
        // Initial captureRealLocation handles permission errors visibly
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(bgWatchId);
    };
  }, [isAdminAccount, hasCompanyCoords, simulationMode, isStaff, storeLat, storeLng, allowedRadius, captureRealLocation]);

  const dispatchTelegramInBackground = useCallback(
    (
      action: 'checkin' | 'checkout',
      latestSettings: SystemSettings,
      empName: string,
      empId: string,
      dateStr: string,
      timeStr: string,
      extraDetail: string
    ) => {
      if (!latestSettings.Telegram_Chat_ID) return;
      if (!onSendTelegramNotification && !latestSettings.Telegram_Bot_Token) return;
      setTelegramStatus('កំពុងផ្ញើ Telegram Notification...');
      const msg = buildAttendanceTelegramMessage(
        action,
        latestSettings.Store_Name,
        empName,
        empId,
        dateStr,
        timeStr,
        extraDetail
      );
      const sendPromise = onSendTelegramNotification
        ? onSendTelegramNotification(msg)
        : sendTelegramNotification(
            latestSettings.Telegram_Bot_Token,
            latestSettings.Telegram_Chat_ID,
            msg
          );
      void sendPromise
        .then((tgResult) => {
          setTelegramStatus(tgResult.message);
        })
        .catch(() => {
          setTelegramStatus('មិនអាចផ្ញើ Telegram Notification បានទេ');
        });
    },
    [onSendTelegramNotification]
  );

  const submitAttendance = useCallback(
    async (qrRawData?: string, preloadedSettings?: SystemSettings) => {
      if (!emp) {
        throw makeTaggedScanError('scan', 'សូមចូលគណនីបុគ្គលិកជាមុនសិន។');
      }
      if (isDeviceMismatch) {
        throw makeTaggedScanError(
          'locked',
          `ឧបករណ៍នេះមិនត្រូវនឹងគណនី ${emp.name} ទេ។ សូមទាក់ទង Admin។`
        );
      }

      // Live Supabase verification to prevent duplicate scanning across devices or cached tabs
      const liveTodayRecords = onSyncTodayAttendance
        ? await onSyncTodayAttendance(emp.emp_id)
        : effectiveTodayRecords;
      const latestSettings =
        preloadedSettings ?? (onRefreshSettings ? await onRefreshSettings() : settings);
      const liveShiftConfig = parseCompanyShiftConfig(latestSettings);
      const liveEmpMode = resolveEmployeeShiftMode(emp, latestSettings);
      const liveDayOffConfig = parseDayOffConfigFromSettings(latestSettings);
      const liveWeeklySchedulesMap = parseEmployeeWeeklySchedulesMap(latestSettings);
      const liveDaySchedule = resolveEmployeeScheduleForDate({
        empId: emp.emp_id,
        dateStr: getTodayDateString(),
        empMode: liveEmpMode,
        shiftConfig: liveShiftConfig,
        weeklySchedulesMap: liveWeeklySchedulesMap,
        dayOffConfig: liveDayOffConfig,
      });
      const freshShiftState = resolveActiveScannerShiftState({
        empMode: liveEmpMode,
        todayRecords: liveTodayRecords,
        shiftConfig: liveShiftConfig,
        now: new Date(),
        scheduledShifts: liveDaySchedule.shifts,
        isDayOff: liveDaySchedule.isDayOff,
        dayOffReason: liveDaySchedule.dayOffReason,
        flexibleConfig: liveDaySchedule.flexibleConfig,
        graceMinutes: liveDaySchedule.graceMinutes,
      });

      if (freshShiftState.isDayOff && !freshShiftState.activeOpenRecord) {
        throw makeTaggedScanError(
          'locked',
          freshShiftState.dayOffReason ||
            'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគរបស់អ្នក (Day Off) — មិនអាច Scan ចូលធ្វើការបានទេ។'
        );
      }

      if (freshShiftState.isDayComplete) {
        throw makeTaggedScanError(
          'locked',
          freshShiftState.hasAnyScannedToday
            ? 'អ្នកបាន Scan វត្តមានរួចរាល់សម្រាប់ថ្ងៃនេះហើយ — មិនអាច Scan បន្ថែមទៀតបានទេ។'
            : 'វេនធ្វើការសម្រាប់ថ្ងៃនេះបានផុតម៉ោងអស់ហើយ មិនអាច Scan ចូលបានទេ។'
        );
      }

      if (!freshShiftState.activeOpenRecord && freshShiftState.isWaitingForNextShift && freshShiftState.nextWaitingSlot) {
        const nextSlot = freshShiftState.nextWaitingSlot;
        const openLabel = formatClockString12h(nextSlot.openAtTime || nextSlot.def.startTime);
        const missedFirst = freshShiftState.slots.find((s) => s.state === 'missed');
        throw makeTaggedScanError(
          'locked',
          missedFirst
            ? `${missedFirst.def.name} បានផុតម៉ោងចប់វេន (${formatClockString12h(missedFirst.def.endTime)}) ហើយ។ សូមរង់ចាំស្កេន${nextSlot.def.name} ចាប់ពីម៉ោង ${openLabel} តទៅ។`
            : `មិនទាន់ដល់ម៉ោងបើកស្កេន${nextSlot.def.name} ទេ — សូមរង់ចាំដល់ម៉ោង ${openLabel}។`
        );
      }

      if (!freshShiftState.activeOpenRecord) {
        const chosenSlot = freshShiftState.slots.find((s) => s.shiftId === targetShiftId);
        if (!chosenSlot) {
          throw makeTaggedScanError('locked', 'វេនដែលបានជ្រើសមិនត្រូវនឹងកាលវិភាគរបស់អ្នកទេ។');
        }
        if (chosenSlot.state === 'missed') {
          const endText = ` (បិទត្រឹមម៉ោង ${formatClockString12h(chosenSlot.def.endTime)})`;
          throw makeTaggedScanError(
            'locked',
            `${chosenSlot.def.name} (${formatTimeRange12h(chosenSlot.def.startTime, chosenSlot.def.endTime)}) បានផុតម៉ោងចប់វេន${endText} ហើយ — មិនអាច Scan ចូលបានទេ។`
          );
        }
        if (chosenSlot.state === 'waiting') {
          const openText = formatClockString12h(
            chosenSlot.openAtTime || chosenSlot.def.startTime
          );
          throw makeTaggedScanError(
            'locked',
            `${chosenSlot.def.name} មិនទាន់បើកឱ្យ Scan ទេ — ប្រព័ន្ធនឹងបើកនៅម៉ោង ${openText}។`
          );
        }
        if (chosenSlot.state !== 'pending') {
          throw makeTaggedScanError(
            'locked',
            `អ្នកបាន Scan វត្តមានសម្រាប់${chosenSlot.def.name}ថ្ងៃនេះរួចរាល់ហើយ។`
          );
        }
      }

      const nowTimeStr = formatClockTime();
      const dateStr = getTodayDateString();
      const activeTarget = parseStoreCoordinates(latestSettings);

      if (!activeTarget.isConfigured) {
        throw makeTaggedScanError(
          'location',
          'មិនទាន់កំណត់ទីតាំង GPS ការិយាល័យនៅក្នុង Settings ទេ។'
        );
      }

      let checkCoords = currentCoords;
      let checkAccuracy = gpsAccuracy;

      if (!simulationMode || isStaff) {
        const isStale = !lastGpsAt || Date.now() - lastGpsAt > 20000;
        const needsSharperFix =
          checkAccuracy === null || checkAccuracy > activeTarget.maxAccuracyMeters;
        if (!checkCoords || isStale || needsSharperFix) {
          try {
            const freshPos = await fetchBestGpsPosition();
            checkCoords = { lat: freshPos.lat, lng: freshPos.lng };
            checkAccuracy = freshPos.accuracy;
            setCurrentCoords(checkCoords);
            setGpsAccuracy(checkAccuracy);
            setLastGpsAt(Date.now());
            setGpsError(null);
          } catch (gpsErr: unknown) {
            throw makeTaggedScanError(
              'location',
              `មិនអាចចាប់សញ្ញា GPS បានទេ (${(gpsErr as Error)?.message || 'GPS Error'})។`
            );
          }
        }
      } else {
        checkCoords = {
          lat: activeTarget.storeLat + 0.00008,
          lng: activeTarget.storeLng + 0.00008,
        };
        checkAccuracy = 10;
        setCurrentCoords(checkCoords);
        setGpsAccuracy(checkAccuracy);
      }

      if (!checkCoords) {
        throw makeTaggedScanError('location', 'សូមបើក GPS ជាមុនសិន។');
      }

      const verifiedAccuracy =
        checkAccuracy !== null && Number.isFinite(checkAccuracy) ? Math.round(checkAccuracy) : null;

      const verifiedDistance = calculateDistanceMeters(
        checkCoords.lat,
        checkCoords.lng,
        activeTarget.storeLat,
        activeTarget.storeLng
      );
      const verifiedWithinRadius = verifiedDistance <= activeTarget.allowedRadius;
      setDistance(verifiedDistance);
      setIsWithinRadius(verifiedWithinRadius);

      if (verifiedAccuracy === null || verifiedAccuracy > activeTarget.maxAccuracyMeters) {
        const currentLabel = verifiedAccuracy !== null ? `±${verifiedAccuracy}m` : 'គ្មានសញ្ញា';
        throw makeTaggedScanError(
          'location',
          `សញ្ញា GPS ខ្សោយ (${currentLabel} > ${activeTarget.maxAccuracyMeters}m)។ សូមផ្លាស់ទីទៅជិតបង្អួច ឬបង្កើនកម្រិតសុក្រឹត GPS ក្នុង Settings។`
        );
      }

      if (!verifiedWithinRadius) {
        throw makeTaggedScanError(
          'location',
          `នៅក្រៅកាំការិយាល័យ (${verifiedDistance}m > ${activeTarget.allowedRadius}m)។`
        );
      }

      if (!freshShiftState.activeOpenRecord) {
        const newRecord = await onCheckIn({
          empId: emp.emp_id,
          shiftId: targetShiftId,
          latitude: checkCoords.lat,
          longitude: checkCoords.lng,
          accuracyMeters: verifiedAccuracy,
          distanceMeters: verifiedDistance,
          withinRadius: verifiedWithinRadius,
          customTime: nowTimeStr,
          qrToken: qrRawData,
          simulationMode: !isStaff && simulationMode,
        });

        const shiftLabelText = newRecord.shift_label || targetSlot?.def.name || 'វេនទី ១';
        const lateNote =
          newRecord.late_minutes && newRecord.late_minutes > 0
            ? ` · យឺត ${newRecord.late_minutes} នាទី`
            : '';
        const formattedIn = formatClockString12h(newRecord.check_in);
        const successDetail = `${shiftLabelText} · Check-In ${formattedIn}${lateNote} · ចម្ងាយ ${verifiedDistance}m · GPS ±${verifiedAccuracy}m`;
        setStatusMessage({
          title: 'ការចុះវត្តមានរបស់អ្នកបានត្រឹមត្រូវ',
          detail: successDetail,
          type: 'success',
        });
        showToast('ការចុះវត្តមានរបស់អ្នកបានត្រឹមត្រូវ', successDetail, 'success');

        dispatchTelegramInBackground(
          'checkin',
          latestSettings,
          emp.name,
          emp.emp_id,
          dateStr,
          formattedIn,
          `វេន: ${shiftLabelText}${lateNote} · ចម្ងាយ: ${verifiedDistance}m / ${activeTarget.allowedRadius}m · GPS ±${verifiedAccuracy}m · ${currentDeviceLabel}${qrRawData ? ' · QR Verified' : ''}`
        );
      } else {
        const openRec = freshShiftState.activeOpenRecord;
        const updated = await onCheckOut({
          empId: emp.emp_id,
          logId: openRec.log_id,
          shiftId: freshShiftState.activeOpenShiftId,
          latitude: checkCoords.lat,
          longitude: checkCoords.lng,
          accuracyMeters: verifiedAccuracy,
          distanceMeters: verifiedDistance,
          withinRadius: verifiedWithinRadius,
          customTime: nowTimeStr,
          qrToken: qrRawData,
          simulationMode: !isStaff && simulationMode,
        });

        const shiftLabelText = updated.shift_label || targetSlot?.def.name || 'វេនទី ១';
        const earlyNote =
          updated.early_leave_minutes && updated.early_leave_minutes > 0
            ? ` · ចេញមុន ${updated.early_leave_minutes} នាទី`
            : '';
        let flexSummaryNote = '';
        if (liveDaySchedule.isFlexibleShift && liveDaySchedule.flexibleConfig) {
          const updatedRecords = liveTodayRecords.some((r) => r.log_id === updated.log_id)
            ? liveTodayRecords.map((r) => (r.log_id === updated.log_id ? updated : r))
            : [updated, ...liveTodayRecords];
          const checkoutFlexEval = evaluateFlexibleAttendanceValidity({
            records: updatedRecords,
            flexibleConfig: liveDaySchedule.flexibleConfig,
            graceMinutes: liveDaySchedule.graceMinutes,
            includeOpenSession: false,
          });
          flexSummaryNote = ` · ${checkoutFlexEval.validityReasonKh}`;
        }
        const formattedOut = formatClockString12h(updated.check_out || nowTimeStr);
        const successDetail = `${shiftLabelText} · Check-Out ${formattedOut} · សរុប ${updated.work_hours} ម៉ោង${earlyNote}${flexSummaryNote} · ចម្ងាយ ${verifiedDistance}m`;
        setStatusMessage({
          title: 'ការចុះវត្តមានរបស់អ្នកបានត្រឹមត្រូវ',
          detail: successDetail,
          type: 'success',
        });
        showToast('ការចុះវត្តមានរបស់អ្នកបានត្រឹមត្រូវ', successDetail, 'success');

        dispatchTelegramInBackground(
          'checkout',
          latestSettings,
          emp.name,
          emp.emp_id,
          dateStr,
          formattedOut,
          `វេន: ${shiftLabelText} · ម៉ោងសរុប: ${updated.work_hours} ម៉ោង${earlyNote}${flexSummaryNote} · ចម្ងាយ ${verifiedDistance}m · GPS ±${verifiedAccuracy}m · ${currentDeviceLabel}${qrRawData ? ' · QR Verified' : ''}`
        );
      }
    },
    [
      emp,
      isDeviceMismatch,
      onSyncTodayAttendance,
      effectiveTodayRecords,
      targetShiftId,
      targetSlot,
      onRefreshSettings,
      settings,
      currentCoords,
      gpsAccuracy,
      simulationMode,
      isStaff,
      lastGpsAt,
      fetchBestGpsPosition,
      onCheckIn,
      onCheckOut,
      currentDeviceLabel,
      dispatchTelegramInBackground,
      showToast,
    ]
  );

  const handleAutoQrScan = useCallback(
    async (rawData: string): Promise<CameraScanValidationResult> => {
      if (shiftState.isDayOff && !shiftState.activeOpenRecord) {
        const detail =
          shiftState.dayOffReason ||
          'ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកតាមកាលវិភាគរបស់អ្នក (Day Off) — មិនអាច Scan ចូលធ្វើការបានទេ។';
        setStatusMessage({ title: 'ថ្ងៃឈប់សម្រាក (Day Off)', detail, type: 'error' });
        return { accepted: false, closeOnError: true, errorMessage: detail };
      }
      if (shiftState.isDayComplete) {
        const detail = shiftState.hasAnyScannedToday
          ? 'អ្នកបាន Scan វត្តមានរួចរាល់សម្រាប់ថ្ងៃនេះហើយ — មិនអាច Scan បន្ថែមទៀតបានទេ។'
          : 'វេនធ្វើការសម្រាប់ថ្ងៃនេះបានផុតម៉ោងអស់ហើយ មិនអាច Scan ចូលបានទេ។';
        setStatusMessage({ title: 'បានបញ្ចប់ការ Scan ថ្ងៃនេះ', detail, type: 'error' });
        return { accepted: false, closeOnError: true, errorMessage: detail };
      }
      if (!shiftState.activeOpenRecord && shiftState.isWaitingForNextShift && shiftState.nextWaitingSlot) {
        const nextSlot = shiftState.nextWaitingSlot;
        const openLabel = formatClockString12h(nextSlot.openAtTime || nextSlot.def.startTime);
        const detail = `មិនទាន់ដល់ម៉ោងបើកស្កេន${nextSlot.def.name} ទេ — សូមរង់ចាំដល់ម៉ោង ${openLabel}។`;
        setStatusMessage({ title: 'កំពុងរង់ចាំម៉ោងវេនបន្ទាប់', detail, type: 'error' });
        return { accepted: false, closeOnError: true, errorMessage: detail };
      }

      let activeSettings = settings;
      let check: { matched: boolean; reason?: string };

      if (onVerifyOfficeQr) {
        check = await onVerifyOfficeQr(rawData);
      } else {
        let expectedSecret = activeSettings.Office_QR_Secret || '';
        const allowStatic = activeSettings.Office_QR_Allow_Static === 'true';
        check = await verifyOfficeQrScanAsync(rawData, expectedSecret, { allowStatic });

        if (!check.matched && onRefreshSettings) {
          activeSettings = await onRefreshSettings();
          expectedSecret = activeSettings.Office_QR_Secret || '';
          check = await verifyOfficeQrScanAsync(rawData, expectedSecret, {
            allowStatic: activeSettings.Office_QR_Allow_Static === 'true',
          });
        }
      }

      if (!check.matched) {
        const title = 'Scan មិនបានត្រឹមត្រូវ';
        const detail =
          check.reason ||
          'QR Code នេះមិនត្រូវនឹងការិយាល័យទេ — សូមស្កេន QR Code ផ្លូវការនៅការិយាល័យ។';
        setStatusMessage({ title, detail, type: 'error' });
        return { accepted: false, closeOnError: false, errorMessage: undefined };
      }

      try {
        setIsSubmitting(true);
        setStatusMessage(null);
        setTelegramStatus(null);
        await submitAttendance(rawData, onVerifyOfficeQr ? undefined : activeSettings);
        return { accepted: true };
      } catch (err: unknown) {
        const tagged = err as Error & { scanCategory?: 'location' | 'scan' | 'locked' };
        const isLocationErr = tagged.scanCategory === 'location';
        const isLockedErr = tagged.scanCategory === 'locked';
        const title = isLockedErr
          ? 'មិនអាច Scan បន្ថែមបានទេ'
          : isLocationErr
            ? 'Scan ទីតាំងមិនត្រឹមត្រូវ'
            : 'Scan មិនបានត្រឹមត្រូវ';
        const detail = tagged.message || 'មានបញ្ហាក្នុងការកត់ត្រាវត្តមាន';
        setStatusMessage({ title, detail, type: 'error' });
        return { accepted: false, closeOnError: isLockedErr, errorMessage: undefined };
      } finally {
        setIsSubmitting(false);
      }
    },
    [shiftState, settings, onRefreshSettings, onVerifyOfficeQr, submitAttendance]
  );

  const handleManualTestSubmit = async () => {
    try {
      setIsSubmitting(true);
      setStatusMessage(null);
      setTelegramStatus(null);
      await submitAttendance(undefined);
    } catch (err: unknown) {
      const tagged = err as Error & { scanCategory?: 'location' | 'scan' | 'locked' };
      const isLocationErr = tagged.scanCategory === 'location';
      const isLockedErr = tagged.scanCategory === 'locked';
      setStatusMessage({
        title: isLockedErr
          ? 'មិនអាច Scan បន្ថែមបានទេ'
          : isLocationErr
            ? 'Scan ទីតាំងមិនត្រឹមត្រូវ'
            : 'Scan មិនបានត្រឹមត្រូវ',
        detail: tagged.message || 'មានបញ្ហាក្នុងការកត់ត្រាវត្តមាន',
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isCheckedIn = isCheckingOutOpenShift;
  const isBlockedDayOff = shiftState.isDayOff && !isCheckedIn;
  const isFinished = shiftState.isDayComplete;
  const isWaitingForNextShift =
    !isFinished &&
    !isCheckedIn &&
    shiftState.isWaitingForNextShift &&
    Boolean(shiftState.nextWaitingSlot);

  const waitingCountdownText = useMemo(
    () =>
      computeWaitingCountdownText(
        shiftState.nextWaitingSlot?.openAtTime || shiftState.nextWaitingSlot?.def.startTime,
        nowEpochMs
      ),
    [shiftState.nextWaitingSlot, nowEpochMs]
  );

  const latestActivityRecord =
    shiftState.activeOpenRecord ||
    [...effectiveTodayRecords].sort((a, b) =>
      (b.check_out || b.check_in || '').localeCompare(a.check_out || a.check_in || '')
    )[0];

  const roundedAccuracy =
    gpsAccuracy !== null && Number.isFinite(gpsAccuracy) ? Math.round(gpsAccuracy) : null;
  const isAccuracyValid = roundedAccuracy !== null && roundedAccuracy <= maxAccuracyMeters;
  const isLocationReady = hasCompanyCoords && isAccuracyValid && isWithinRadius;
  const canScanNow = !isDeviceMismatch && isLocationReady && !isFinished && !isWaitingForNextShift;

  const activeShiftTitle = targetSlot?.def.name || 'វេនទី ១';
  const startScanLabel = isCheckedIn
    ? `ស្កេន QR ចេញធ្វើការ · ${activeShiftTitle}`
    : `ស្កេន QR ចូលធ្វើការ · ${activeShiftTitle}`;

  const headerStatusText = computeScannerHeaderStatusText({
    isBlockedDayOff,
    isFinished,
    isCheckedIn,
    isWaitingForNextShift,
    activeShiftTitle,
    shiftState,
  });

  if (isAdminAccount) {
    return (
      <div className="max-w-xl mx-auto py-6 sm:py-10">
        <section className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-6 py-7 text-center text-white">
            <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mx-auto mb-3.5">
              <ShieldCheck className="w-7 h-7 text-indigo-300" />
            </div>
            <h2 className="font-muol text-lg sm:text-xl leading-relaxed">
              គណនីគ្រប់គ្រងប្រព័ន្ធ (Admin)
            </h2>
            <p className="text-sm text-indigo-200/90 mt-1">
              {emp?.name} · {emp?.emp_id}
            </p>
          </div>

          <div className="p-6 space-y-4 text-center">
            <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed">
              គណនី Admin ត្រូវបានកំណត់សម្រាប់គ្រប់គ្រងប្រព័ន្ធប៉ុណ្ណោះ —
              មិនតម្រូវឱ្យស្កេនវត្តមាន (Check-In / Check-Out) ឡើយ។
            </p>
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-4 text-xs sm:text-sm text-indigo-950 leading-relaxed text-left">
              អ្នកអាចប្រើគណនី Admin នេះចូលប្រើលើច្រើនឧបករណ៍ក្នុងពេលតែមួយបានដោយសេរី
              និងអាចពិនិត្យ ឬបិទសម័យប្រើប្រាស់លើឧបករណ៍ណាមួយនៅក្នុង
              <span className="font-bold"> ការកំណត់ផ្ទាល់ខ្លួន → ឧបករណ៍ដែលកំពុងចូលប្រើ</span>។
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto lg:max-w-4xl lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start space-y-4 lg:space-y-0 pb-6">
      {/* PRIMARY COLUMN: Identity, Live Clock, GPS Strip & Scan CTA */}
      <section className="lg:col-span-7 bg-white rounded-2xl sm:rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
        <ScannerEmployeeHeader
          emp={emp}
          headerStatusText={headerStatusText}
          shiftState={shiftState}
          isFinished={isFinished}
          isCheckedIn={isCheckedIn}
        />

        {/* Clock, GPS Verification & Action Zone */}
        <div className="p-5 sm:p-7 text-center space-y-5">
          <ScannerClockAndGpsStrip
            currentTime={currentTime}
            hasCompanyCoords={hasCompanyCoords}
            isLocating={isLocating}
            isLocationReady={isLocationReady}
            distance={distance}
            allowedRadius={allowedRadius}
            roundedAccuracy={roundedAccuracy}
            isAccuracyValid={isAccuracyValid}
            maxAccuracyMeters={maxAccuracyMeters}
            isStaff={isStaff}
            simulationMode={simulationMode}
            onCaptureLocation={() => void captureRealLocation()}
            onToggleSimulationMode={() => setSimulationMode(!simulationMode)}
          />

          <ScannerWarningCards
            emp={emp}
            isDeviceMismatch={isDeviceMismatch}
            isFinished={isFinished}
            isWaitingForNextShift={isWaitingForNextShift}
            isLocating={isLocating}
            isLocationReady={isLocationReady}
            gpsError={gpsError}
            isAccuracyValid={isAccuracyValid}
            roundedAccuracy={roundedAccuracy}
            maxAccuracyMeters={maxAccuracyMeters}
            distance={distance}
            allowedRadius={allowedRadius}
            isStaff={isStaff}
            simulationMode={simulationMode}
            lateCheckInWarning={(() => {
              if (
                isCheckedIn ||
                isFinished ||
                isWaitingForNextShift ||
                isBlockedDayOff ||
                todaySchedule.isFlexibleShift ||
                !targetSlot ||
                targetSlot.state !== 'pending'
              ) {
                return null;
              }
              const nowD = new Date(minuteBucket * 60_000);
              const nowMins = nowD.getHours() * 60 + nowD.getMinutes();
              const startMins = timeHHMMToMinutes(targetSlot.def.startTime);
              const endMins = timeHHMMToMinutes(targetSlot.def.endTime);
              const isOvernight = endMins <= startMins;
              const isPastGrace =
                !isOvernight && nowMins <= endMins && nowMins > startMins + todaySchedule.graceMinutes;
              if (!targetSlot.isPastWarningCutoff && !isPastGrace) return null;
              return {
                shiftName: targetSlot.def.name,
                endTime: targetSlot.def.endTime,
                lateMinutesEstimate: Math.max(0, nowMins - startMins),
              };
            })()}
            onRetryGps={() => void captureRealLocation()}
          />

          {/* Primary Action Zone OR Locked Day-Off / Day-Complete Card */}
          {isFinished || (isWaitingForNextShift && shiftState.nextWaitingSlot) ? (
            <ScannerLockedStatusCard
              isFinished={isFinished}
              isBlockedDayOff={isBlockedDayOff}
              isWaitingForNextShift={isWaitingForNextShift}
              shiftState={shiftState}
              activeShiftConfig={activeShiftConfig}
              waitingCountdownText={waitingCountdownText}
            />
          ) : simulationMode && !isStaff ? (
            <button
              type="button"
              onClick={() => void handleManualTestSubmit()}
              disabled={!canScanNow || isSubmitting}
              className={`w-full min-h-[54px] py-3.5 px-5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                canScanNow && !isSubmitting
                  ? isCheckedIn
                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              }`}
            >
              <Camera className="w-5 h-5 shrink-0" />
              <span className="truncate">
                {isSubmitting
                  ? 'កំពុងកត់ត្រា...'
                  : isCheckedIn
                    ? `សាកល្បង Check-Out · ${activeShiftTitle}`
                    : `សាកល្បង Check-In · ${activeShiftTitle}`}
              </span>
            </button>
          ) : (
            <CameraScanner
              startButtonLabel={startScanLabel}
              closeButtonLabel="ត្រឡប់ក្រោយ"
              tone={isCheckedIn ? 'checkout' : 'checkin'}
              disabled={!canScanNow}
              isProcessing={isSubmitting}
              processingLabel={
                isCheckedIn
                  ? `កំពុងកត់ត្រា Check-Out (${activeShiftTitle})...`
                  : `កំពុងកត់ត្រា Check-In (${activeShiftTitle})...`
              }
              externalAlert={statusMessage}
              onDismissExternalAlert={() => setStatusMessage(null)}
              gpsStatusBadge={
                hasCompanyCoords
                  ? {
                      text:
                        distance !== null
                          ? `${distance}m / ${allowedRadius}m · ±${roundedAccuracy ?? '?'}m`
                          : isLocating
                            ? 'កំពុងវាស់ GPS...'
                            : 'មិនទាន់មាន GPS',
                      ok: isLocationReady,
                    }
                  : null
              }
              onOpenChange={setIsCameraOpen}
              onInitializingChange={setIsCameraInitializing}
              onOpenPermissionGuide={() => setIsPermissionGuideOpen(true)}
              onScanStart={() => {
                dismissToast();
                setStatusMessage(null);
                setTelegramStatus(null);
              }}
              onScan={handleAutoQrScan}
            />
          )}

          <ScannerAdvisorySection
            isFinished={isFinished}
            iosEnv={iosEnv}
            chromeBannerDismissed={chromeBannerDismissed}
            urlCopied={urlCopied}
            cameraPermState={cameraPermState}
            statusMessage={statusMessage}
            telegramStatus={telegramStatus}
            onDismissChromeBanner={handleDismissChromeBanner}
            onCopyLinkForSafari={() => void handleCopyLinkForSafari()}
            onOpenPermissionGuide={() => setIsPermissionGuideOpen(true)}
          />
        </div>
      </section>

      <ScannerScheduleSidebar
        todaySchedule={todaySchedule}
        empShiftMode={empShiftMode}
        activeShiftConfig={activeShiftConfig}
        shiftState={shiftState}
        flexibleEval={flexibleEval}
        effectiveTodayRecords={effectiveTodayRecords}
        latestActivityRecord={latestActivityRecord}
        isFinished={isFinished}
        isCheckingOutOpenShift={isCheckingOutOpenShift}
        targetShiftId={targetShiftId}
        onSelectShift={setSelectedShiftId}
      />

      <ScannerPortals
        isCameraOpen={isCameraOpen}
        isCameraInitializing={isCameraInitializing}
        isSubmitting={isSubmitting}
        statusMessage={statusMessage}
        isLocating={isLocating}
        isLocationReady={isLocationReady}
        distance={distance}
        allowedRadius={allowedRadius}
        roundedAccuracy={roundedAccuracy}
        toast={toast}
        onDismissToast={dismissToast}
      />

      <IosCameraPermissionGuideModal
        isOpen={isPermissionGuideOpen}
        onClose={() => setIsPermissionGuideOpen(false)}
        iosEnv={iosEnv}
      />
    </div>
  );
};
