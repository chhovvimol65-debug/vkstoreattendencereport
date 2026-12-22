export type CameraFacing = 'environment' | 'user';
export type CameraPermissionState = 'granted' | 'prompt' | 'denied' | 'unknown';

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
}

const DEVICE_STORAGE_PREFIX = 'vk_camera_device_id_';

// Session-scoped live stream registry (survives view switches & scan closes until logout/pagehide)
const sessionStreams: Partial<Record<CameraFacing, MediaStream>> = {};
let unloadListenerAttached = false;

function ensureUnloadCleanup() {
  if (unloadListenerAttached || typeof window === 'undefined') return;
  unloadListenerAttached = true;
  window.addEventListener('pagehide', () => {
    releaseAllCameraStreams();
  });
}

function getSavedDeviceId(facing: CameraFacing): string | null {
  try {
    return window.localStorage.getItem(`${DEVICE_STORAGE_PREFIX}${facing}`);
  } catch {
    return null;
  }
}

function saveDeviceId(facing: CameraFacing, stream: MediaStream) {
  try {
    const track = stream.getVideoTracks()[0];
    const deviceId = track?.getSettings?.().deviceId;
    if (deviceId) {
      window.localStorage.setItem(`${DEVICE_STORAGE_PREFIX}${facing}`, deviceId);
    }
  } catch {
    // Ignore storage errors
  }
}

function isStreamLive(stream: MediaStream | undefined): stream is MediaStream {
  if (!stream) return false;
  const tracks = stream.getVideoTracks();
  return tracks.length > 0 && tracks.some((t) => t.readyState === 'live');
}

function setStreamTorch(stream: MediaStream, enabled: boolean) {
  stream.getVideoTracks().forEach((track) => {
    try {
      const caps = track.getCapabilities?.() as ExtendedMediaTrackCapabilities | undefined;
      if (caps?.torch && track.applyConstraints) {
        void track
          .applyConstraints({
            advanced: [{ torch: enabled } as ExtendedMediaTrackConstraintSet],
          })
          .catch(() => {});
      }
    } catch {
      // Ignore torch errors
    }
  });
}

function stopStreamTracks(stream: MediaStream | undefined) {
  if (!stream) return;
  setStreamTorch(stream, false);
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore track stop errors
    }
  });
}

export interface IosBrowserEnvironment {
  isIos: boolean;
  isAndroid: boolean;
  isIosChrome: boolean;
  isIosSafari: boolean;
  isThirdPartyIosBrowser: boolean;
  isStandalone: boolean;
  browserLabel: string;
  defaultGuidePlatform: 'ios' | 'android' | 'desktop';
}

export function detectIosBrowserEnvironment(): IosBrowserEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIos: false,
      isAndroid: false,
      isIosChrome: false,
      isIosSafari: false,
      isThirdPartyIosBrowser: false,
      isStandalone: false,
      browserLabel: 'Browser',
      defaultGuidePlatform: 'ios',
    };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = !isIos && /Android/i.test(ua);

  const isIosChrome = isIos && /CriOS/i.test(ua);
  const isInAppWebView =
    isIos && /FBAN|FBAV|Instagram|Line|Telegram|MicroMessenger|wv\)/i.test(ua);
  const isOtherThirdParty = isIos && /FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  const isThirdPartyIosBrowser = isIosChrome || isInAppWebView || isOtherThirdParty;
  const isIosSafari = isIos && !isThirdPartyIosBrowser && /Safari/i.test(ua);
  const isChromeOther = !isIos && /Chrome|CriOS/i.test(ua) && !/Edg|OPR/i.test(ua);

  const navWithStandalone = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    Boolean(navWithStandalone.standalone) ||
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);

  const browserLabel = isIosChrome
    ? 'Chrome លើ iPhone'
    : isInAppWebView
      ? 'In-App Browser'
      : isOtherThirdParty
        ? 'Browser ផ្សេងលើ iPhone'
        : isIosSafari
          ? 'Safari'
          : isAndroid && isChromeOther
            ? 'Chrome លើ Android'
            : isChromeOther
              ? 'Google Chrome'
              : 'Browser';

  const defaultGuidePlatform: 'ios' | 'android' | 'desktop' = isIos
    ? 'ios'
    : isAndroid
      ? 'android'
      : 'desktop';

  return {
    isIos,
    isAndroid,
    isIosChrome,
    isIosSafari,
    isThirdPartyIosBrowser,
    isStandalone,
    browserLabel,
    defaultGuidePlatform,
  };
}

export function subscribeCameraPermissionState(
  onChange: (state: CameraPermissionState) => void
): () => void {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    onChange('unknown');
    return () => {};
  }

  let active = true;
  let statusRef: PermissionStatus | null = null;

  const handleChange = () => {
    if (!active || !statusRef) return;
    const s = statusRef.state;
    onChange(s === 'granted' || s === 'prompt' || s === 'denied' ? s : 'unknown');
  };

  navigator.permissions
    .query({ name: 'camera' as PermissionName })
    .then((status) => {
      if (!active) return;
      statusRef = status;
      handleChange();
      status.addEventListener?.('change', handleChange);
    })
    .catch(() => {
      if (active) onChange('unknown');
    });

  return () => {
    active = false;
    statusRef?.removeEventListener?.('change', handleChange);
  };
}

export async function copyUrlToClipboard(url?: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const targetUrl = url || window.location.href;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(targetUrl);
      return true;
    }
  } catch {
    // Fall through to legacy execCommand fallback for restricted mobile WebViews
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = targetUrl;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function getCameraPermissionState(): Promise<CameraPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Suspends the stream visually and shuts off any torch while keeping the authorized
 * MediaStream alive for the active user session so subsequent scans don't re-prompt.
 */
export function suspendCameraStream(facing: CameraFacing) {
  const stream = sessionStreams[facing];
  if (!stream) return;
  setStreamTorch(stream, false);
  stream.getVideoTracks().forEach((track) => {
    track.enabled = false;
  });
}

/**
 * Fully stops all cached camera tracks (invoked on logout or page close).
 */
export function releaseAllCameraStreams() {
  (['environment', 'user'] as CameraFacing[]).forEach((facing) => {
    const stream = sessionStreams[facing];
    if (stream) {
      stopStreamTracks(stream);
      delete sessionStreams[facing];
    }
  });
}

/**
 * Returns an active MediaStream for the requested facing mode.
 * Reuses any live paused stream from the current session first to avoid repeated
 * browser camera permission dialogs on every scan.
 */
export async function acquireCameraStream(
  facing: CameraFacing
): Promise<{ stream: MediaStream; reused: boolean }> {
  ensureUnloadCleanup();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('កម្មវិធីរុករក ឬឧបករណ៍នេះមិនគាំទ្រការបើកកាមេរ៉ាស្កេន QR ទេ។');
  }

  // Stop the opposite facing stream before activating to prevent mobile hardware locks
  const oppositeFacing: CameraFacing = facing === 'environment' ? 'user' : 'environment';
  if (sessionStreams[oppositeFacing]) {
    stopStreamTracks(sessionStreams[oppositeFacing]);
    delete sessionStreams[oppositeFacing];
  }

  const cached = sessionStreams[facing];
  if (isStreamLive(cached)) {
    cached.getVideoTracks().forEach((track) => {
      track.enabled = true;
    });
    return { stream: cached, reused: true };
  }

  if (cached) {
    delete sessionStreams[facing];
  }

  const savedDeviceId = getSavedDeviceId(facing);
  const permState = savedDeviceId ? await getCameraPermissionState() : 'unknown';
  let stream: MediaStream;

  // Only attempt exact savedDeviceId when permission is already granted so ungranted
  // browsers (like iOS WebKit after reload) do not prompt twice on fallback.
  if (savedDeviceId && permState === 'granted') {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: savedDeviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch {
      stream = await requestWithFacingFallback(facing);
    }
  } else {
    stream = await requestWithFacingFallback(facing);
  }

  sessionStreams[facing] = stream;
  saveDeviceId(facing, stream);

  stream.getVideoTracks().forEach((track) => {
    track.addEventListener(
      'ended',
      () => {
        if (sessionStreams[facing] === stream) {
          delete sessionStreams[facing];
        }
      },
      { once: true }
    );
  });

  return { stream, reused: false };
}

async function requestWithFacingFallback(facing: CameraFacing): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch {
    return await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
  }
}
