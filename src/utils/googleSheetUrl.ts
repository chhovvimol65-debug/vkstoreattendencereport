export const GOOGLE_SHEETS_ALLOWED_HOSTS = new Set<string>([
  'docs.google.com',
  'sheets.googleapis.com',
  'spreadsheets.google.com',
]);

export const MAX_GOOGLE_SHEET_REDIRECTS = 3;
export const MAX_GOOGLE_SHEET_CSV_BYTES = 5 * 1024 * 1024; // 5 MB

export function isAllowedGoogleSheetsCsvUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return GOOGLE_SHEETS_ALLOWED_HOSTS.has(host);
  } catch {
    return false;
  }
}

export type GoogleSheetFetchResult =
  | { ok: true; text: string; finalUrl: string; redirectsFollowed: number }
  | { ok: false; status: number; message: string };

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore stream cancellation error
      }
      return {
        ok: false,
        status: 413,
        message: 'ទំហំឯកសារ Google Sheet CSV ធំពេក (លើសពីដែនកំណត់ 5 MB)។',
      };
    }
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    const byteLength = new TextEncoder().encode(text).byteLength;
    if (byteLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        message: 'ទំហំឯកសារ Google Sheet CSV ធំពេក (លើសពីដែនកំណត់ 5 MB)។',
      };
    }
    return { ok: true, text };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancellation error
        }
        return {
          ok: false,
          status: 413,
          message: 'ទំហំឯកសារ Google Sheet CSV ធំពេក (លើសពីដែនកំណត់ 5 MB)។',
        };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release error
    }
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    ok: true,
    text: new TextDecoder('utf-8').decode(combined),
  };
}

export async function fetchGoogleSheetCsvSafely(
  initialUrl: string,
  fetchImpl: typeof fetch = fetch,
  options?: {
    maxRedirects?: number;
    maxBytes?: number;
    timeoutMs?: number;
  }
): Promise<GoogleSheetFetchResult> {
  const maxRedirects = options?.maxRedirects ?? MAX_GOOGLE_SHEET_REDIRECTS;
  const maxBytes = options?.maxBytes ?? MAX_GOOGLE_SHEET_CSV_BYTES;
  const timeoutMs = options?.timeoutMs ?? 10_000;

  let currentUrl = initialUrl;
  if (!isAllowedGoogleSheetsCsvUrl(currentUrl)) {
    return {
      ok: false,
      status: 400,
      message: 'URL Google Sheet មិនត្រឹមត្រូវតាមស្តង់ដារសុវត្ថិភាពទេ។',
    };
  }

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetchImpl(currentUrl, {
      headers: {
        Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8',
        'User-Agent': 'HR-Accounting-App/1.0',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = (response.headers.get('location') || '').trim();
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cancellation error
      }

      if (!location) {
        return {
          ok: false,
          status: 400,
          message: 'Google Sheet Redirect មិនមាន Location ត្រឹមត្រូវទេ។',
        };
      }

      let resolvedNextUrl: string;
      try {
        resolvedNextUrl = new URL(location, currentUrl).toString();
      } catch {
        return {
          ok: false,
          status: 400,
          message: 'Google Sheet Redirect URL មិនត្រឹមត្រូវទេ។',
        };
      }

      if (!isAllowedGoogleSheetsCsvUrl(resolvedNextUrl)) {
        return {
          ok: false,
          status: 400,
          message:
            'Google Sheet Redirect ទៅកាន់ URL ក្រៅពី Google Sheets Allowlist ត្រូវបានបដិសេធ។',
        };
      }

      if (hop >= maxRedirects) {
        return {
          ok: false,
          status: 400,
          message: 'Google Sheet Redirect ច្រើនដងពេក (លើសពី ៣ ដង)។',
        };
      }

      currentUrl = resolvedNextUrl;
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        message: `មិនអាចទាញទិន្នន័យពី Google Sheet បានទេ (HTTP ${response.status})។ សូមពិនិត្យសិទ្ធិ "Anyone with the link can view" ឬ Publish to web។`,
      };
    }

    const bodyResult = await readResponseTextWithLimit(response, maxBytes);
    if (bodyResult.ok === false) {
      return bodyResult;
    }

    return {
      ok: true,
      text: bodyResult.text,
      finalUrl: currentUrl,
      redirectsFollowed: hop,
    };
  }

  return {
    ok: false,
    status: 400,
    message: 'Google Sheet Redirect ច្រើនដងពេក (លើសពី ៣ ដង)។',
  };
}
