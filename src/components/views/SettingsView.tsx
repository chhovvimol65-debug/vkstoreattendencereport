import React, { useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import {
  AccountingDivisionId,
  AccountingEntry,
  AttendanceRecord,
  CurrentUser,
  Employee,
  LeaveRequest,
  SystemSettings,
} from '../../types';
import { canUserDo } from '../../utils/helpers';
import { sendTelegramNotification, buildTestTelegramMessage } from '../../services/telegram';
import {
  buildTestAccountingTelegramMessage,
  DEFAULT_ACCOUNTING_DIV_LABELS,
} from '../../services/accountingReport';
import { TelegramDailyReportPreviewModal } from '../TelegramDailyReportPreviewModal';
import { TelegramAccountingReportPreviewModal } from '../TelegramAccountingReportPreviewModal';
import { parseDayOffConfigFromSettings } from '../../services/dayOff';
import {
  encodeDynamicOfficeQrPayload,
  encodeOfficeQrPayload,
  generateOfficeQrSecret,
  generateQrDataUrl,
  getOfficeQrRemainingSeconds,
  downloadOfficeQrPosterPng,
} from '../../utils/qr';
import type { TelegramNotifyPurpose } from '../../services/telegram';
import {
  DEFAULT_COMPANY_SHIFT_CONFIG,
  formatTimeHHMM12h,
  parseCompanyShiftConfig,
  sanitizeShiftConfig,
} from '../../services/shifts';
import { focusFirstInvalidField, useFeedback } from '../ui/FeedbackSystem';
import { validateSettingsForm, type SettingsFieldErrors } from './settings/settings.logic';
import { SettingsTelegramBotsRow } from './settings/SettingsTelegramBotsRow';
import { SettingsCoreCardsGrid } from './settings/SettingsCoreCardsGrid';
import { SettingsShiftCutoffCard } from './settings/SettingsShiftCutoffCard';
import {
  SettingsQrPosterModal,
  SettingsTelegramInstructionsModal,
} from './settings/SettingsQrPosterModal';

interface SettingsViewProps {
  settings: SystemSettings;
  employees: Employee[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  accounting: AccountingEntry[];
  currentUser?: CurrentUser | null;
  onSaveSettings: (updates: Partial<SystemSettings>) => void;
  onSendDailyReportNow: (overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
  onSendAccountingReportNow?: (overrides?: {
    token?: string;
    chatId?: string;
    storeName?: string;
    dateStr?: string;
    isManual?: boolean;
    preRenderedPdfBlob?: Blob;
    preRenderedFilename?: string;
  }) => Promise<{ success: boolean; message: string; sentDate: string }>;
  onSendTestTelegram?: (params: {
    botType: 'attendance' | 'accounting';
    purpose?: TelegramNotifyPurpose;
    message: string;
    chatId?: string;
    token?: string;
  }) => Promise<{ success: boolean; message: string }>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  employees,
  attendance,
  leaves,
  accounting,
  currentUser,
  onSaveSettings,
  onSendDailyReportNow,
  onSendAccountingReportNow,
  onSendTestTelegram,
}) => {
  const { confirm, toast } = useFeedback();
  const formRef = useRef<HTMLFormElement | null>(null);
  const canSaveSettings = currentUser ? canUserDo(currentUser.employee, 'settings_save') : true;

  const [storeName, setStoreName] = useState(settings.Store_Name);
  const [storePhone, setStorePhone] = useState(settings.Store_Phone);
  const [storeAddress, setStoreAddress] = useState(settings.Store_Address);
  const [storeLat, setStoreLat] = useState(settings.Store_Latitude);
  const [storeLng, setStoreLng] = useState(settings.Store_Longitude);
  const [radius, setRadius] = useState(settings.Allowed_Radius_Meters);
  const [maxAccuracy, setMaxAccuracy] = useState(settings.Max_GPS_Accuracy_Meters || '300');
  const [officeQrSecret, setOfficeQrSecret] = useState(
    () => settings.Office_QR_Secret || generateOfficeQrSecret()
  );
  const [allowStaticQr, setAllowStaticQr] = useState(
    settings.Office_QR_Allow_Static === 'true'
  );

  const [telegramToken, setTelegramToken] = useState(settings.Telegram_Bot_Token);
  const [telegramChatId, setTelegramChatId] = useState(settings.Telegram_Chat_ID);
  const [dailyReportEnabled, setDailyReportEnabled] = useState(
    settings.Daily_Report_Enabled === 'true'
  );
  const [dailyReportTime, setDailyReportTime] = useState(
    settings.Daily_Report_Time || '18:00'
  );
  const [showToken, setShowToken] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [showDailyPreviewModal, setShowDailyPreviewModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrViewTab, setQrViewTab] = useState<'dynamic' | 'static'>('dynamic');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [dynamicQrDataUrl, setDynamicQrDataUrl] = useState<string>('');
  const [dynamicQrSecondsLeft, setDynamicQrSecondsLeft] = useState<number>(() =>
    getOfficeQrRemainingSeconds()
  );
  const [isDownloadingQr, setIsDownloadingQr] = useState(false);

  const [currencyCode, setCurrencyCode] = useState<'KHR' | 'USD'>(settings.Currency_Code);
  const [exchangeRate, setExchangeRate] = useState(settings.Exchange_Rate);
  const [approvalHours, setApprovalHours] = useState(settings.Payslip_Approval_Hours);
  const [unlockHours] = useState(settings.Payslip_Unlock_Extra_Hours);

  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [isSendingDailyReport, setIsSendingDailyReport] = useState(false);
  const [isCapturingGps, setIsCapturingGps] = useState(false);

  // Bot 2: Accounting Telegram Bot State
  const [accTelegramToken, setAccTelegramToken] = useState(
    settings.Accounting_Telegram_Bot_Token || ''
  );
  const [accTelegramChatId, setAccTelegramChatId] = useState(
    settings.Accounting_Telegram_Chat_ID || ''
  );
  const [accDailyReportEnabled, setAccDailyReportEnabled] = useState(
    settings.Accounting_Daily_Report_Enabled === 'true'
  );
  const [accDailyReportTime, setAccDailyReportTime] = useState(
    settings.Accounting_Daily_Report_Time || '18:00'
  );
  const [showAccToken, setShowAccToken] = useState(false);
  const [showAccountingPreviewModal, setShowAccountingPreviewModal] = useState(false);
  const [isTestingAccTelegram, setIsTestingAccTelegram] = useState(false);
  const [isSendingAccReport, setIsSendingAccReport] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SettingsFieldErrors>({});

  const initialShiftCfg = parseCompanyShiftConfig(settings);
  const [shift1Start, setShift1Start] = useState(initialShiftCfg.shift1.startTime);
  const [shift1End, setShift1End] = useState(initialShiftCfg.shift1.endTime);
  const [shift2Start, setShift2Start] = useState(initialShiftCfg.shift2.startTime);
  const [shift2End, setShift2End] = useState(initialShiftCfg.shift2.endTime);
  const [graceMinutes, setGraceMinutes] = useState(String(initialShiftCfg.graceMinutes));
  const [checkInCutoffMinutes, setCheckInCutoffMinutes] = useState(
    String(
      initialShiftCfg.checkInCutoffMinutes ??
        DEFAULT_COMPANY_SHIFT_CONFIG.checkInCutoffMinutes ??
        60
    )
  );
  const [nextShiftOpenBeforeMinutes, setNextShiftOpenBeforeMinutes] = useState(
    String(
      initialShiftCfg.nextShiftOpenBeforeMinutes ??
        DEFAULT_COMPANY_SHIFT_CONFIG.nextShiftOpenBeforeMinutes ??
        30
    )
  );

  // Sync Admin secret & shift fields when settings hydrate asynchronously
  const prevSettingsRef = useRef(settings);
  useEffect(() => {
    const prev = prevSettingsRef.current;
    if (settings.Office_QR_Secret !== prev.Office_QR_Secret) {
      setOfficeQrSecret((cur) =>
        !cur || cur === prev.Office_QR_Secret
          ? settings.Office_QR_Secret || cur || generateOfficeQrSecret()
          : cur
      );
    }
    if (settings.Office_QR_Allow_Static !== prev.Office_QR_Allow_Static) {
      setAllowStaticQr(settings.Office_QR_Allow_Static === 'true');
    }
    if (settings.Telegram_Bot_Token !== prev.Telegram_Bot_Token) {
      setTelegramToken((cur) =>
        !cur || cur === prev.Telegram_Bot_Token ? settings.Telegram_Bot_Token : cur
      );
    }
    if (settings.Accounting_Telegram_Bot_Token !== prev.Accounting_Telegram_Bot_Token) {
      setAccTelegramToken((cur) =>
        !cur || cur === prev.Accounting_Telegram_Bot_Token
          ? settings.Accounting_Telegram_Bot_Token || ''
          : cur
      );
    }
    if (settings.Shift_Schedule_Config_Json !== prev.Shift_Schedule_Config_Json) {
      const synced = parseCompanyShiftConfig(settings);
      setShift1Start(synced.shift1.startTime);
      setShift1End(synced.shift1.endTime);
      setShift2Start(synced.shift2.startTime);
      setShift2End(synced.shift2.endTime);
      setGraceMinutes(String(synced.graceMinutes));
      setCheckInCutoffMinutes(
        String(
          synced.checkInCutoffMinutes ??
            DEFAULT_COMPANY_SHIFT_CONFIG.checkInCutoffMinutes ??
            60
        )
      );
      setNextShiftOpenBeforeMinutes(
        String(
          synced.nextShiftOpenBeforeMinutes ??
            DEFAULT_COMPANY_SHIFT_CONFIG.nextShiftOpenBeforeMinutes ??
            30
        )
      );
    }
    prevSettingsRef.current = settings;
  }, [settings]);

  const isTelegramConfigured = Boolean(telegramToken.trim() && telegramChatId.trim());
  const isAccTelegramConfigured = Boolean(accTelegramToken.trim() && accTelegramChatId.trim());
  const accountingDivisionLabels: Record<AccountingDivisionId, string> = {
    div1: settings.Accounting_Div_1_Name?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div1,
    div2: settings.Accounting_Div_2_Name?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div2,
    div3: settings.Accounting_Div_3_Name?.trim() || DEFAULT_ACCOUNTING_DIV_LABELS.div3,
  };

  // Keep Dynamic V2 QR refreshed every 60s while modal is open
  useEffect(() => {
    if (!showQrModal || !officeQrSecret.trim()) return;
    let cancelled = false;
    let lastBucket = -1;

    const refreshDynamicQr = async () => {
      const nowMs = Date.now();
      const remaining = getOfficeQrRemainingSeconds(nowMs);
      if (!cancelled) {
        setDynamicQrSecondsLeft(remaining);
      }
      const { payload, bucket } = await encodeDynamicOfficeQrPayload(officeQrSecret, nowMs);
      if (bucket !== lastBucket && !cancelled) {
        lastBucket = bucket;
        const url = await generateQrDataUrl(payload);
        if (!cancelled) {
          setDynamicQrDataUrl(url);
        }
      }
    };

    void refreshDynamicQr();
    const timer = window.setInterval(() => {
      void refreshDynamicQr();
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [showQrModal, officeQrSecret]);

  const openQrPosterModal = async (secretOverride?: string) => {
    let activeSecret = (secretOverride || officeQrSecret || '').trim();
    if (!activeSecret) {
      activeSecret = generateOfficeQrSecret();
      setOfficeQrSecret(activeSecret);
    }
    const [staticUrl, dyn] = await Promise.all([
      generateQrDataUrl(encodeOfficeQrPayload(activeSecret)),
      encodeDynamicOfficeQrPayload(activeSecret),
    ]);
    const dynUrl = await generateQrDataUrl(dyn.payload);
    setQrDataUrl(staticUrl);
    setDynamicQrDataUrl(dynUrl);
    setDynamicQrSecondsLeft(dyn.expiresInSeconds);
    setShowQrModal(true);
  };

  const handleToggleAllowStaticQr = (nextAllow: boolean) => {
    if (!canSaveSettings) return;
    setAllowStaticQr(nextAllow);
    onSaveSettings({ Office_QR_Allow_Static: nextAllow ? 'true' : 'false' });
    toast({
      type: 'success',
      title: nextAllow
        ? 'បានបើកការអនុញ្ញាត Static QR Poster (V1)'
        : 'បានបិទ Static QR — បង្ខំប្រើ Dynamic QR (60s)',
      durationMs: 2600,
    });
  };

  const handleConfirmRotateQr = async () => {
    if (!canSaveSettings) {
      toast({
        type: 'error',
        title: 'គ្មានសិទ្ធិកែប្រែការកំណត់',
        message: 'អ្នកមិនមានសិទ្ធិផ្លាស់ប្តូរ QR Code ការិយាល័យទេ។',
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការបង្កើត QR Code ថ្មី',
      message: 'តើអ្នកប្រាកដជាចង់បង្កើត QR Code ថ្មីមែនទេ? ផ្ទាំង QR ចាស់ដែលបិទលើជញ្ជាំងនឹងឈប់ដំណើរការភ្លាមៗ។',
      tone: 'warning',
      confirmText: 'បញ្ជាក់ បង្កើតថ្មី',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    const nextSecret = generateOfficeQrSecret();
    setOfficeQrSecret(nextSecret);
    onSaveSettings({ Office_QR_Secret: nextSecret });
    const [staticUrl, dyn] = await Promise.all([
      generateQrDataUrl(encodeOfficeQrPayload(nextSecret)),
      encodeDynamicOfficeQrPayload(nextSecret),
    ]);
    const dynUrl = await generateQrDataUrl(dyn.payload);
    setQrDataUrl(staticUrl);
    setDynamicQrDataUrl(dynUrl);
    toast({
      type: 'success',
      title: `បានបង្កើត QR Code ការិយាល័យថ្មី (${nextSecret})`,
      message: 'សូមព្រីន ឬទាញយកផ្ទាំងថ្មីបិទជំនួសផ្ទាំងចាស់។',
    });
  };

  const handleDownloadPoster = async () => {
    if (!qrDataUrl) return;
    setIsDownloadingQr(true);
    try {
      await downloadOfficeQrPosterPng({
        storeName,
        storeAddress,
        secret: officeQrSecret,
        qrDataUrl,
      });
      toast({
        type: 'success',
        title: 'បានទាញយកផ្ទាំង QR PNG រួចរាល់',
        durationMs: 2600,
      });
    } finally {
      setIsDownloadingQr(false);
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      toast({
        type: 'error',
        title: 'ឧបករណ៍មិនគាំទ្រ Geolocation ទេ',
      });
      return;
    }
    setIsCapturingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsCapturingGps(false);
        setStoreLat(pos.coords.latitude.toFixed(6));
        setStoreLng(pos.coords.longitude.toFixed(6));
        setFieldErrors((prev) => ({ ...prev, storeLat: undefined, storeLng: undefined }));
        const acc = Number.isFinite(pos.coords.accuracy)
          ? ` (±${Math.round(pos.coords.accuracy)}m)`
          : '';
        toast({
          type: 'success',
          title: 'ចាប់បានទីតាំង GPS ជោគជ័យ',
          message: `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}${acc}`,
        });
      },
      (err) => {
        setIsCapturingGps(false);
        toast({
          type: 'error',
          title: 'មិនអាចចាប់ GPS បានទេ',
          message: err.message,
        });
      },
      { enableHighAccuracy: true }
    );
  };

  const handleTestTelegram = async () => {
    if (!telegramChatId.trim() || (!telegramToken.trim() && !onSendTestTelegram)) {
      toast({
        type: 'error',
        title: 'ព័ត៌មាន Bot មិនទាន់គ្រប់គ្រាន់',
        message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      });
      return;
    }

    setIsTestingTelegram(true);
    const msg = buildTestTelegramMessage(storeName);
    const res = onSendTestTelegram
      ? await onSendTestTelegram({
          botType: 'attendance',
          purpose: 'admin_test',
          message: msg,
          chatId: telegramChatId.trim(),
          token: telegramToken.trim() || undefined,
        })
      : await sendTelegramNotification(telegramToken, telegramChatId, msg);
    setIsTestingTelegram(false);
    toast({
      type: res.success ? 'success' : 'error',
      title: res.success ? 'ផ្ញើសារតេស្តវត្តមានជោគជ័យ' : 'ផ្ញើសារតេស្តវត្តមានមិនជោគជ័យ',
      message: res.message,
    });
  };

  const handleSendDailyReportNow = async () => {
    if (!telegramToken.trim() || !telegramChatId.trim()) {
      toast({
        type: 'error',
        title: 'ព័ត៌មាន Bot មិនទាន់គ្រប់គ្រាន់',
        message: 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      });
      return;
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការផ្ញើរបាយការណ៍វត្តមានឥឡូវនេះ',
      message: 'តើអ្នកចង់ផ្ញើរបាយការណ៍វត្តមានប្រចាំថ្ងៃ (សារ + PDF) ទៅកាន់ Telegram ភ្លាមៗមែនទេ?',
      tone: 'primary',
      confirmText: 'យល់ព្រម ផ្ញើឥឡូវ',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    setIsSendingDailyReport(true);
    const res = await onSendDailyReportNow({
      token: telegramToken.trim(),
      chatId: telegramChatId.trim(),
      storeName: storeName.trim(),
      isManual: true,
    });
    setIsSendingDailyReport(false);
    toast({
      type: res.success ? 'success' : 'error',
      title: res.success ? 'បានផ្ញើរបាយការណ៍វត្តមានជោគជ័យ' : 'ផ្ញើរបាយការណ៍វត្តមានមិនជោគជ័យ',
      message: res.message,
    });
  };

  const handleTestAccTelegram = async () => {
    if (!accTelegramChatId.trim() || (!accTelegramToken.trim() && !onSendTestTelegram)) {
      toast({
        type: 'error',
        title: 'ព័ត៌មាន Bot គណនេយ្យមិនទាន់គ្រប់គ្រាន់',
        message: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
      });
      return;
    }

    setIsTestingAccTelegram(true);
    const msg = buildTestAccountingTelegramMessage(storeName);
    const res = onSendTestTelegram
      ? await onSendTestTelegram({
          botType: 'accounting',
          purpose: 'admin_test',
          message: msg,
          chatId: accTelegramChatId.trim(),
          token: accTelegramToken.trim() || undefined,
        })
      : await sendTelegramNotification(accTelegramToken, accTelegramChatId, msg);
    setIsTestingAccTelegram(false);
    toast({
      type: res.success ? 'success' : 'error',
      title: res.success ? 'ផ្ញើសារតេស្តគណនេយ្យជោគជ័យ' : 'ផ្ញើសារតេស្តគណនេយ្យមិនជោគជ័យ',
      message: res.message,
    });
  };

  const handleSendAccReportNow = async () => {
    if (!accTelegramToken.trim() || !accTelegramChatId.trim()) {
      toast({
        type: 'error',
        title: 'ព័ត៌មាន Bot គណនេយ្យមិនទាន់គ្រប់គ្រាន់',
        message: 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។',
      });
      return;
    }
    if (!onSendAccountingReportNow) return;

    const decision = await confirm({
      title: 'បញ្ជាក់ការផ្ញើរបាយការណ៍គណនេយ្យឥឡូវនេះ',
      message: 'តើអ្នកចង់ផ្ញើរបាយការណ៍ចំណូល-ចំណាយប្រចាំថ្ងៃ (សារ + PDF) ទៅកាន់ Telegram ភ្លាមៗមែនទេ?',
      tone: 'primary',
      confirmText: 'យល់ព្រម ផ្ញើឥឡូវ',
      cancelText: 'បោះបង់',
    });
    if (decision !== 'confirm') return;

    setIsSendingAccReport(true);
    const res = await onSendAccountingReportNow({
      token: accTelegramToken.trim(),
      chatId: accTelegramChatId.trim(),
      storeName: storeName.trim(),
      isManual: true,
    });
    setIsSendingAccReport(false);
    toast({
      type: res.success ? 'success' : 'error',
      title: res.success ? 'បានផ្ញើរបាយការណ៍គណនេយ្យជោគជ័យ' : 'ផ្ញើរបាយការណ៍គណនេយ្យមិនជោគជ័យ',
      message: res.message,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const {
      nextErrors,
      radNum,
      parsedMaxAcc,
      exRateNum,
      cleanReportTime,
      cleanAccReportTime,
      graceNum,
      cutoffNum,
      openBeforeNum,
    } = validateSettingsForm({
      storeName,
      storeLat,
      storeLng,
      radius,
      maxAccuracy,
      exchangeRate,
      approvalHours,
      dailyReportTime,
      accDailyReportTime,
      shift1Start,
      shift1End,
      shift2Start,
      shift2End,
      graceMinutes,
      checkInCutoffMinutes,
      nextShiftOpenBeforeMinutes,
    });

    setFieldErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalidField(formRef.current);
      toast({
        type: 'error',
        title: 'ការកំណត់ប្រព័ន្ធមិនទាន់ត្រឹមត្រូវ',
        message: `សូមពិនិត្យប្រអប់ដែលមានសញ្ញាពណ៌ក្រហម (${Object.keys(nextErrors).length} ចំណុច)។`,
      });
      return;
    }

    const baseShiftCfg = parseCompanyShiftConfig(settings);
    const cleanShiftConfig = sanitizeShiftConfig({
      shift1: { ...baseShiftCfg.shift1, startTime: shift1Start, endTime: shift1End },
      shift2: { ...baseShiftCfg.shift2, startTime: shift2Start, endTime: shift2End },
      graceMinutes: Math.round(graceNum),
      checkInCutoffMinutes: Math.round(cutoffNum),
      nextShiftOpenBeforeMinutes: Math.round(openBeforeNum),
    });

    const scheduledNotes: string[] = [];
    if (dailyReportEnabled) scheduledNotes.push(`វត្តមាន (${formatTimeHHMM12h(cleanReportTime)})`);
    if (accDailyReportEnabled) {
      scheduledNotes.push(`គណនេយ្យ (${formatTimeHHMM12h(cleanAccReportTime)})`);
    }

    const decision = await confirm({
      title: 'បញ្ជាក់ការរក្សាទុកការកំណត់ប្រព័ន្ធ',
      message: 'តើអ្នកពិតជាចង់រក្សាទុក និងអនុវត្តការកំណត់ប្រព័ន្ធថ្មីទាំងនេះមែនទេ?',
      details: [
        `ស្ថាប័ន: ${storeName.trim()}`,
        `GPS & កាំ Check-In: ${storeLat.trim()}, ${storeLng.trim()} (${Math.round(radNum)}m / ±${Math.round(parsedMaxAcc)}m)`,
        `វេន & Cutoff: វេន១ ${formatTimeHHMM12h(cleanShiftConfig.shift1.startTime)}–${formatTimeHHMM12h(cleanShiftConfig.shift1.endTime)} · Cutoff ${cleanShiftConfig.checkInCutoffMinutes}m · បើកមុនវេន២ ${cleanShiftConfig.nextShiftOpenBeforeMinutes}m`,
        `រូបិយប័ណ្ណ: ${currencyCode} (1 USD = ${exRateNum} ៛)`,
        ...(scheduledNotes.length > 0 ? [`ផ្ញើស្វ័យប្រវត្តិ: ${scheduledNotes.join(' · ')}`] : []),
      ],
      tone: 'primary',
      confirmText: 'យល់ព្រម រក្សាទុក',
      cancelText: 'ពិនិត្យម្តងទៀត',
    });

    if (decision !== 'confirm') return;

    onSaveSettings({
      Store_Name: storeName.trim(),
      Store_Phone: storePhone.trim(),
      Store_Address: storeAddress.trim(),
      Store_Latitude: storeLat.trim(),
      Store_Longitude: storeLng.trim(),
      Allowed_Radius_Meters: radius.trim(),
      Max_GPS_Accuracy_Meters: String(Math.round(parsedMaxAcc)),
      Office_QR_Secret: officeQrSecret.trim() || generateOfficeQrSecret(),
      Office_QR_Allow_Static: allowStaticQr ? 'true' : 'false',
      Telegram_Bot_Token: telegramToken.trim(),
      Telegram_Chat_ID: telegramChatId.trim(),
      Daily_Report_Enabled: dailyReportEnabled ? 'true' : 'false',
      Daily_Report_Time: cleanReportTime,
      Accounting_Telegram_Bot_Token: accTelegramToken.trim(),
      Accounting_Telegram_Chat_ID: accTelegramChatId.trim(),
      Accounting_Daily_Report_Enabled: accDailyReportEnabled ? 'true' : 'false',
      Accounting_Daily_Report_Time: cleanAccReportTime,
      Currency_Code: currencyCode,
      Currency_Symbol: currencyCode === 'USD' ? '$' : '៛',
      Exchange_Rate: exchangeRate.trim(),
      Payslip_Approval_Hours: approvalHours.trim(),
      Payslip_Unlock_Extra_Hours: unlockHours.trim(),
      Shift_Schedule_Config_Json: JSON.stringify(cleanShiftConfig),
    });

    toast({
      type: 'success',
      title: 'បានរក្សាទុកការកំណត់ប្រព័ន្ធដោយជោគជ័យ!',
      message:
        scheduledNotes.length > 0
          ? `ផ្ញើរបាយការណ៍ស្វ័យប្រវត្តិ: ${scheduledNotes.join(' · ')}`
          : undefined,
    });
  };

  const clearFieldError = (field: keyof SettingsFieldErrors) => {
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  return (
    <>
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => void handleSave(e)}
        className="no-print w-full space-y-4 max-w-6xl mx-auto pb-4"
      >
        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <div className="flex items-center gap-2 shrink-0">
            {canSaveSettings ? (
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>រក្សាទុកការកំណត់</span>
              </button>
            ) : (
              <span className="text-sm font-semibold text-slate-600 whitespace-nowrap">
                ទិដ្ឋភាពអានប៉ុណ្ណោះ (Read-Only)
              </span>
            )}
          </div>
        </div>

        <SettingsTelegramBotsRow
          telegramToken={telegramToken}
          telegramChatId={telegramChatId}
          dailyReportEnabled={dailyReportEnabled}
          dailyReportTime={dailyReportTime}
          dailyReportLastSentDate={settings.Daily_Report_Last_Sent_Date}
          isTelegramConfigured={isTelegramConfigured}
          showToken={showToken}
          isTestingTelegram={isTestingTelegram}
          isSendingDailyReport={isSendingDailyReport}
          accTelegramToken={accTelegramToken}
          accTelegramChatId={accTelegramChatId}
          accDailyReportEnabled={accDailyReportEnabled}
          accDailyReportTime={accDailyReportTime}
          accDailyReportLastSentDate={settings.Accounting_Daily_Report_Last_Sent_Date}
          isAccTelegramConfigured={isAccTelegramConfigured}
          showAccToken={showAccToken}
          isTestingAccTelegram={isTestingAccTelegram}
          isSendingAccReport={isSendingAccReport}
          fieldErrors={fieldErrors}
          onClearFieldError={clearFieldError}
          onChangeTelegramToken={setTelegramToken}
          onChangeTelegramChatId={setTelegramChatId}
          onToggleDailyReportEnabled={() => setDailyReportEnabled((prev) => !prev)}
          onChangeDailyReportTime={setDailyReportTime}
          onToggleShowToken={() => setShowToken((prev) => !prev)}
          onTestTelegram={() => void handleTestTelegram()}
          onOpenDailyPreview={() => setShowDailyPreviewModal(true)}
          onSendDailyReportNow={() => void handleSendDailyReportNow()}
          onChangeAccTelegramToken={setAccTelegramToken}
          onChangeAccTelegramChatId={setAccTelegramChatId}
          onToggleAccDailyReportEnabled={() => setAccDailyReportEnabled((prev) => !prev)}
          onChangeAccDailyReportTime={setAccDailyReportTime}
          onToggleShowAccToken={() => setShowAccToken((prev) => !prev)}
          onTestAccTelegram={() => void handleTestAccTelegram()}
          onOpenAccountingPreview={() => setShowAccountingPreviewModal(true)}
          onSendAccReportNow={() => void handleSendAccReportNow()}
          onOpenInstructions={() => setShowInstructions(true)}
        />

        <SettingsCoreCardsGrid
          storeName={storeName}
          storePhone={storePhone}
          storeAddress={storeAddress}
          storeLat={storeLat}
          storeLng={storeLng}
          radius={radius}
          maxAccuracy={maxAccuracy}
          currencyCode={currencyCode}
          exchangeRate={exchangeRate}
          approvalHours={approvalHours}
          isCapturingGps={isCapturingGps}
          fieldErrors={fieldErrors}
          onClearFieldError={clearFieldError}
          onChangeStoreName={setStoreName}
          onChangeStorePhone={setStorePhone}
          onChangeStoreAddress={setStoreAddress}
          onChangeStoreLat={setStoreLat}
          onChangeStoreLng={setStoreLng}
          onChangeRadius={setRadius}
          onChangeMaxAccuracy={setMaxAccuracy}
          onChangeCurrencyCode={setCurrencyCode}
          onChangeExchangeRate={setExchangeRate}
          onChangeApprovalHours={setApprovalHours}
          onCaptureGps={handleCaptureGps}
          onOpenQrModal={() => void openQrPosterModal()}
        />

        <SettingsShiftCutoffCard
          shift1Start={shift1Start}
          shift1End={shift1End}
          shift2Start={shift2Start}
          shift2End={shift2End}
          graceMinutes={graceMinutes}
          checkInCutoffMinutes={checkInCutoffMinutes}
          nextShiftOpenBeforeMinutes={nextShiftOpenBeforeMinutes}
          fieldErrors={fieldErrors}
          onClearFieldError={clearFieldError}
          onChangeShift1Start={setShift1Start}
          onChangeShift1End={setShift1End}
          onChangeShift2Start={setShift2Start}
          onChangeShift2End={setShift2End}
          onChangeGraceMinutes={setGraceMinutes}
          onChangeCheckInCutoffMinutes={setCheckInCutoffMinutes}
          onChangeNextShiftOpenBeforeMinutes={setNextShiftOpenBeforeMinutes}
        />

        <SettingsTelegramInstructionsModal
          isOpen={showInstructions}
          onClose={() => setShowInstructions(false)}
        />

        <SettingsQrPosterModal
          showQrModal={showQrModal}
          qrViewTab={qrViewTab}
          storeName={storeName}
          storeAddress={storeAddress}
          radius={radius}
          officeQrSecret={officeQrSecret}
          qrDataUrl={qrDataUrl}
          dynamicQrDataUrl={dynamicQrDataUrl}
          dynamicQrSecondsLeft={dynamicQrSecondsLeft}
          allowStaticQr={allowStaticQr}
          canSaveSettings={canSaveSettings}
          isDownloadingQr={isDownloadingQr}
          onClose={() => setShowQrModal(false)}
          onSelectTab={setQrViewTab}
          onToggleAllowStaticQr={handleToggleAllowStaticQr}
          onConfirmRotateQr={() => void handleConfirmRotateQr()}
          onDownloadPoster={() => void handleDownloadPoster()}
        />
      </form>

      {/* Executive Daily Telegram PDF Preview Modal */}
      <TelegramDailyReportPreviewModal
        isOpen={showDailyPreviewModal}
        onClose={() => setShowDailyPreviewModal(false)}
        storeName={storeName}
        telegramToken={telegramToken}
        telegramChatId={telegramChatId}
        employees={employees}
        attendance={attendance}
        leaves={leaves}
        dayOffConfig={parseDayOffConfigFromSettings(settings)}
        onSendBundle={(overrides) => onSendDailyReportNow(overrides)}
      />

      {/* Executive Accounting Telegram PDF Preview Modal */}
      <TelegramAccountingReportPreviewModal
        isOpen={showAccountingPreviewModal}
        onClose={() => setShowAccountingPreviewModal(false)}
        storeName={storeName}
        telegramToken={accTelegramToken}
        telegramChatId={accTelegramChatId}
        exchangeRate={Math.max(1, Number(exchangeRate) || 4000)}
        divisionLabels={accountingDivisionLabels}
        entries={accounting}
        onSendBundle={(overrides) => {
          if (!onSendAccountingReportNow) {
            return Promise.resolve({
              success: false,
              message: 'មុខងារផ្ញើរបាយការណ៍គណនេយ្យមិនទាន់ត្រូវបានភ្ជាប់ទេ។',
              sentDate: overrides.dateStr,
            });
          }
          return onSendAccountingReportNow(overrides);
        }}
      />
    </>
  );
};
