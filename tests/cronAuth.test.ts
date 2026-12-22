import test from 'node:test';
import assert from 'node:assert/strict';
import { extractCronSecretFromHeaders, verifyCronRequest } from '../src/utils/cronAuth.ts';

const VALID_SECRET = 'cron-secret-alpha-bravo-charlie-delta-32chars';

test('verifyCronRequest returns 503 when CRON_SECRET is not configured', () => {
  const missing = verifyCronRequest({ authorization: `Bearer ${VALID_SECRET}` }, '');
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 503);
    assert.equal(missing.code, 'MISSING_CRON_SECRET');
  }

  const whitespace = verifyCronRequest({ 'x-cron-secret': VALID_SECRET }, '   ');
  assert.equal(whitespace.ok, false);
  if (!whitespace.ok) {
    assert.equal(whitespace.status, 503);
  }
});

test('verifyCronRequest accepts valid secret via Authorization Bearer header', () => {
  const res = verifyCronRequest({ authorization: `Bearer ${VALID_SECRET}` }, VALID_SECRET);
  assert.deepEqual(res, { ok: true });

  const caseInsensitive = verifyCronRequest(
    { authorization: `bearer   ${VALID_SECRET}  ` },
    VALID_SECRET
  );
  assert.deepEqual(caseInsensitive, { ok: true });
});

test('verifyCronRequest accepts valid secret via x-cron-secret header', () => {
  const res = verifyCronRequest({ 'x-cron-secret': VALID_SECRET }, VALID_SECRET);
  assert.deepEqual(res, { ok: true });
});

test('verifyCronRequest rejects wrong secret, wrong length, and empty headers with 401', () => {
  // Empty / missing headers
  const emptyHeaders = verifyCronRequest({}, VALID_SECRET);
  assert.equal(emptyHeaders.ok, false);
  if (!emptyHeaders.ok) {
    assert.equal(emptyHeaders.status, 401);
    assert.equal(emptyHeaders.code, 'UNAUTHORIZED_CRON');
  }

  const emptyBearer = verifyCronRequest({ authorization: 'Bearer   ' }, VALID_SECRET);
  assert.equal(emptyBearer.ok, false);
  if (!emptyBearer.ok) {
    assert.equal(emptyBearer.status, 401);
  }

  const emptyHeader = verifyCronRequest({ 'x-cron-secret': '' }, VALID_SECRET);
  assert.equal(emptyHeader.ok, false);
  if (!emptyHeader.ok) {
    assert.equal(emptyHeader.status, 401);
  }

  // Wrong secret with exact same byte length
  const sameLengthWrong = `${VALID_SECRET.slice(0, -1)}X`;
  assert.equal(sameLengthWrong.length, VALID_SECRET.length);
  const wrongSameLen = verifyCronRequest(
    { authorization: `Bearer ${sameLengthWrong}` },
    VALID_SECRET
  );
  assert.equal(wrongSameLen.ok, false);
  if (!wrongSameLen.ok) {
    assert.equal(wrongSameLen.status, 401);
  }

  // Wrong lengths (shorter and longer)
  const shorter = verifyCronRequest({ 'x-cron-secret': 'short' }, VALID_SECRET);
  assert.equal(shorter.ok, false);
  if (!shorter.ok) {
    assert.equal(shorter.status, 401);
  }

  const longer = verifyCronRequest(
    { authorization: `Bearer ${VALID_SECRET}-extra-characters` },
    VALID_SECRET
  );
  assert.equal(longer.ok, false);
  if (!longer.ok) {
    assert.equal(longer.status, 401);
  }
});

test('extractCronSecretFromHeaders ignores non-Bearer auth schemes and does not leak wrong Bearer', () => {
  assert.equal(extractCronSecretFromHeaders({ authorization: 'Basic abc123' }), '');
  assert.equal(
    extractCronSecretFromHeaders({
      authorization: 'Bearer wrong-token',
      'x-cron-secret': VALID_SECRET,
    }),
    'wrong-token'
  );
});
