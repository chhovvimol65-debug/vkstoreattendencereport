import React from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  X,
} from 'lucide-react';

interface ScannerPortalsProps {
  isCameraOpen: boolean;
  isCameraInitializing: boolean;
  isSubmitting: boolean;
  statusMessage: { title: string; detail?: string; type: 'success' | 'error' } | null;
  isLocating: boolean;
  isLocationReady: boolean;
  distance: number | null;
  allowedRadius: number;
  roundedAccuracy: number | null;
  toast: { title: string; detail?: string; type: 'success' | 'error' } | null;
  onDismissToast: () => void;
}

export const ScannerPortals: React.FC<ScannerPortalsProps> = ({
  isCameraOpen,
  isCameraInitializing,
  isSubmitting,
  statusMessage,
  isLocating,
  isLocationReady,
  distance,
  allowedRadius,
  roundedAccuracy,
  toast,
  onDismissToast,
}) => {
  if (typeof document === 'undefined') return null;

  const showOverlay = isCameraInitializing || (isSubmitting && !isCameraOpen);

  return createPortal(
    <>
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed top-3 right-3 left-3 sm:left-auto sm:top-4 sm:right-4 z-[110] sm:w-[400px] max-w-full"
        >
          <div
            className={`rounded-2xl border bg-white p-3.5 shadow-xl flex items-start gap-3 ${
              toast.type === 'success'
                ? 'border-emerald-300 ring-1 ring-emerald-500/15'
                : 'border-rose-300 ring-1 ring-rose-500/20'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                toast.type === 'success'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <AlertCircle className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-snug">{toast.title}</p>
              {toast.detail && (
                <p className="mt-1 text-xs text-slate-700 leading-relaxed break-words">
                  {toast.detail}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="បិទសារ"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-[105] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 text-center shadow-2xl space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              {isSubmitting ? 'កំពុងកត់ត្រាវត្តមាន...' : 'កំពុងបើកកាមេរ៉ាស្កេន QR...'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {statusMessage?.detail ||
                (isLocating
                  ? 'កំពុងផ្ទៀងផ្ទាត់ទីតាំង GPS...'
                  : distance !== null
                    ? `ចម្ងាយ ${distance}m / ${allowedRadius}m · ±${roundedAccuracy ?? '?'}m`
                    : 'សូមរង់ចាំបន្តិច...')}
            </p>
            {distance !== null && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                  isLocationReady
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{isLocationReady ? 'GPS រួចរាល់' : 'កំពុងពិនិត្យ GPS'}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body
  );
};
