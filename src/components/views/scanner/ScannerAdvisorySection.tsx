import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  HelpCircle,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  CameraPermissionState,
  IosBrowserEnvironment,
} from '../../../utils/cameraSession';

interface ScannerAdvisorySectionProps {
  isFinished: boolean;
  iosEnv: IosBrowserEnvironment;
  chromeBannerDismissed: boolean;
  urlCopied: boolean;
  cameraPermState: CameraPermissionState;
  statusMessage: { title: string; detail?: string; type: 'success' | 'error' } | null;
  telegramStatus: string | null;
  onDismissChromeBanner: () => void;
  onCopyLinkForSafari: () => void;
  onOpenPermissionGuide: () => void;
}

export const ScannerAdvisorySection: React.FC<ScannerAdvisorySectionProps> = ({
  isFinished,
  iosEnv,
  chromeBannerDismissed,
  urlCopied,
  cameraPermState,
  statusMessage,
  telegramStatus,
  onDismissChromeBanner,
  onCopyLinkForSafari,
  onOpenPermissionGuide,
}) => {
  return (
    <div className="space-y-3 text-left">
      {/* Inline Scan Feedback Banner */}
      {statusMessage && (
        <div
          role="status"
          className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
            statusMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-rose-200 bg-rose-50 text-rose-950'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-snug">{statusMessage.title}</p>
            {statusMessage.detail && (
              <p className="text-xs opacity-90 mt-1 leading-relaxed break-words">
                {statusMessage.detail}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Telegram Notification Dispatch Status */}
      {telegramStatus && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-sky-900">
          <Send className="w-4 h-4 text-sky-600 shrink-0" />
          <span className="truncate">{telegramStatus}</span>
        </div>
      )}

      {/* iOS Third-Party Browser / Chrome Camera Advisory */}
      {!isFinished && iosEnv.isThirdPartyIosBrowser && !chromeBannerDismissed && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Smartphone className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-indigo-950">
                  កំពុងបើកតាម {iosEnv.browserLabel}
                </p>
                <p className="text-xs text-indigo-800 mt-0.5 leading-relaxed">
                  លើ iPhone សូមបើកតំណនេះក្នុងកម្មវិធី Safari ដើម្បីឱ្យកាមេរ៉ា និង GPS ដំណើរការលឿន និងចងចាំសិទ្ធិស្វ័យប្រវត្តិ។
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissChromeBanner}
              aria-label="បិទការណែនាំ"
              className="p-1.5 rounded-lg text-indigo-500 hover:bg-indigo-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCopyLinkForSafari}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{urlCopied ? 'បានចម្លងតំណរួចរាល់!' : 'ចម្លងតំណទៅបើកក្នុង Safari'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenPermissionGuide}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>របៀបបើកសិទ្ធិកាមេរ៉ា</span>
            </button>
          </div>
        </div>
      )}

      {/* Camera Permission Denied Help Trigger */}
      {!isFinished && cameraPermState === 'denied' && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <HelpCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-rose-900">
                សិទ្ធិបើកកាមេរ៉ាត្រូវបានបិទ (Blocked)
              </p>
              <p className="text-xs text-rose-700 mt-0.5">
                សូមអនុញ្ញាត Camera Permission ក្នុង Browser Settings ដើម្បីស្កេន QR Code។
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPermissionGuide}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            មើលវិធីបើកកាមេរ៉ា
          </button>
        </div>
      )}
    </div>
  );
};
