import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleCronTickRequest,
  handleHealthRequest,
  handleTelegramNotifyRequest,
  parseCategoriesFromGoogleSheetCsvText,
  type ServerRequestLike,
  type ServerResponseLike,
} from '../src/server/backend.ts';

function createMockRes() {
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};
  const res = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
    },
    setHeader(name: string, val: string) {
      headers[name] = val;
    },
    end(raw?: string) {
      if (raw && !body) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }
    },
  } as unknown as ServerResponseLike;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body as Record<string, unknown>,
    getHeaders: () => headers,
  };
}

test('parseCategoriesFromGoogleSheetCsvText extracts typed and untyped categories cleanly', () => {
  const csv = [
    '\uFEFFType,Category',
    'Income,លក់ទំនិញ',
    'ចំណាយ,ថ្លៃភ្លើង',
    '"ចំណូល",សេវាកម្មបន្ថែម',
    'ទូទៅ',
  ].join('\n');

  const parsed = parseCategoriesFromGoogleSheetCsvText(csv);
  assert.deepEqual(parsed.income, ['លក់ទំនិញ', 'សេវាកម្មបន្ថែម', 'ទូទៅ']);
  assert.deepEqual(parsed.expense, ['ថ្លៃភ្លើង', 'ទូទៅ']);
  assert.deepEqual(parsed.all, ['លក់ទំនិញ', 'ថ្លៃភ្លើង', 'សេវាកម្មបន្ថែម', 'ទូទៅ']);
});

test('handleHealthRequest returns 200 JSON with Phnom Penh clock fields', () => {
  const mock = createMockRes();
  const req = { method: 'GET', headers: {} } as unknown as ServerRequestLike;
  handleHealthRequest(req, mock.res);
  assert.equal(mock.getStatus(), 200);
  const body = mock.getBody();
  assert.equal(body.ok, true);
  assert.match(String(body.phnomPenhDate), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(String(body.phnomPenhTime), /^\d{2}:\d{2}$/);
});

test('handleCronTickRequest enforces CRON_SECRET bearer authentication', async () => {
  const prevSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret-123456';
  try {
    const mock = createMockRes();
    const req = {
      method: 'POST',
      headers: { authorization: 'Bearer wrong-secret' },
    } as unknown as ServerRequestLike;
    await handleCronTickRequest(req, mock.res);
    assert.equal(mock.getStatus(), 401);
    assert.equal(mock.getBody().success, false);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test('handleTelegramNotifyRequest rejects non-POST methods with 405', async () => {
  const mock = createMockRes();
  const req = { method: 'GET', headers: {} } as unknown as ServerRequestLike;
  await handleTelegramNotifyRequest(req, mock.res);
  assert.equal(mock.getStatus(), 405);
  assert.equal(mock.getBody().success, false);
});
