import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkTelegramRateLimitPersistent,
  getTelegramRateLimitMax,
  InMemoryTelegramRateLimiter,
  type RateLimitSupabaseClientLike,
} from '../src/utils/telegramRateLimit.ts';

test('getTelegramRateLimitMax preserves original per-role limits (8 / 20 / 40)', () => {
  assert.equal(getTelegramRateLimitMax('Staff', false), 8);
  assert.equal(getTelegramRateLimitMax('Finance', false), 8);
  assert.equal(getTelegramRateLimitMax('Manager', false), 20);
  assert.equal(getTelegramRateLimitMax('Admin', true), 40);
  assert.equal(getTelegramRateLimitMax('Staff', true), 40);
});

test('checkTelegramRateLimitPersistent uses Supabase RPC when available', async () => {
  let calls = 0;
  const mockSupabase: RateLimitSupabaseClientLike = {
    rpc: async (fn, args) => {
      assert.equal(fn, 'check_and_increment_api_rate_limit');
      assert.equal(args?.p_key, 'telegram:EMP-1001');
      assert.equal(args?.p_window_seconds, 60);
      assert.equal(args?.p_max_count, 8);
      calls += 1;
      return { data: { allowed: calls <= 8, count: calls }, error: null };
    },
    from: () => {
      throw new Error('Table fallback should not be called when RPC succeeds');
    },
  };

  for (let i = 1; i <= 8; i += 1) {
    const res = await checkTelegramRateLimitPersistent({
      supabase: mockSupabase,
      hasServiceRole: true,
      empId: 'EMP-1001',
      role: 'Staff',
      isAdmin: false,
    });
    assert.equal(res.allowed, true);
    assert.equal(res.source, 'supabase-rpc');
  }

  const blocked = await checkTelegramRateLimitPersistent({
    supabase: mockSupabase,
    hasServiceRole: true,
    empId: 'EMP-1001',
    role: 'Staff',
    isAdmin: false,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.source, 'supabase-rpc');
});

test('checkTelegramRateLimitPersistent falls back to api_rate_limits table when RPC is missing', async () => {
  const tableCounts = new Map<string, number>();
  const mockSupabase: RateLimitSupabaseClientLike = {
    rpc: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find function' },
    }),
    from: (table) => {
      assert.equal(table, 'api_rate_limits');
      return {
        select: () => ({
          eq: (_col1, keyVal) => ({
            eq: (_col2, winVal) => ({
              maybeSingle: async () => ({
                data: { count: tableCounts.get(`${keyVal}:${winVal}`) ?? 0 },
                error: null,
              }),
            }),
          }),
        }),
        upsert: async (values) => {
          const mapKey = `${String(values.key)}:${String(values.window_start)}`;
          tableCounts.set(mapKey, Number(values.count));
          return { error: null };
        },
      };
    },
  };

  const fixedNow = Date.UTC(2026, 11, 19, 10, 0, 15);
  for (let i = 1; i <= 20; i += 1) {
    const res = await checkTelegramRateLimitPersistent({
      supabase: mockSupabase,
      hasServiceRole: true,
      empId: 'EMP-MGR',
      role: 'Manager',
      isAdmin: false,
      nowMs: fixedNow,
    });
    assert.equal(res.allowed, true);
    assert.equal(res.source, 'supabase-table');
  }

  const blocked = await checkTelegramRateLimitPersistent({
    supabase: mockSupabase,
    hasServiceRole: true,
    empId: 'EMP-MGR',
    role: 'Manager',
    isAdmin: false,
    nowMs: fixedNow,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.source, 'supabase-table');
});

test('checkTelegramRateLimitPersistent warns and falls back to InMemoryTelegramRateLimiter on Supabase failure', async () => {
  const warnings: string[] = [];
  const memoryLimiter = new InMemoryTelegramRateLimiter();
  const brokenSupabase: RateLimitSupabaseClientLike = {
    rpc: async () => ({
      data: null,
      error: { code: 'XX000', message: 'connection refused' },
    }),
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: null,
              error: { code: '42P01', message: 'relation "api_rate_limits" does not exist' },
            }),
          }),
        }),
      }),
      upsert: async () => ({
        error: { code: '42P01', message: 'relation "api_rate_limits" does not exist' },
      }),
    }),
  };

  const fixedNow = Date.UTC(2026, 11, 19, 10, 5, 0);
  for (let i = 1; i <= 8; i += 1) {
    const res = await checkTelegramRateLimitPersistent({
      supabase: brokenSupabase,
      hasServiceRole: true,
      empId: 'EMP-STAFF',
      role: 'Staff',
      isAdmin: false,
      memoryLimiter,
      nowMs: fixedNow,
      logger: {
        warn: (...args: unknown[]) => {
          warnings.push(args.map(String).join(' '));
        },
      },
    });
    assert.equal(res.allowed, true);
    assert.equal(res.source, 'memory-fallback');
  }

  const blocked = await checkTelegramRateLimitPersistent({
    supabase: brokenSupabase,
    hasServiceRole: true,
    empId: 'EMP-STAFF',
    role: 'Staff',
    isAdmin: false,
    memoryLimiter,
    nowMs: fixedNow,
    logger: {
      warn: (...args: unknown[]) => {
        warnings.push(args.map(String).join(' '));
      },
    },
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.source, 'memory-fallback');
  assert.ok(warnings.length >= 9, 'Expected console.warn on Supabase rate-limit fallback');
  assert.match(warnings[0], /falling back to in-memory limiter/i);
});
