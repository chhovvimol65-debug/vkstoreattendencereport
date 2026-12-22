import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchGoogleSheetCsvSafely,
  isAllowedGoogleSheetsCsvUrl,
} from '../src/utils/googleSheetUrl.ts';

test('isAllowedGoogleSheetsCsvUrl allows HTTPS Google Sheets hosts and blocks unsafe URLs', () => {
  assert.equal(
    isAllowedGoogleSheetsCsvUrl(
      'https://docs.google.com/spreadsheets/d/1AbC/export?format=csv&gid=0'
    ),
    true
  );
  assert.equal(
    isAllowedGoogleSheetsCsvUrl('https://sheets.googleapis.com/v4/spreadsheets/1AbC'),
    true
  );
  assert.equal(
    isAllowedGoogleSheetsCsvUrl('https://spreadsheets.google.com/feeds/download/spreadsheets/Export'),
    true
  );

  // Disallowed protocols, hosts, credentials, or spoofed lookalike domains
  assert.equal(
    isAllowedGoogleSheetsCsvUrl('http://docs.google.com/spreadsheets/d/1AbC/export?format=csv'),
    false
  );
  assert.equal(
    isAllowedGoogleSheetsCsvUrl('https://user:pass@docs.google.com/spreadsheets/d/1AbC'),
    false
  );
  assert.equal(
    isAllowedGoogleSheetsCsvUrl('https://docs.google.com.evil.example/export?format=csv'),
    false
  );
  assert.equal(isAllowedGoogleSheetsCsvUrl('https://127.0.0.1/sheet.csv'), false);
  assert.equal(isAllowedGoogleSheetsCsvUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedGoogleSheetsCsvUrl('not-a-url'), false);
});

test('fetchGoogleSheetCsvSafely follows up to 3 allowlisted redirects and validates every hop', async () => {
  const visited: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    visited.push(url);

    if (visited.length === 1) {
      return new Response(null, {
        status: 302,
        headers: {
          location: 'https://spreadsheets.google.com/step-2?gid=0',
        },
      });
    }
    if (visited.length === 2) {
      return new Response(null, {
        status: 307,
        headers: {
          location: 'https://docs.google.com/spreadsheets/d/final/export?format=csv',
        },
      });
    }
    return new Response('type,division,category\nincome,div1,Sales\n', {
      status: 200,
      headers: { 'content-type': 'text/csv; charset=utf-8' },
    });
  };

  const res = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/pub?output=csv',
    mockFetch
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.redirectsFollowed, 2);
    assert.equal(res.finalUrl, 'https://docs.google.com/spreadsheets/d/final/export?format=csv');
    assert.match(res.text, /Sales/);
  }
});

test('fetchGoogleSheetCsvSafely rejects redirects to non-Google hosts (SSRF protection)', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: {
        location: 'https://evil.example/steal-headers',
      },
    });

  const res = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    mockFetch
  );
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 400);
  }

  const accountRedirectFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: {
        location: 'https://accounts.google.com/ServiceLogin',
      },
    });
  const accountRes = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    accountRedirectFetch
  );
  assert.equal(accountRes.ok, false);
  if (!accountRes.ok) {
    assert.equal(accountRes.status, 400);
  }
});

test('fetchGoogleSheetCsvSafely rejects missing Location headers and >3 redirect hops', async () => {
  const missingLocationFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
    });
  const missingRes = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    missingLocationFetch
  );
  assert.equal(missingRes.ok, false);
  if (!missingRes.ok) {
    assert.equal(missingRes.status, 400);
  }

  let count = 0;
  const tooManyRedirectsFetch: typeof fetch = async () => {
    count += 1;
    return new Response(null, {
      status: 302,
      headers: {
        location: `https://docs.google.com/spreadsheets/d/hop-${count}`,
      },
    });
  };
  const loopRes = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    tooManyRedirectsFetch
  );
  assert.equal(loopRes.ok, false);
  if (!loopRes.ok) {
    assert.equal(loopRes.status, 400);
    assert.equal(count, 4); // initial request + 3 allowed hops before rejecting the 4th redirect
  }
});

test('fetchGoogleSheetCsvSafely rejects CSV responses exceeding max size limit with 413', async () => {
  const declaredTooLargeFetch: typeof fetch = async () =>
    new Response('a,b,c', {
      status: 200,
      headers: {
        'content-length': String(6 * 1024 * 1024),
      },
    });
  const declaredRes = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    declaredTooLargeFetch
  );
  assert.equal(declaredRes.ok, false);
  if (!declaredRes.ok) {
    assert.equal(declaredRes.status, 413);
  }

  const chunkedTooLargeFetch: typeof fetch = async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(600));
        controller.enqueue(new Uint8Array(600));
        controller.close();
      },
    });
    return new Response(stream, { status: 200 });
  };
  const streamRes = await fetchGoogleSheetCsvSafely(
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv',
    chunkedTooLargeFetch,
    { maxBytes: 1024 }
  );
  assert.equal(streamRes.ok, false);
  if (!streamRes.ok) {
    assert.equal(streamRes.status, 413);
  }
});
