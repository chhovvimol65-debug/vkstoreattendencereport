export const DEFAULT_OFFICE_QR_SECRET = '';
export const OFFICE_QR_STEP_SECONDS = 60;
const QR_PREFIX_V1 = 'SMARTATTEND:OFFICE:V1:';
const QR_PREFIX_V2 = 'SMARTATTEND:OFFICE:V2:';

export function getOfficeQrBucket(nowMs = Date.now()): number {
  return Math.floor(nowMs / (OFFICE_QR_STEP_SECONDS * 1000));
}

export function getOfficeQrRemainingSeconds(nowMs = Date.now()): number {
  const elapsedInBucket = Math.floor(nowMs / 1000) % OFFICE_QR_STEP_SECONDS;
  return OFFICE_QR_STEP_SECONDS - elapsedInBucket;
}

async function computeOfficeQrHmacHex(secret: string, bucket: number): Promise<string> {
  const cleanSecret = (secret || '').trim();
  if (!cleanSecret) {
    throw new Error('មិនទាន់បានកំណត់ Office QR Secret ទេ។');
  }
  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(cleanSecret);
  const msgBytes = encoder.encode(`V2:${bucket}`);

  const subtle =
    typeof globalThis !== 'undefined' && globalThis.crypto?.subtle
      ? globalThis.crypto.subtle
      : null;

  if (subtle) {
    const key = await subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await subtle.sign('HMAC', key, msgBytes);
    const hex = Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex.slice(0, 24);
  }

  throw new Error('WebCrypto HMAC-SHA256 មិនត្រូវបានគាំទ្រនៅក្នុងបរិស្ថាននេះទេ។');
}

export function generateOfficeQrSecret(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) => {
    let out = '';
    const bytes = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `OFFQR-${part(4)}-${part(4)}`;
}

export function encodeOfficeQrPayload(secret: string): string {
  const clean = (secret || '').trim();
  if (!clean) {
    throw new Error('មិនទាន់បានកំណត់ Office QR Secret ទេ។');
  }
  return `${QR_PREFIX_V1}${clean}`;
}

export async function encodeDynamicOfficeQrPayload(
  secret: string,
  nowMs = Date.now()
): Promise<{
  payload: string;
  bucket: number;
  expiresInSeconds: number;
}> {
  const bucket = getOfficeQrBucket(nowMs);
  const sig = await computeOfficeQrHmacHex(secret, bucket);
  return {
    payload: `${QR_PREFIX_V2}${bucket}:${sig}`,
    bucket,
    expiresInSeconds: getOfficeQrRemainingSeconds(nowMs),
  };
}

export function parseOfficeQrPayload(rawText: string): {
  validFormat: boolean;
  version: 'V1' | 'V2' | null;
  secret: string | null;
  bucket: number | null;
  signature: string | null;
} {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { validFormat: false, version: null, secret: null, bucket: null, signature: null };
  }

  if (trimmed.startsWith(QR_PREFIX_V2)) {
    const body = trimmed.slice(QR_PREFIX_V2.length).trim();
    const parts = body.split(':');
    if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^[a-f0-9]{16,64}$/i.test(parts[1])) {
      return {
        validFormat: true,
        version: 'V2',
        secret: null,
        bucket: Number.parseInt(parts[0], 10),
        signature: parts[1].toLowerCase(),
      };
    }
    return { validFormat: false, version: null, secret: null, bucket: null, signature: null };
  }

  if (trimmed.startsWith(QR_PREFIX_V1)) {
    const secret = trimmed.slice(QR_PREFIX_V1.length).trim();
    return {
      validFormat: Boolean(secret),
      version: secret ? 'V1' : null,
      secret: secret || null,
      bucket: null,
      signature: null,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as { type?: string; secret?: string };
    if (parsed && parsed.type === 'SMARTATTEND_OFFICE' && typeof parsed.secret === 'string') {
      const secret = parsed.secret.trim();
      return {
        validFormat: Boolean(secret),
        version: secret ? 'V1' : null,
        secret: secret || null,
        bucket: null,
        signature: null,
      };
    }
  } catch {
    // Non-JSON payload
  }

  return { validFormat: false, version: null, secret: null, bucket: null, signature: null };
}

export function verifyOfficeQrScan(
  rawText: string,
  expectedSecret: string,
  options?: { allowStatic?: boolean }
): { matched: boolean; scannedSecret: string | null; reason?: string } {
  const parsed = parseOfficeQrPayload(rawText);
  if (!parsed.validFormat) {
    return {
      matched: false,
      scannedSecret: null,
      reason: 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។',
    };
  }

  const target = (expectedSecret || '').trim();
  if (!target) {
    return {
      matched: false,
      scannedSecret: parsed.secret,
      reason:
        'មិនទាន់បានកំណត់ Office QR Secret នៅក្នុង Settings ទេ។ សូមឱ្យ Admin បង្កើត QR Code ការិយាល័យជាមុនសិន។',
    };
  }

  if (parsed.version === 'V2') {
    return {
      matched: false,
      scannedSecret: null,
      reason: 'Dynamic QR (V2) ត្រូវការការផ្ទៀងផ្ទាត់តាម Server ឬ async WebCrypto។',
    };
  }

  if (options?.allowStatic === false) {
    return {
      matched: false,
      scannedSecret: parsed.secret,
      reason:
        'ប្រព័ន្ធតម្រូវឱ្យស្កេន Dynamic QR (ប្តូររៀងរាល់ ៦០ វិនាទី)។ សូមស្កេន QR លើអេក្រង់នៅការិយាល័យ ឬឱ្យ Admin បើក Static Poster ក្នុង Settings។',
    };
  }

  if (!parsed.secret || parsed.secret !== target) {
    return {
      matched: false,
      scannedSecret: parsed.secret,
      reason: 'QR Code នេះចាស់ ឬត្រូវបានផ្លាស់ប្តូរថ្មីហើយ។ សូមស្កេន QR Code បច្ចុប្បន្ននៅការិយាល័យ។',
    };
  }

  return {
    matched: true,
    scannedSecret: parsed.secret,
  };
}

export async function verifyOfficeQrScanAsync(
  rawText: string,
  expectedSecret: string,
  options?: { allowStatic?: boolean; nowMs?: number }
): Promise<{ matched: boolean; scannedSecret: string | null; reason?: string }> {
  const parsed = parseOfficeQrPayload(rawText);
  if (!parsed.validFormat) {
    return {
      matched: false,
      scannedSecret: null,
      reason: 'QR Code នេះមិនមែនជា QR Code ប្រព័ន្ធវត្តមានការិយាល័យទេ។',
    };
  }

  const target = (expectedSecret || '').trim();
  if (!target) {
    return {
      matched: false,
      scannedSecret: parsed.secret,
      reason:
        'មិនទាន់បានកំណត់ Office QR Secret នៅក្នុង Settings ទេ។ សូមឱ្យ Admin បង្កើត QR Code ការិយាល័យជាមុនសិន។',
    };
  }

  if (parsed.version === 'V2' && parsed.bucket !== null && parsed.signature) {
    const curBucket = getOfficeQrBucket(options?.nowMs ?? Date.now());
    const diff = Math.abs(curBucket - parsed.bucket);
    if (diff > 1) {
      if (diff <= 15) {
        return {
          matched: false,
          scannedSecret: null,
          reason:
            'QR Code នេះផុតកំណត់ហើយ (លើស ៦០ វិនាទី)។ សូមស្កេន QR Code ថ្មីលើអេក្រង់នៅការិយាល័យ។',
        };
      }
      return {
        matched: false,
        scannedSecret: null,
        reason: 'Dynamic QR Code មិនត្រឹមត្រូវ ឬផុតកំណត់យូរហើយ។',
      };
    }

    const expectedSig = await computeOfficeQrHmacHex(target, parsed.bucket);
    if (parsed.signature !== expectedSig) {
      return {
        matched: false,
        scannedSecret: null,
        reason: 'QR Code នេះមិនត្រូវនឹង Office QR Secret បច្ចុប្បន្នទេ។',
      };
    }

    return {
      matched: true,
      scannedSecret: null,
    };
  }

  return verifyOfficeQrScan(rawText, target, options);
}

export async function generateQrDataUrl(payload: string): Promise<string> {
  const qrModule = await import('qrcode');
  const QRCode = qrModule.default ?? (qrModule as unknown as typeof import('qrcode'));
  return QRCode.toDataURL(payload, {
    width: 360,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function downloadOfficeQrPosterPng(params: {
  storeName: string;
  storeAddress?: string;
  secret: string;
  qrDataUrl: string;
}): Promise<void> {
  const width = 900;
  const height = 1160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clean poster background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle top accent band
  ctx.fillStyle = '#4f46e5';
  ctx.fillRect(0, 0, width, 24);

  // Outer border
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 48, width - 72, height - 84);

  // Title & Store Name
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4f46e5';
  ctx.font = 'bold 26px "Siemreap", "Kantumruy Pro", sans-serif';
  ctx.fillText('SMART ATTEND · OFFICE CHECK-IN / CHECK-OUT', width / 2, 122);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px "Moul", "Siemreap", sans-serif';
  ctx.fillText(params.storeName || 'VK Store Phnom Penh', width / 2, 195);

  if (params.storeAddress) {
    ctx.fillStyle = '#475569';
    ctx.font = '24px "Siemreap", "Kantumruy Pro", sans-serif';
    ctx.fillText(params.storeAddress.slice(0, 56), width / 2, 245);
  }

  // Draw QR Image
  const img = new Image();
  img.src = params.qrDataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
  });

  const qrSize = 540;
  const qrX = (width - qrSize) / 2;
  const qrY = 290;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(qrX - 28, qrY - 28, qrSize + 56, qrSize + 56);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 28, qrY - 28, qrSize + 56, qrSize + 56);
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  // Secret & Instructions
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.fillText(`CODE: ${params.secret}`, width / 2, 918);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px "Siemreap", "Kantumruy Pro", sans-serif';
  ctx.fillText('សូមស្កេន QR Code នេះដើម្បី Check-In និង Check-Out', width / 2, 990);

  ctx.fillStyle = '#64748b';
  ctx.font = '23px "Siemreap", "Kantumruy Pro", sans-serif';
  ctx.fillText('តម្រូវឱ្យបើក GPS ក្នុងបរិវេណការិយាល័យ និងប្រើឧបករណ៍ផ្ទាល់ខ្លួន', width / 2, 1042);

  const link = document.createElement('a');
  link.download = `office-qr-${params.secret}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
