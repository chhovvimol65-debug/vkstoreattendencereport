import React from 'react';
import {
  Bot,
  Clock,
  Download,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';

interface SettingsTelegramInstructionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsTelegramInstructionsModal: React.FC<
  SettingsTelegramInstructionsModalProps
> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              របៀបបង្កើត និងភ្ជាប់ Telegram Bot
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-sm text-slate-700 leading-relaxed">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
            <p className="font-bold text-slate-900">ជំហានទី ១ · បង្កើត Bot Token</p>
            <p className="text-xs text-slate-600">
              ស្វែងរក <span className="font-mono font-bold text-slate-800">@BotFather</span> ក្នុង Telegram រួចវាយ <span className="font-mono font-bold text-slate-800">/newbot</span> ដើម្បីទទួលបាន HTTP API Token។
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
            <p className="font-bold text-slate-900">ជំហានទី ២ · បន្ថែម Bot ចូល Group</p>
            <p className="text-xs text-slate-600">
              បន្ថែម Bot ទៅក្នុង Telegram Group របស់ស្ថាប័ន ហើយផ្តល់សិទ្ធិ Send Messages រួចប្រើ <span className="font-mono font-bold text-slate-800">@RawDataBot</span> ឬ <span className="font-mono font-bold text-slate-800">@userinfobot</span> ដើម្បីយក Group Chat ID (ជាលេខអវិជ្ជមានដូចជា <span className="font-mono">-100...</span>)។
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
            <p className="font-bold text-slate-900">ជំហានទី ៣ · តេស្ត និងរក្សាទុក</p>
            <p className="text-xs text-slate-600">
              បញ្ចូល Token &amp; Chat ID ចុច «តេស្ត Bot» ដើម្បីពិនិត្យសារសាកល្បង រួចចុច «រក្សាទុកការកំណត់»។
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            យល់ព្រម បិទផ្ទាំង
          </button>
        </div>
      </div>
    </div>
  );
};

interface SettingsQrPosterModalProps {
  showQrModal: boolean;
  qrViewTab: 'dynamic' | 'static';
  storeName: string;
  storeAddress: string;
  radius: string;
  officeQrSecret: string;
  qrDataUrl: string;
  dynamicQrDataUrl: string;
  dynamicQrSecondsLeft: number;
  allowStaticQr: boolean;
  canSaveSettings: boolean;
  isDownloadingQr: boolean;
  onClose: () => void;
  onSelectTab: (tab: 'dynamic' | 'static') => void;
  onToggleAllowStaticQr: (nextAllow: boolean) => void;
  onConfirmRotateQr: () => void;
  onDownloadPoster: () => void;
}

export const SettingsQrPosterModal: React.FC<SettingsQrPosterModalProps> = ({
  showQrModal,
  qrViewTab,
  storeName,
  storeAddress,
  radius,
  officeQrSecret,
  qrDataUrl,
  dynamicQrDataUrl,
  dynamicQrSecondsLeft,
  allowStaticQr,
  canSaveSettings,
  isDownloadingQr,
  onClose,
  onSelectTab,
  onToggleAllowStaticQr,
  onConfirmRotateQr,
  onDownloadPoster,
}) => {
  if (!showQrModal) return null;

  const activeQrImage = qrViewTab === 'dynamic' ? dynamicQrDataUrl : qrDataUrl;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">
                QR Code ការិយាល័យផ្លូវការ
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {storeName || 'VK Store'} · កាំស្កេន {radius || '150'}m
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="បិទ"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Tab Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => onSelectTab('dynamic')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                qrViewTab === 'dynamic'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dynamic QR (ផ្លាស់ប្តូររាល់ 60s)
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('static')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                qrViewTab === 'static'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Static Poster (សម្រាប់ព្រីនបិទ)
            </button>
          </div>

          {/* QR Preview Frame */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 flex flex-col items-center text-center space-y-3">
            {activeQrImage ? (
              <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <img
                  src={activeQrImage}
                  alt={qrViewTab === 'dynamic' ? 'Dynamic Office QR' : 'Static Office QR'}
                  className="w-56 h-56 object-contain"
                />
              </div>
            ) : (
              <div className="w-56 h-56 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              </div>
            )}

            {qrViewTab === 'dynamic' ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-800">
                <Clock className="w-3.5 h-3.5" />
                <span>ប្តូរកូដថ្មីក្នុង {dynamicQrSecondsLeft} វិនាទី</span>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-800">{storeName || 'VK Store'}</p>
                {storeAddress && (
                  <p className="text-[11px] text-slate-500 max-w-xs">{storeAddress}</p>
                )}
              </div>
            )}

            <p className="text-[11px] font-mono text-slate-500">
              Secret ID: {officeQrSecret}
            </p>
          </div>

          {/* Security Options */}
          <div className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  អនុញ្ញាត Static Poster QR (Fallback)
                </p>
                <p className="text-[11px] text-slate-500">
                  បើបិទ បុគ្គលិកអាចស្កេនបានតែ Dynamic QR ដែលផ្លាស់ប្តូររាល់ 60 វិនាទីប៉ុណ្ណោះ។
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!canSaveSettings}
              onClick={() => onToggleAllowStaticQr(!allowStaticQr)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                allowStaticQr
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {allowStaticQr ? 'កំពុងអនុញ្ញាត' : 'បានបិទ'}
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!canSaveSettings}
            onClick={onConfirmRotateQr}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>ប្តូរ Secret QR ថ្មី</span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>ព្រីន</span>
            </button>

            <button
              type="button"
              onClick={onDownloadPoster}
              disabled={!qrDataUrl || isDownloadingQr}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isDownloadingQr ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>ទាញយក PNG Poster</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
