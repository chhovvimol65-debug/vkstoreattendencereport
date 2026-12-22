export const TELEGRAM_RATE_WINDOW_SECONDS = 60;
export const TELEGRAM_RATE_WINDOW_MS = TELEGRAM_RATE_WINDOW_SECONDS * 1000;

export interface RateLimitSupabaseClientLike {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (col: string, val: string) => {
        eq: (col2: string, val2: string) => {
          maybeSingle: () => PromiseLike<{
            data: { count?: number } | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
      };
    };
    upsert: (
      values: Record<string, unknown>,
      options?: { onConflict?: string }
    ) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
  };
}

export function getTelegramRateLimitMax(role: string, isAdmin: boolean): number {
  if (isAdmin) return 40;
  return String(role || '').toLowerCase() === 'manager' ? 20 : 8;
}

export function getFixedWindowStartIso(nowMs = Date.now(), windowSeconds = TELEGRAM_RATE_WINDOW_SECONDS): string {
  const windowMs = Math.max(1, windowSeconds) * 1000;
  const alignedMs = Math.floor(nowMs / windowMs) * windowMs;
  return new Date(alignedMs).toISOString();
}

export class InMemoryTelegramRateLimiter {
  private readonly rateMap = new Map<string, number[]>();

  public allow(empId: string, role: string, isAdmin: boolean, now = Date.now()): boolean {
    const maxPerWindow = getTelegramRateLimitMax(role, isAdmin);
    const prev = this.rateMap.get(empId) || [];
    const fresh = prev.filter((ts) => now - ts < TELEGRAM_RATE_WINDOW_MS);
    if (fresh.length >= maxPerWindow) {
      this.rateMap.set(empId, fresh);
      return false;
    }
    fresh.push(now);
    this.rateMap.set(empId, fresh);

    if (this.rateMap.size > 500) {
      for (const [key, list] of this.rateMap.entries()) {
        if (list.every((ts) => now - ts >= TELEGRAM_RATE_WINDOW_MS)) {
          this.rateMap.delete(key);
        }
      }
    }
    return true;
  }

  public clear(): void {
    this.rateMap.clear();
  }
}

export const defaultInMemoryTelegramRateLimiter = new InMemoryTelegramRateLimiter();

export async function checkTelegramRateLimitPersistent(params: {
  supabase: RateLimitSupabaseClientLike | null | undefined;
  hasServiceRole: boolean;
  empId: string;
  role: string;
  isAdmin: boolean;
  memoryLimiter?: InMemoryTelegramRateLimiter;
  nowMs?: number;
  logger?: Pick<Console, 'warn'>;
}): Promise<{ allowed: boolean; source: 'supabase-rpc' | 'supabase-table' | 'memory-fallback' }> {
  const memoryLimiter = params.memoryLimiter ?? defaultInMemoryTelegramRateLimiter;
  const logger = params.logger ?? console;
  const maxPerWindow = getTelegramRateLimitMax(params.role, params.isAdmin);
  const rateKey = `telegram:${params.empId}`;

  if (params.hasServiceRole && params.supabase) {
    try {
      const { data, error } = await params.supabase.rpc('check_and_increment_api_rate_limit', {
        p_key: rateKey,
        p_window_seconds: TELEGRAM_RATE_WINDOW_SECONDS,
        p_max_count: maxPerWindow,
      });

      if (!error && data && typeof data === 'object' && 'allowed' in data) {
        return {
          allowed: Boolean((data as { allowed?: boolean }).allowed),
          source: 'supabase-rpc',
        };
      }

      // If RPC is not installed yet, fall back to direct table check+upsert on api_rate_limits via service role
      const windowStartIso = getFixedWindowStartIso(params.nowMs, TELEGRAM_RATE_WINDOW_SECONDS);
      const existingRes = await params.supabase
        .from('api_rate_limits')
        .select('count')
        .eq('key', rateKey)
        .eq('window_start', windowStartIso)
        .maybeSingle();

      if (!existingRes.error) {
        const prevCount = Number(existingRes.data?.count) || 0;
        const nextCount = prevCount + 1;
        const upsertRes = await params.supabase
          .from('api_rate_limits')
          .upsert(
            {
              key: rateKey,
              window_start: windowStartIso,
              count: nextCount,
            },
            { onConflict: 'key,window_start' }
          );
        if (!upsertRes.error) {
          return {
            allowed: nextCount <= maxPerWindow,
            source: 'supabase-table',
          };
        }
        logger.warn(
          '[RateLimit] Supabase api_rate_limits upsert failed, falling back to in-memory limiter:',
          upsertRes.error.message || upsertRes.error.code || 'unknown error'
        );
      } else {
        logger.warn(
          '[RateLimit] Supabase rate-limit query failed, falling back to in-memory limiter:',
          existingRes.error.message || existingRes.error.code || error?.message || 'unknown error'
        );
      }
    } catch (err: unknown) {
      logger.warn(
        '[RateLimit] Supabase rate-limit error, falling back to in-memory limiter:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return {
    allowed: memoryLimiter.allow(params.empId, params.role, params.isAdmin, params.nowMs),
    source: 'memory-fallback',
  };
}
