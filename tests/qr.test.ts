import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeDynamicOfficeQrPayload,
  encodeOfficeQrPayload,
  OFFICE_QR_STEP_SECONDS,
  parseOfficeQrPayload,
  verifyOfficeQrScan,
  verifyOfficeQrScanAsync,
} from '../src/utils/qr.ts';

test('encodeDynamicOfficeQrPayload generates verifiable V2 HMAC token within 60s window', async () => {
  const secret = 'OFFQR-TEST-9876';
  const baseMs = 1_760_000_000_000;
  const { payload } = await encodeDynamicOfficeQrPayload(secret, baseMs);

  const parsed = parseOfficeQrPayload(payload);
  assert.equal(parsed.validFormat, true);
  assert.equal(parsed.version, 'V2');
  assert.ok(parsed.signature && parsed.signature.length === 24);

  const immediateCheck = await verifyOfficeQrScanAsync(payload, secret, {
    allowStatic: false,
    nowMs: baseMs + 15_000,
  });
  assert.equal(immediateCheck.matched, true);

  // Tolerance ±1 step (60s) allows smooth scan across boundary
  const nextBucketCheck = await verifyOfficeQrScanAsync(payload, secret, {
    allowStatic: false,
    nowMs: baseMs + OFFICE_QR_STEP_SECONDS * 1000,
  });
  assert.equal(nextBucketCheck.matched, true);
});

test('verifyOfficeQrScanAsync rejects expired V2 token and forged HMAC signature', async () => {
  const secret = 'OFFQR-TEST-9876';
  const baseMs = 1_760_000_000_000;
  const { payload } = await encodeDynamicOfficeQrPayload(secret, baseMs);

  const expiredCheck = await verifyOfficeQrScanAsync(payload, secret, {
    allowStatic: false,
    nowMs: baseMs + OFFICE_QR_STEP_SECONDS * 3 * 1000,
  });
  assert.equal(expiredCheck.matched, false);

  const wrongSecretCheck = await verifyOfficeQrScanAsync(payload, 'OFFQR-WRONG-1111', {
    allowStatic: false,
    nowMs: baseMs,
  });
  assert.equal(wrongSecretCheck.matched, false);
});

test('Static V1 QR is rejected when allowStatic=false and accepted when allowStatic=true', async () => {
  const secret = 'OFFQR-STAT-4321';
  const v1Payload = encodeOfficeQrPayload(secret);

  const blocked = verifyOfficeQrScan(v1Payload, secret, { allowStatic: false });
  assert.equal(blocked.matched, false);

  const allowedSync = verifyOfficeQrScan(v1Payload, secret, { allowStatic: true });
  assert.equal(allowedSync.matched, true);

  const allowedAsync = await verifyOfficeQrScanAsync(v1Payload, secret, { allowStatic: true });
  assert.equal(allowedAsync.matched, true);
});
