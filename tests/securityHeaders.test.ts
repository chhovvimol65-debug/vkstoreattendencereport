import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCspPolicy,
  buildSecurityHeaders,
  extractSupabaseOrigins,
  parseCspMode,
} from '../src/utils/securityHeaders.ts';

test('buildSecurityHeaders returns required baseline headers and self camera/geolocation permissions', () => {
  const headers = buildSecurityHeaders(
    { CSP_MODE: undefined },
    'https://abcxyz.supabase.co',
    false
  );

  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(
    headers['Permissions-Policy'],
    'camera=(self), geolocation=(self), microphone=(), payment=()'
  );
  assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(headers['Strict-Transport-Security'], undefined);
});

test('buildSecurityHeaders sets Strict-Transport-Security only when isHttps is true', () => {
  const httpHeaders = buildSecurityHeaders({}, 'https://abcxyz.supabase.co', false);
  const httpsHeaders = buildSecurityHeaders({}, 'https://abcxyz.supabase.co', true);

  assert.equal(httpHeaders['Strict-Transport-Security'], undefined);
  assert.equal(httpsHeaders['Strict-Transport-Security'], 'max-age=31536000');
});

test('buildCspPolicy includes Supabase https/wss origins and required directives without placeholder domain', () => {
  const policy = buildCspPolicy('https://myproject123.supabase.co/rest/v1');

  assert.ok(policy.includes("default-src 'self'"));
  assert.ok(policy.includes("object-src 'none'"));
  assert.ok(policy.includes("base-uri 'self'"));
  assert.ok(policy.includes("frame-ancestors 'none'"));
  assert.ok(policy.includes("worker-src 'self' blob:"));
  assert.ok(policy.includes('https://*.tile.openstreetmap.org'));
  assert.ok(policy.includes('https://fonts.googleapis.com'));
  assert.ok(policy.includes('https://fonts.gstatic.com'));
  assert.ok(
    policy.includes("connect-src 'self' https://myproject123.supabase.co wss://myproject123.supabase.co")
  );

  assert.deepEqual(extractSupabaseOrigins('https://unconfigured.invalid'), {
    httpOrigin: null,
    wsOrigin: null,
  });
});

test('buildSecurityHeaders respects all CSP_MODE values (report-only, enforce, off)', () => {
  assert.equal(parseCspMode(undefined), 'report-only');
  assert.equal(parseCspMode('REPORT-ONLY'), 'report-only');
  assert.equal(parseCspMode('enforce'), 'enforce');
  assert.equal(parseCspMode('off'), 'off');

  const reportOnly = buildSecurityHeaders(
    { CSP_MODE: 'report-only' },
    'https://abc.supabase.co',
    false
  );
  assert.ok(typeof reportOnly['Content-Security-Policy-Report-Only'] === 'string');
  assert.equal(reportOnly['Content-Security-Policy'], undefined);

  const enforce = buildSecurityHeaders(
    { CSP_MODE: 'enforce' },
    'https://abc.supabase.co',
    true
  );
  assert.ok(typeof enforce['Content-Security-Policy'] === 'string');
  assert.equal(enforce['Content-Security-Policy-Report-Only'], undefined);
  assert.ok(enforce['Content-Security-Policy'].includes('https://abc.supabase.co'));

  const off = buildSecurityHeaders(
    { CSP_MODE: 'off' },
    'https://abc.supabase.co',
    true
  );
  assert.equal(off['Content-Security-Policy'], undefined);
  assert.equal(off['Content-Security-Policy-Report-Only'], undefined);
  assert.equal(off['X-Frame-Options'], 'DENY');
});
