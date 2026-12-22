import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Copy,
  Check,
  Camera,
  Compass,
  Settings,
  Smartphone,
  Monitor,
  Info,
} from 'lucide-react';
import { IosBrowserEnvironment, copyUrlToClipboard } from '../utils/cameraSession';

type GuidePlatformTab = 'ios' | 'android' | 'desktop';

interface IosCameraPermissionGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  iosEnv: IosBrowserEnvironment;
}

export const IosCameraPermissionGuideModal: React.FC<IosCameraPermissionGuideModalProps> = ({
  isOpen,
  onClose,
  iosEnv,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<GuidePlatformTab>(iosEnv.defaultGuidePlatform);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(iosEnv.defaultGuidePlatform);
    }
  }, [isOpen, iosEnv.defaultGuidePlatform]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    document.body.classList.add('overflow-hidden');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('overflow-hidden');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  if (!isOpen || typeof document === 'undefined') return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleCopy = async () => {
    const ok = await copyUrlToClipboard(currentUrl);
    if (ok) {
      setCopied(true);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-camera-guide-title"
      onClick={onClose}
      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300" aria-hidden="true" />
        </div>

        {/* Modal Header */}
        <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-4 border-b border-slate-100 space-y-3.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 text-left">
              <h3
                id="ios-camera-guide-title"
                className="text-base sm:text-lg font-bold text-slate-900 leading-snug"
              >
                វិធីកំណត់ Allow Camera រហូត
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                ជ្រើសរើសប្រភេទទូរស័ព្ទ ឬ Browser របស់អ្នកខាងក្រោមដើម្បីកំណត់សិទ្ធិកាមេរ៉ាអចិន្ត្រៃយ៍។
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="បិទផ្ទាំងណែនាំ"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Interactive Platform Switcher */}
          <div
            role="tablist"
            aria-label="ជ្រើសរើសប្រភេទឧបករណ៍"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ios'}
              onClick={() => setActiveTab('ios')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                activeTab === 'ios'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span>iPhone</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'android'}
              onClick={() => setActiveTab('android')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                activeTab === 'android'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Android Chrome</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'desktop'}
              onClick={() => setActiveTab('desktop')}
              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                activeTab === 'desktop'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>PC Chrome</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="px-5 sm:px-6 py-5 overflow-y-auto space-y-5 text-left">
          {activeTab === 'ios' && (
            <>
              {/* Honest Clarification for Google Chrome on iPhone */}
              <div className="rounded-xl bg-amber-50/85 border border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-950">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed space-y-1">
                  <p className="font-bold">ចុះ Google Chrome លើ iPhone វិញ?</p>
                  <p className="text-amber-900/90">
                    ប្រព័ន្ធ Apple iOS មិនអនុញ្ញាតឲ្យ Google Chrome រក្សាទុកសិទ្ធិ Camera រហូតតាមគេហទំព័រឡើយ (ទោះបើកក្នុង iPhone Settings ក៏ Chrome នៅតែសួររាល់ពេល Refresh)។ ដើម្បីកំណត់ Allow រហូតលើ iPhone ត្រូវបើកតាម{' '}
                    <strong className="text-amber-950">Safari</strong>។
                  </p>
                </div>
              </div>

              {/* Quick Safari Link Handoff */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Compass className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>តំណគេហទំព័រសម្រាប់បើកក្នុង Safari</span>
                </div>
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1.5 pl-3">
                  <span className="text-xs font-mono text-slate-600 truncate flex-1 select-all">
                    {currentUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                      copied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>បានចម្លង</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>ចម្លងតំណ</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>វិធីទី ១ · កំណត់លើ Safari Address Bar (ណែនាំ)</span>
                </div>

                <ol className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      01.
                    </span>
                    <span>
                      បើកតំណខាងលើនៅក្នុងកម្មវិធី <strong className="text-slate-900">Safari</strong> លើ iPhone របស់អ្នក។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      02.
                    </span>
                    <span>
                      ចុចរូប <strong className="text-slate-900">aA</strong> (ឬរូប Page Menu នៅខាងឆ្វេងរបារ URL) រួចជ្រើសរើស{' '}
                      <strong className="text-slate-900">Website Settings</strong> (ការកំណត់គេហទំព័រ)។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      03.
                    </span>
                    <span>
                      ត្រង់ពាក្យ <strong className="text-slate-900">Camera (កាមេរ៉ា)</strong> សូមប្តូរពី Ask ទៅជា{' '}
                      <strong className="text-emerald-700">Allow (អនុញ្ញាត)</strong>។ អ្នកក៏អាចប្តូរ{' '}
                      <strong className="text-slate-900">Location</strong> ទៅជា <strong className="text-emerald-700">Allow</strong> នៅកន្លែងដដែលផងដែរ។
                    </span>
                  </li>
                </ol>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Settings className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>វិធីទី ២ · កំណត់ទូទៅក្នុង Settings របស់ iPhone</span>
                </div>

                <ol className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-slate-500 shrink-0 mt-0.5 tabular-nums">
                      01.
                    </span>
                    <span>
                      ចូលទៅកាន់ <strong className="text-slate-900">Settings</strong> របស់ iPhone រួចចុច{' '}
                      <strong className="text-slate-900">Apps</strong>{' '}
                      <span aria-hidden="true">/</span>{' '}
                      <strong className="text-slate-900">Safari</strong>។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-slate-500 shrink-0 mt-0.5 tabular-nums">
                      02.
                    </span>
                    <span>
                      អូសចុះក្រោមដល់ផ្នែក Settings for Websites ហើយចុច{' '}
                      <strong className="text-slate-900">Camera</strong> រួចជ្រើសរើស{' '}
                      <strong className="text-emerald-700">Allow</strong>។
                    </span>
                  </li>
                </ol>
              </div>
            </>
          )}

          {activeTab === 'android' && (
            <>
              <div className="rounded-xl bg-emerald-50/85 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-emerald-950">
                <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs leading-relaxed">
                  លើទូរស័ព្ទ Android កម្មវិធី <strong className="font-bold">Google Chrome</strong> អាចចងចាំ{' '}
                  <strong className="font-bold">Allow Camera រហូត</strong> បានដោយស្វ័យប្រវត្តិ (លើកលែងតែបើកក្នុង Incognito Tab)។
                </p>
              </div>

              <div className="space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>វិធីកំណត់ Allow រហូតលើ Google Chrome (Android)</span>
                </div>

                <ol className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      01.
                    </span>
                    <span>
                      ពេល Chrome លោតសួរដំបូង សូមចុច <strong className="text-emerald-700">While using the app</strong> ឬ{' '}
                      <strong className="text-emerald-700">Allow</strong> (កុំចុច Only this time)។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      02.
                    </span>
                    <span>
                      បើធ្លាប់ចុចបិទ ឬនៅតែសួរ៖ ចុចរូប <strong className="text-slate-900">Tune / Lock</strong> នៅខាងឆ្វេងរបារ URL ក្នុង Chrome រួចចូល{' '}
                      <strong className="text-slate-900">Permissions</strong> ហើយបើក{' '}
                      <strong className="text-emerald-700">Camera = Allow</strong> (និង Location = Allow)។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      03.
                    </span>
                    <span>
                      បើនៅមិនដំណើរការ សូមចូល <strong className="text-slate-900">Settings</strong> របស់ទូរស័ព្ទ{' '}
                      <span aria-hidden="true">→</span> <strong className="text-slate-900">Apps</strong>{' '}
                      <span aria-hidden="true">→</span> <strong className="text-slate-900">Chrome</strong>{' '}
                      <span aria-hidden="true">→</span> <strong className="text-slate-900">Permissions</strong>{' '}
                      <span aria-hidden="true">→</span> <strong className="text-slate-900">Camera</strong> ហើយជ្រើស{' '}
                      <strong className="text-emerald-700">Allow only while using the app</strong>។
                    </span>
                  </li>
                </ol>
              </div>
            </>
          )}

          {activeTab === 'desktop' && (
            <>
              <div className="rounded-xl bg-indigo-50/85 border border-indigo-200 p-3.5 flex items-start gap-2.5 text-indigo-950">
                <Info className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                <p className="text-xs leading-relaxed">
                  Google Chrome លើកុំព្យូទ័រ (Windows / Mac) រក្សាទុកសិទ្ធិ Allow ជារៀងរហូត ប្រសិនបើអ្នកមិនបើកក្នុង Incognito ឬជ្រើស "Allow this time"។
                </p>
              </div>

              <div className="space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>វិធីកំណត់ Allow រហូតលើ Google Chrome (កុំព្យូទ័រ)</span>
                </div>

                <ol className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      01.
                    </span>
                    <span>
                      ចុចរូប <strong className="text-slate-900">Tune / Lock</strong> នៅខាងឆ្វេងរបារអាសយដ្ឋាន URL របស់ Chrome។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      02.
                    </span>
                    <span>
                      ចុច <strong className="text-slate-900">Site settings</strong> រួចស្វែងរក{' '}
                      <strong className="text-slate-900">Camera</strong> ហើយជ្រើសរើស{' '}
                      <strong className="text-emerald-700">Allow</strong> (ជៀសវាងពាក្យ Ask ឬ Allow this time)។
                    </span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono font-bold text-indigo-600 shrink-0 mt-0.5 tabular-nums">
                      03.
                    </span>
                    <span>
                      ត្រឡប់មកផ្ទាំងស្កេនវិញ រួចចុច <strong className="text-slate-900">Reload</strong> ទំព័រម្តងជាការស្រេច។
                    </span>
                  </li>
                </ol>
              </div>
            </>
          )}
        </div>

        {/* Sticky Bottom CTA */}
        <div className="px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-100 bg-slate-50/70 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer transition-colors duration-150"
          >
            យល់ព្រម / បិទ
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
