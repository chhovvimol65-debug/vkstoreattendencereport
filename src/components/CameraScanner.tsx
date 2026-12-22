import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import jsQR from 'jsqr';
import {
  Camera,
  SwitchCamera,
  Flashlight,
  FlashlightOff,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  ScanLine,
  X,
} from 'lucide-react';
import {
  CameraFacing,
  acquireCameraStream,
  releaseAllCameraStreams,
  getCameraPermissionState,
} from '../utils/cameraSession';

export interface CameraScanValidationResult {
  accepted: boolean;
  closeOnError?: boolean;
  errorMessage?: string;
}

export interface CameraScannerAlert {
  title: string;
  detail?: string;
  type: 'success' | 'error' | 'warning';
}

export interface CameraScannerProps {
  startButtonLabel?: string;
  closeButtonLabel?: string;
  tone?: 'checkin' | 'checkout';
  disabled?: boolean;
  isProcessing?: boolean;
  processingLabel?: string;
  externalAlert?: CameraScannerAlert | null;
  onDismissExternalAlert?: () => void;
  gpsStatusBadge?: { text: string; ok: boolean } | null;
  onOpenChange?: (isOpen: boolean) => void;
  onInitializingChange?: (isInitializing: boolean) => void;
  onOpenPermissionGuide?: () => void;
  onScanStart?: () => void;
  onScan: (rawData: string) => Promise<CameraScanValidationResult> | CameraScanValidationResult;
  onErrorChange?: (message: string | null) => void;
  cooldownMs?: number;
  soundEnabled?: boolean;
  vibrateEnabled?: boolean;
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

export const CameraScanner: React.FC<CameraScannerProps> = ({
  startButtonLabel = 'ចុចបើកកាមេរ៉ា និងស្កេន QR',
  closeButtonLabel = 'បិទកាមេរ៉ា',
  tone = 'checkin',
  disabled = false,
  isProcessing = false,
  processingLabel = 'កំពុងដំណើរការ...',
  externalAlert = null,
  onDismissExternalAlert,
  gpsStatusBadge = null,
  onOpenChange,
  onInitializingChange,
  onOpenPermissionGuide,
  onScanStart,
  onScan,
  onErrorChange,
  cooldownMs = 2000,
  soundEnabled = true,
  vibrateEnabled = true,
}) => {
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [streamVersion, setStreamVersion] = useState<number>(0);
  const [isInitializingCamera, setIsInitializingCamera] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const facingRef = useRef<CameraFacing>('environment');
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastScanAttemptRef = useRef<number>(0);
  const lastMismatchAtRef = useRef<number>(0);
  const verifyingRef = useRef<boolean>(false);
  const isScanningRef = useRef<boolean>(false);

  const updateError = useCallback(
    (msg: string | null) => {
      setScanError(msg);
      onErrorChange?.(msg);
    },
    [onErrorChange]
  );

  const unlockAudioContext = useCallback(() => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // AudioContext unavailable
    }
  }, [soundEnabled]);

  const playSuccessFeedback = useCallback(() => {
    if (
      vibrateEnabled &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(80);
      } catch {
        // Ignore vibrate failure
      }
    }

    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      const ctx =
        audioCtxRef.current && audioCtxRef.current.state !== 'closed'
          ? audioCtxRef.current
          : new AudioCtor();
      audioCtxRef.current = ctx;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.linearRampToValueAtTime(0.07, now + startOffset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      playTone(880, 0, 0.08);
      playTone(1174.66, 0.075, 0.11);
    } catch {
      // Safe fallback
    }
  }, [soundEnabled, vibrateEnabled]);

  const playErrorFeedback = useCallback(() => {
    if (
      vibrateEnabled &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate([70, 50, 70]);
      } catch {
        // Ignore vibrate failure
      }
    }

    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;

      const ctx =
        audioCtxRef.current && audioCtxRef.current.state !== 'closed'
          ? audioCtxRef.current
          : new AudioCtor();
      audioCtxRef.current = ctx;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const playBuzz = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.linearRampToValueAtTime(0.07, now + startOffset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      playBuzz(320, 0, 0.09);
      playBuzz(240, 0.11, 0.13);
    } catch {
      // Safe fallback
    }
  }, [soundEnabled, vibrateEnabled]);

  const stopCamera = useCallback(() => {
    isScanningRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // Ignore pause error
      }
      videoRef.current.srcObject = null;
    }

    // Fully stop all hardware camera tracks so the camera indicator turns off immediately
    releaseAllCameraStreams();
    streamRef.current = null;
    verifyingRef.current = false;
    setTorchEnabled(false);
    setTorchSupported(false);
    setIsScanning(false);
  }, []);

  useEffect(() => {
    return () => {
      isScanningRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      releaseAllCameraStreams();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    onOpenChange?.(isScanning);
  }, [isScanning, onOpenChange]);

  useEffect(() => {
    onInitializingChange?.(isInitializingCamera);
  }, [isInitializingCamera, onInitializingChange]);

  useEffect(() => {
    return () => {
      onOpenChange?.(false);
      onInitializingChange?.(false);
    };
  }, [onOpenChange, onInitializingChange]);

  // Lock page scroll and support Escape key while fullscreen/modal scanner is open
  useEffect(() => {
    if (!isScanning || typeof document === 'undefined') return;
    document.body.classList.add('overflow-hidden');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        updateError(null);
        stopCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('overflow-hidden');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isScanning, isProcessing, stopCamera, updateError]);

  const startCamera = useCallback(
    async (preferredFacing: CameraFacing = cameraFacing) => {
      if (disabled || isProcessing || isInitializingCamera) return;
      unlockAudioContext();
      updateError(null);
      onScanStart?.();
      setIsInitializingCamera(true);

      try {
        const permState = await getCameraPermissionState();
        if (permState === 'denied') {
          updateError(
            'សិទ្ធិកាមេរ៉ាត្រូវបានបិទលើ Browser។ សូមចុចរូបសោនៅរបារអាសយដ្ឋាន រួចជ្រើសរើស Allow (Always Allow) ដើម្បីប្រើកាមេរ៉ាដោយមិនសួរម្តងទៀត។'
          );
          setIsScanning(false);
          return;
        }

        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }

        const { stream } = await acquireCameraStream(preferredFacing);
        const videoTrack = stream.getVideoTracks()[0];
        let canTorch = false;
        try {
          const caps = videoTrack?.getCapabilities?.() as ExtendedMediaTrackCapabilities | undefined;
          canTorch = Boolean(caps?.torch);
        } catch {
          canTorch = false;
        }

        facingRef.current = preferredFacing;
        streamRef.current = stream;
        verifyingRef.current = false;
        isScanningRef.current = true;
        setCameraFacing(preferredFacing);
        setTorchSupported(canTorch);
        setTorchEnabled(false);
        setIsScanning(true);
        setStreamVersion((v) => v + 1);
      } catch (err: unknown) {
        isScanningRef.current = false;
        const msg = (err as Error)?.message || '';
        updateError(
          `មិនអាចបើកកាមេរ៉ាបានទេ (${msg || 'Permission Denied'})។ សូមជ្រើសរើស Allow (Always Allow) លើ Browser ដើម្បីកុំឱ្យសួររាល់ពេល។`
        );
        setIsScanning(false);
      } finally {
        setIsInitializingCamera(false);
      }
    },
    [
      cameraFacing,
      disabled,
      isProcessing,
      isInitializingCamera,
      onScanStart,
      unlockAudioContext,
      updateError,
    ]
  );

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported || !track.applyConstraints) return;
    const nextState = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as ExtendedMediaTrackConstraintSet],
      });
      setTorchEnabled(nextState);
    } catch {
      setTorchSupported(false);
      setTorchEnabled(false);
    }
  };

  const onScanRef = useRef(onScan);
  const cooldownMsRef = useRef(cooldownMs);
  const playSuccessFeedbackRef = useRef(playSuccessFeedback);
  const playErrorFeedbackRef = useRef(playErrorFeedback);
  const stopCameraRef = useRef(stopCamera);
  const updateErrorRef = useRef(updateError);

  onScanRef.current = onScan;
  cooldownMsRef.current = cooldownMs;
  playSuccessFeedbackRef.current = playSuccessFeedback;
  playErrorFeedbackRef.current = playErrorFeedback;
  stopCameraRef.current = stopCamera;
  updateErrorRef.current = updateError;

  useEffect(() => {
    if (!isScanning || !videoRef.current || !streamRef.current) return;

    const video = videoRef.current;
    video.srcObject = streamRef.current;
    video.play().catch(() => {
      /* autoplay handled by muted + playsInline */
    });

    if (!scanCanvasRef.current) {
      scanCanvasRef.current = document.createElement('canvas');
    }

    let loopStopped = false;

    const handleDecoded = async (rawData: string) => {
      if (verifyingRef.current || !isScanningRef.current) return;
      verifyingRef.current = true;

      try {
        const result = await onScanRef.current(rawData);
        if (!isScanningRef.current) return;

        if (result.accepted) {
          updateErrorRef.current(null);
          playSuccessFeedbackRef.current();
          stopCameraRef.current();
        } else if (result.closeOnError) {
          playErrorFeedbackRef.current();
          stopCameraRef.current();
          if (result.errorMessage) {
            updateErrorRef.current(result.errorMessage);
          }
        } else {
          const now = Date.now();
          if (now - lastMismatchAtRef.current >= cooldownMsRef.current) {
            lastMismatchAtRef.current = now;
            playErrorFeedbackRef.current();
            if (result.errorMessage) {
              updateErrorRef.current(result.errorMessage);
            }
          }
          verifyingRef.current = false;
        }
      } catch (err: unknown) {
        if (isScanningRef.current) {
          const now = Date.now();
          if (now - lastMismatchAtRef.current >= cooldownMsRef.current) {
            lastMismatchAtRef.current = now;
            playErrorFeedbackRef.current();
            updateErrorRef.current((err as Error)?.message || 'មានបញ្ហាក្នុងការស្កេន QR Code។');
          }
          verifyingRef.current = false;
        }
      }
    };

    const tick = (timestamp: number) => {
      if (loopStopped || !isScanningRef.current) return;

      if (
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        timestamp - lastScanAttemptRef.current >= 120 &&
        !verifyingRef.current
      ) {
        lastScanAttemptRef.current = timestamp;
        const canvas = scanCanvasRef.current!;
        const scale = Math.min(1, 640 / video.videoWidth);
        const w = Math.max(1, Math.round(video.videoWidth * scale));
        const h = Math.max(1, Math.round(video.videoHeight * scale));

        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            void handleDecoded(code.data);
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      loopStopped = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isScanning, streamVersion]);

  const activeButtonStyles =
    tone === 'checkin'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
      : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm';

  const activeInCameraAlert: CameraScannerAlert | null =
    externalAlert ||
    (scanError
      ? {
          title: 'Scan មិនបានត្រឹមត្រូវ',
          detail: scanError,
          type: 'error',
        }
      : null);

  const scannerOverlayModal =
    isScanning && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="ស្កេន QR Code វត្តមាន"
            className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center sm:p-6 md:p-8"
          >
            {/* Fullscreen on mobile (100dvh), Large centered responsive modal on tablet/desktop */}
            <div className="relative w-full h-dvh sm:h-[min(80dvh,660px)] sm:max-w-3xl sm:rounded-3xl overflow-hidden bg-slate-950 sm:border sm:border-white/15 shadow-2xl flex flex-col justify-between">
              {/* Live Full-Bleed Camera Feed */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover ${
                  cameraFacing === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />

              {/* Spotlight Scrim + Emerald Viewfinder Overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 pb-12 sm:pb-10"
              >
                <div className="relative aspect-square w-60 sm:w-72 max-w-[66vw] max-h-[40dvh] sm:max-h-[48dvh] rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.58)] overflow-hidden">
                  {/* Subtle inner hairline */}
                  <div className="absolute inset-0 rounded-2xl border border-emerald-400/25" />

                  {/* Rounded Emerald Corner Brackets */}
                  <span className="absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-emerald-400 rounded-tl-2xl" />
                  <span className="absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-emerald-400 rounded-tr-2xl" />
                  <span className="absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-emerald-400 rounded-bl-2xl" />
                  <span className="absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-emerald-400 rounded-br-2xl" />

                  {/* Animated Emerald Laser Line */}
                  <div className="absolute inset-3 overflow-hidden">
                    <div className="w-full h-full flex items-center justify-center animate-qr-laser">
                      <div className="w-full h-0.5 rounded-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_14px_2px_rgba(52,211,153,0.85)]" />
                    </div>
                  </div>
                </div>

                <p className="relative z-10 mt-5 text-xs sm:text-sm font-medium text-white/90 text-center drop-shadow-sm">
                  តម្រង់ QR Code ការិយាល័យឱ្យចំកណ្តាលស៊ុម
                </p>
              </div>

              {/* Top Overlay Bar: Live Scanning Status + Live GPS + Top-Right Close Button */}
              <div className="relative z-20 px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-4 bg-gradient-to-b from-slate-950/90 via-slate-950/55 to-transparent space-y-2.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-white min-w-0">
                      {isProcessing ? (
                        <>
                          <span className="animate-spin rounded-full h-4 w-4 border-2 border-emerald-400 border-t-transparent shrink-0" />
                          <span className="text-sm sm:text-base font-semibold truncate">
                            {processingLabel}
                          </span>
                        </>
                      ) : (
                        <>
                          <ScanLine className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-sm sm:text-base font-semibold truncate">
                            កំពុងរង់ចាំស្កេន...
                          </span>
                        </>
                      )}
                    </div>
                    {gpsStatusBadge && (
                      <div className="flex items-center gap-1.5 mt-0.5 text-xs font-mono tabular-nums">
                        <MapPin
                          className={`w-3 h-3 shrink-0 ${
                            gpsStatusBadge.ok ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        />
                        <span
                          className={
                            gpsStatusBadge.ok ? 'text-emerald-300' : 'text-rose-300 font-semibold'
                          }
                        >
                          {gpsStatusBadge.text}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      updateError(null);
                      stopCamera();
                    }}
                    aria-label="បិទផ្ទាំងកាមេរ៉ា"
                    className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-slate-900/75 hover:bg-slate-800 border border-white/15 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>បិទ</span>
                  </button>
                </div>

                {/* Live Alert Banner Visible While Camera is Scanning */}
                {activeInCameraAlert && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className={`animate-toast-enter rounded-2xl border px-3.5 py-3 shadow-2xl backdrop-blur-md flex items-start gap-2.5 ${
                      activeInCameraAlert.type === 'success'
                        ? 'bg-emerald-950/92 border-emerald-400/50 text-white'
                        : activeInCameraAlert.type === 'warning'
                          ? 'bg-amber-950/92 border-amber-400/50 text-white'
                          : 'bg-rose-950/92 border-rose-400/50 text-white'
                    }`}
                  >
                    {activeInCameraAlert.type === 'success' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          activeInCameraAlert.type === 'warning' ? 'text-amber-400' : 'text-rose-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0 flex-1 text-left">
                      <p className="text-xs sm:text-sm font-bold leading-snug">
                        {activeInCameraAlert.title}
                      </p>
                      {activeInCameraAlert.detail && (
                        <p className="text-xs text-white/85 mt-0.5 leading-snug font-mono tabular-nums">
                          {activeInCameraAlert.detail}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        updateError(null);
                        onDismissExternalAlert?.();
                      }}
                      aria-label="បិទសារជូនដំណឹង"
                      className="min-h-[36px] min-w-[36px] -mr-1 -mt-1 rounded-lg hover:bg-white/10 text-white/75 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Processing Lock Veil */}
              {isProcessing && (
                <div className="absolute inset-0 z-10 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center px-6">
                  <div className="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-slate-900/90 border border-emerald-400/30 text-white text-sm sm:text-base font-semibold shadow-xl">
                    <span className="animate-spin rounded-full h-5 w-5 border-2 border-emerald-400 border-t-transparent shrink-0" />
                    <span>{processingLabel}</span>
                  </div>
                </div>
              )}

              {/* Bottom Thumb-Zone Hardware Control Bar */}
              <div className="relative z-20 px-4 sm:px-6 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent">
                <div className="max-w-lg mx-auto flex items-center justify-center gap-2.5 sm:gap-3 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() =>
                      void startCamera(cameraFacing === 'environment' ? 'user' : 'environment')
                    }
                    aria-label="ប្តូរកាមេរ៉ាមុខ ឬក្រោយ"
                    className="min-h-[48px] flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                  >
                    <SwitchCamera className="w-4 h-4 shrink-0" />
                    <span>{cameraFacing === 'environment' ? 'កាមេរ៉ាមុខ' : 'កាមេរ៉ាក្រោយ'}</span>
                  </button>

                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void toggleTorch()}
                      aria-label="បើក ឬបិទភ្លើង Flash"
                      className={`min-h-[48px] flex-1 sm:flex-initial px-4 py-2.5 rounded-xl backdrop-blur-md border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                        torchEnabled
                          ? 'bg-amber-400/25 border-amber-300/60 text-amber-200 hover:bg-amber-400/35'
                          : 'bg-white/12 hover:bg-white/20 border-white/15 text-white'
                      }`}
                    >
                      {torchEnabled ? (
                        <FlashlightOff className="w-4 h-4 text-amber-300 shrink-0" />
                      ) : (
                        <Flashlight className="w-4 h-4 shrink-0" />
                      )}
                      <span>{torchEnabled ? 'បិទ Flash' : 'បើក Flash'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      updateError(null);
                      stopCamera();
                    }}
                    className="min-h-[48px] flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>{closeButtonLabel}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="w-full space-y-3">
      <button
        type="button"
        onClick={() => void startCamera(cameraFacing)}
        disabled={disabled || isProcessing || isInitializingCamera}
        className={`w-full min-h-[54px] py-3.5 px-5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          !disabled && !isProcessing && !isInitializingCamera
            ? `${activeButtonStyles} active:scale-[0.99] cursor-pointer`
            : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
        }`}
      >
        {isProcessing || isInitializingCamera ? (
          <span className="animate-spin rounded-full h-5 w-5 border-2 border-current border-t-transparent shrink-0" />
        ) : (
          <Camera className="w-5 h-5 shrink-0" />
        )}
        <span className="truncate">
          {isProcessing
            ? processingLabel
            : isInitializingCamera
              ? 'កំពុងបើកកាមេរ៉ា...'
              : startButtonLabel}
        </span>
      </button>

      {scannerOverlayModal}

      {scanError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium space-y-2.5 text-center">
          <div className="flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span className="leading-relaxed">{scanError}</span>
          </div>
          {onOpenPermissionGuide && (
            <button
              type="button"
              onClick={onOpenPermissionGuide}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-rose-100/70 border border-rose-200 text-rose-800 font-bold text-xs inline-flex items-center justify-center cursor-pointer transition-colors duration-150"
            >
              មើលវិធីបើក Allow កាមេរ៉ា
            </button>
          )}
        </div>
      )}
    </div>
  );
};
