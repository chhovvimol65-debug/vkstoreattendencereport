export type CspMode = 'report-only' | 'enforce' | 'off';

const UNCONFIGURED_PLACEHOLDER_HOST = 'unconfigured.invalid';

export function parseCspMode(raw: string | undefined): CspMode {
  const normalized = (raw || '').trim().toLowerCase();
  if (normalized === 'enforce') return 'enforce';
  if (normalized === 'off') return 'off';
  return 'report-only';
}

export function extractSupabaseOrigins(supabaseUrl: string | undefined): {
  httpOrigin: string | null;
  wsOrigin: string | null;
} {
  const raw = (supabaseUrl || '').trim();
  if (!raw) {
    return { httpOrigin: null, wsOrigin: null };
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { httpOrigin: null, wsOrigin: null };
    }
    if (parsed.hostname.toLowerCase() === UNCONFIGURED_PLACEHOLDER_HOST) {
      return { httpOrigin: null, wsOrigin: null };
    }
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      httpOrigin: parsed.origin,
      wsOrigin: `${wsProtocol}//${parsed.host}`,
    };
  } catch {
    return { httpOrigin: null, wsOrigin: null };
  }
}

export function buildCspPolicy(supabaseUrl: string | undefined): string {
  const { httpOrigin, wsOrigin } = extractSupabaseOrigins(supabaseUrl);
  const connectSources = ["'self'"];
  if (httpOrigin) connectSources.push(httpOrigin);
  if (wsOrigin) connectSources.push(wsOrigin);

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
    `connect-src ${connectSources.join(' ')}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function buildSecurityHeaders(
  env: Record<string, string | undefined>,
  supabaseUrl?: string,
  isHttps = false
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };

  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=31536000';
  }

  const cspMode = parseCspMode(env.CSP_MODE);
  if (cspMode !== 'off') {
    const resolvedSupabaseUrl =
      (supabaseUrl || '').trim() ||
      (env.SUPABASE_URL || '').trim() ||
      (env.VITE_SUPABASE_URL || '').trim();
    const policy = buildCspPolicy(resolvedSupabaseUrl);
    const headerName =
      cspMode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
    headers[headerName] = policy;
  }

  return headers;
}
