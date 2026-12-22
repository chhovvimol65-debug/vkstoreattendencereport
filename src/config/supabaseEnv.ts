export interface SupabaseEnvState {
  url: string;
  anonKey: string;
  projectRef: string;
  isConfigured: boolean;
  errorMessage: string | null;
}

export const MISSING_SUPABASE_ENV_MESSAGE =
  'មិនទាន់បានកំណត់ VITE_SUPABASE_URL និង VITE_SUPABASE_ANON_KEY នៅក្នុង Environment Variables ទេ។ សូមបន្ថែមវាក្នុងឯកសារ .env ឬការកំណត់ Environment Variables លើ Hosting (Vercel)។';

const PLACEHOLDER_URL = 'https://unconfigured.invalid';
const PLACEHOLDER_ANON_KEY = 'unconfigured-supabase-anon-key';

function extractSupabaseProjectRef(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'unconfigured.invalid') return '';
    const firstLabel = host.split('.')[0] || '';
    return firstLabel;
  } catch {
    return '';
  }
}

function readRawEnvValue(viteKey: string, serverKey?: string): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    if (metaEnv && typeof metaEnv[viteKey] === 'string') {
      const trimmed = (metaEnv[viteKey] as string).trim();
      if (trimmed) return trimmed;
    }
  } catch {
    // import.meta.env unavailable in non-Vite runtimes
  }

  if (typeof process !== 'undefined' && process.env) {
    if (serverKey && typeof process.env[serverKey] === 'string') {
      const trimmed = process.env[serverKey]!.trim();
      if (trimmed) return trimmed;
    }
    if (typeof process.env[viteKey] === 'string') {
      const trimmed = process.env[viteKey]!.trim();
      if (trimmed) return trimmed;
    }
  }

  return '';
}

export function isValidSupabaseHttpUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function readSupabaseEnv(): SupabaseEnvState {
  const url = readRawEnvValue('VITE_SUPABASE_URL', 'SUPABASE_URL');
  const anonKey = readRawEnvValue('VITE_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY');
  const validUrl = isValidSupabaseHttpUrl(url);
  const isConfigured = Boolean(validUrl && anonKey);

  return {
    url: validUrl ? url : '',
    anonKey,
    projectRef: validUrl ? extractSupabaseProjectRef(url) : '',
    isConfigured,
    errorMessage: isConfigured ? null : MISSING_SUPABASE_ENV_MESSAGE,
  };
}

export function getSafeSupabaseClientArgs(): {
  url: string;
  anonKey: string;
  env: SupabaseEnvState;
} {
  const env = readSupabaseEnv();
  return {
    url: env.url || PLACEHOLDER_URL,
    anonKey: env.anonKey || PLACEHOLDER_ANON_KEY,
    env,
  };
}
