export type MobileLandingPreference = 'home' | 'scanner';
export type AppTextScale = 'normal' | 'large';

export interface AppUserPreferences {
  mobileLanding: MobileLandingPreference;
  textScale: AppTextScale;
}

const PREFS_STORAGE_KEY = 'sa_app_preferences';

export const DEFAULT_APP_PREFERENCES: AppUserPreferences = {
  mobileLanding: 'home',
  textScale: 'normal',
};

export function getAppPreferences(): AppUserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppUserPreferences> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_APP_PREFERENCES };
    }
    return {
      mobileLanding: parsed.mobileLanding === 'scanner' ? 'scanner' : 'home',
      textScale: parsed.textScale === 'large' ? 'large' : 'normal',
    };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function applyTextScaleToDocument(scale: AppTextScale): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (scale === 'large') {
    root.dataset.textScale = 'large';
  } else {
    delete root.dataset.textScale;
  }
}

export function saveAppPreferences(
  partial: Partial<AppUserPreferences>
): AppUserPreferences {
  const current = getAppPreferences();
  const next: AppUserPreferences = {
    mobileLanding:
      partial.mobileLanding !== undefined
        ? partial.mobileLanding === 'scanner'
          ? 'scanner'
          : 'home'
        : current.mobileLanding,
    textScale:
      partial.textScale !== undefined
        ? partial.textScale === 'large'
          ? 'large'
          : 'normal'
        : current.textScale,
  };
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
  applyTextScaleToDocument(next.textScale);
  return next;
}
