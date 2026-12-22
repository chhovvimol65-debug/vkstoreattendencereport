import { createHash, timingSafeEqual } from 'node:crypto';

export interface CronHeadersLike {
  authorization?: string | string[];
  'x-cron-secret'?: string | string[];
}

export type CronAuthResult =
  | { ok: true }
  | {
      ok: false;
      status: 503 | 401;
      code: 'MISSING_CRON_SECRET' | 'UNAUTHORIZED_CRON';
      message: string;
    };

function readFirstHeaderValue(raw: string | string[] | undefined): string {
  if (Array.isArray(raw)) {
    return typeof raw[0] === 'string' ? raw[0].trim() : '';
  }
  return typeof raw === 'string' ? raw.trim() : '';
}

export function extractCronSecretFromHeaders(headers: CronHeadersLike): string {
  const authHeader = readFirstHeaderValue(headers.authorization);
  if (authHeader) {
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    return bearerMatch ? bearerMatch[1].trim() : '';
  }
  return readFirstHeaderValue(headers['x-cron-secret']);
}

function constantTimeSecretMatch(provided: string, expected: string): boolean {
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function verifyCronRequest(
  headers: CronHeadersLike,
  envCronSecret: string | undefined
): CronAuthResult {
  const expected = (envCronSecret || '').trim();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      code: 'MISSING_CRON_SECRET',
      message: 'មិនទាន់បានកំណត់ CRON_SECRET នៅក្នុង Server Environment Variables ទេ។',
    };
  }

  const provided = extractCronSecretFromHeaders(headers);
  if (!provided || !constantTimeSecretMatch(provided, expected)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED_CRON',
      message: 'ការផ្ទៀងផ្ទាត់ CRON_SECRET មិនត្រឹមត្រូវទេ (Unauthorized)។',
    };
  }

  return { ok: true };
}
