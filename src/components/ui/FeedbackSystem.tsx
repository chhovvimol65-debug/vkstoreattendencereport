import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';

export type FeedbackTone = 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type ConfirmResolution = 'confirm' | 'secondary' | 'cancel';

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: string[];
  tone?: FeedbackTone;
  confirmText?: string;
  secondaryText?: string;
  cancelText?: string;
}

export interface ToastOptions {
  type?: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  durationMs?: number;
}

interface ActiveConfirm extends ConfirmOptions {
  id: number;
  resolve: (result: ConfirmResolution) => void;
}

interface ActiveToast extends ToastOptions {
  id: number;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface FeedbackContextValue {
  confirm: (options: ConfirmOptions) => Promise<ConfirmResolution>;
  toast: (options: ToastOptions) => void;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export const useFeedback = (): FeedbackContextValue => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within a FeedbackProvider');
  }
  return ctx;
};

export const getInputValidationClass = (hasError: boolean, extra = ''): string => {
  const base = hasError
    ? 'border-rose-600 bg-rose-50/50 text-slate-900 ring-2 ring-rose-500/20 focus:border-rose-600 focus:ring-rose-500/30'
    : 'border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20';
  return `${base} ${extra}`.trim();
};

export const FormFieldError: React.FC<{ message?: string; id?: string }> = ({ message, id }) => {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold leading-snug text-rose-700"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
      <span>{message}</span>
    </p>
  );
};

export const focusFirstInvalidField = (root?: HTMLElement | null): void => {
  const scope = root || document;
  const target = scope.querySelector<HTMLElement>(
    '[aria-invalid="true"], input.border-rose-600, select.border-rose-600, textarea.border-rose-600'
  );
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      try {
        target.focus({ preventScroll: true });
      } catch {
        // Ignore non-focusable elements
      }
    }, 120);
  }
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [confirmQueue, setConfirmQueue] = useState<ActiveConfirm[]>([]);
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const currentConfirm = confirmQueue[0] || null;

  const dismissToast = useCallback((id: number) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    ({ type = 'info', title, message, durationMs }: ToastOptions) => {
      const id = nextIdRef.current++;
      const duration = durationMs ?? (type === 'error' ? 5600 : 3800);
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
      timersRef.current.set(id, timer);
    },
    []
  );

  const confirm = useCallback((options: ConfirmOptions): Promise<ConfirmResolution> => {
    return new Promise((resolve) => {
      const id = nextIdRef.current++;
      setConfirmQueue((prev) => [...prev, { ...options, id, resolve }]);
    });
  }, []);

  const resolveCurrentConfirm = useCallback((result: ConfirmResolution) => {
    setConfirmQueue((prev) => {
      if (prev.length === 0) return prev;
      const [active, ...rest] = prev;
      active.resolve(result);
      return rest;
    });
  }, []);

  useEffect(() => {
    if (!currentConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        resolveCurrentConfirm('cancel');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [currentConfirm, resolveCurrentConfirm]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      timersRef.current.clear();
    };
  }, []);

  const renderConfirmTone = (tone: FeedbackTone = 'primary') => {
    switch (tone) {
      case 'danger':
        return {
          iconBg: 'bg-rose-100 text-rose-700 border-rose-200',
          confirmBtn:
            'bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-900/15 focus-visible:outline-rose-600',
          Icon: ShieldAlert,
        };
      case 'warning':
        return {
          iconBg: 'bg-amber-100 text-amber-800 border-amber-200',
          confirmBtn:
            'bg-amber-600 hover:bg-amber-700 text-white shadow-sm shadow-amber-900/15 focus-visible:outline-amber-600',
          Icon: AlertTriangle,
        };
      case 'success':
        return {
          iconBg: 'bg-emerald-100 text-emerald-700 border-emerald-200',
          confirmBtn:
            'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-900/15 focus-visible:outline-emerald-600',
          Icon: CheckCircle2,
        };
      default:
        return {
          iconBg: 'bg-indigo-100 text-indigo-700 border-indigo-200',
          confirmBtn:
            'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-900/15 focus-visible:outline-indigo-600',
          Icon: Info,
        };
    }
  };

  const renderToastStyle = (type: ActiveToast['type']) => {
    switch (type) {
      case 'success':
        return {
          border: 'border-emerald-300 bg-white ring-1 ring-emerald-500/15',
          accent: 'bg-emerald-600',
          iconWrap: 'bg-emerald-100 text-emerald-700',
          Icon: CheckCircle2,
        };
      case 'error':
        return {
          border: 'border-rose-300 bg-white ring-1 ring-rose-500/20',
          accent: 'bg-rose-600',
          iconWrap: 'bg-rose-100 text-rose-700',
          Icon: AlertCircle,
        };
      case 'warning':
        return {
          border: 'border-amber-300 bg-white ring-1 ring-amber-500/20',
          accent: 'bg-amber-600',
          iconWrap: 'bg-amber-100 text-amber-800',
          Icon: AlertTriangle,
        };
      default:
        return {
          border: 'border-indigo-300 bg-white ring-1 ring-indigo-500/15',
          accent: 'bg-indigo-600',
          iconWrap: 'bg-indigo-100 text-indigo-700',
          Icon: Info,
        };
    }
  };

  const portalRoot = typeof document !== 'undefined' ? document.body : null;

  return (
    <FeedbackContext.Provider value={{ confirm, toast }}>
      {children}

      {portalRoot &&
        createPortal(
          <>
            {/* Floating Toast Notification Stack */}
            {toasts.length > 0 && (
              <div
                aria-live="polite"
                aria-atomic="false"
                className="no-print fixed top-3 right-3 left-3 sm:left-auto sm:top-4 sm:right-4 z-[100] flex flex-col gap-2.5 sm:w-[420px] max-w-full pointer-events-none"
              >
                {toasts.map((item) => {
                  const style = renderToastStyle(item.type);
                  const ToastIcon = style.Icon;
                  return (
                    <div
                      key={item.id}
                      role="status"
                      className={`pointer-events-auto relative overflow-hidden rounded-2xl border shadow-xl shadow-slate-900/15 animate-toast-enter ${style.border}`}
                    >
                      <div className={`absolute inset-y-0 left-0 w-1.5 ${style.accent}`} />
                      <div className="flex items-start gap-3 pl-4 pr-3 py-3.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.iconWrap}`}
                        >
                          <ToastIcon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-bold text-slate-900 leading-snug">
                            {item.title}
                          </p>
                          {item.message && (
                            <p className="mt-1 text-[13.5px] text-slate-700 leading-relaxed break-words">
                              {item.message}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => dismissToast(item.id)}
                          aria-label="បិទសារជូនដំណឹង"
                          className="min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Global Confirmation Alert Dialog */}
            {currentConfirm &&
              (() => {
                const toneStyle = renderConfirmTone(currentConfirm.tone);
                const ConfirmIcon = toneStyle.Icon;
                return (
                  <div
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="fb-confirm-title"
                    aria-describedby="fb-confirm-desc"
                    className="no-print fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
                  >
                    <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl shadow-slate-950/25 overflow-hidden">
                      <div className="p-5 sm:p-6">
                        <div className="flex items-start gap-4">
                          <div
                            className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${toneStyle.iconBg}`}
                          >
                            <ConfirmIcon className="w-6 h-6" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3
                              id="fb-confirm-title"
                              className="text-lg sm:text-xl font-bold text-slate-900 leading-snug"
                            >
                              {currentConfirm.title}
                            </h3>
                            <p
                              id="fb-confirm-desc"
                              className="mt-2 text-[15px] text-slate-700 leading-relaxed whitespace-pre-line"
                            >
                              {currentConfirm.message}
                            </p>

                            {currentConfirm.details && currentConfirm.details.length > 0 && (
                              <ul className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 space-y-1.5 text-[13.5px] text-slate-800">
                                {currentConfirm.details.map((line, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span
                                      className="mt-2 w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>{line}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => resolveCurrentConfirm('cancel')}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[14.5px] font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          {currentConfirm.cancelText || 'បន្តកែប្រែ / នៅបន្ត'}
                        </button>

                        {currentConfirm.secondaryText && (
                          <button
                            type="button"
                            onClick={() => resolveCurrentConfirm('secondary')}
                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[14.5px] font-semibold shadow-sm transition-colors cursor-pointer"
                          >
                            {currentConfirm.secondaryText}
                          </button>
                        )}

                        <button
                          type="button"
                          autoFocus
                          onClick={() => resolveCurrentConfirm('confirm')}
                          className={`min-h-[44px] px-5 py-2.5 rounded-xl text-[14.5px] font-bold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${toneStyle.confirmBtn}`}
                        >
                          {currentConfirm.confirmText || 'យល់ព្រម'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
          </>,
          portalRoot
        )}
    </FeedbackContext.Provider>
  );
};
