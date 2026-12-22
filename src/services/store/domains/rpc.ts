import { getOrCreateDeviceId } from '../../../utils/helpers';
import { supabase } from '../client';
import {
  isMissingColumnError,
  isMissingFunctionError,
  isMissingTableError,
  parseRpcActionResponse,
  safeUuid,
} from '../helpers';
import type {
  RpcActionResponse,
  StoreContext,
  SupabaseErrorLike,
  SupabaseRow,
} from '../internalTypes';

export function getActorCredential(ctx: StoreContext): string {
  return ctx.state.sessionToken || getOrCreateDeviceId();
}

export function getAuthHeaders(ctx: StoreContext): Record<string, string> {
  const headers: Record<string, string> = {};
  const empId = ctx.state.currentUser?.employee?.emp_id;
  if (empId) {
    headers['x-actor-emp-id'] = empId;
  }
  headers['x-actor-device-id'] = getOrCreateDeviceId();
  if (ctx.state.sessionToken) {
    headers['Authorization'] = `Bearer ${ctx.state.sessionToken}`;
  }
  return headers;
}

export function getLastLoginPhone(): string {
  try {
    const val = localStorage.getItem('sa_last_login_phone');
    return val ? String(val) : '';
  } catch {
    return '';
  }
}

export function setLastLoginPhone(phone: string): void {
  try {
    if (phone) {
      localStorage.setItem('sa_last_login_phone', phone);
    } else {
      localStorage.removeItem('sa_last_login_phone');
    }
  } catch {
    // Ignore storage write errors
  }
}

export function getSyncStatus(ctx: StoreContext): { isSyncing: boolean; syncError: string | null } {
  return {
    isSyncing: ctx.state.isSyncing,
    syncError: ctx.state.syncError,
  };
}

export function reportSupabaseWriteError(
  ctx: StoreContext,
  context: string,
  detail?: string
): void {
  const cleanDetail = detail ? ` (${detail})` : '';
  ctx.state.syncError = `បរាជ័យក្នុងការរក្សាទុកទិន្នន័យ [${context}] ទៅ Supabase${cleanDetail}។ សូមពិនិត្យអ៊ីនធឺណិត ហើយចុច "ព្យាយាមម្តងទៀត"។`;
  ctx.notify();
}

export async function callPhase3Rpc(
  fnName: string,
  params: Record<string, unknown>
): Promise<{
  ok: boolean;
  code?: string;
  missingFn?: boolean;
  missingTable?: boolean;
  data?: RpcActionResponse;
  message?: string;
}> {
  try {
    const { data, error } = await supabase.rpc(fnName, params);
    if (error) {
      if (isMissingFunctionError(error)) {
        return { ok: false, missingFn: true };
      }
      return { ok: false, message: error.message };
    }
    if (data && typeof data === 'object') {
      const res = data as { ok?: boolean; code?: string; message?: string };
      if (res.code === 'MISSING_TABLE') {
        return { ok: false, code: res.code, missingTable: true, message: res.message };
      }
      if (res.ok === false) {
        return {
          ok: false,
          code: res.code,
          message: res.message || 'Operation rejected by server.',
        };
      }
      return { ok: true, data: res as RpcActionResponse };
    }
    return { ok: true, data: parseRpcActionResponse(data) ?? undefined };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function fetchScopedTableViaRpc(
  ctx: StoreContext,
  params: {
    table: string;
    limit?: number;
    fromDate?: string;
    toDate?: string;
    filterId?: string;
  }
): Promise<{
  usedRpc: boolean;
  rows: SupabaseRow[] | null;
  error: SupabaseErrorLike;
  missingTable?: boolean;
}> {
  const actorEmp = ctx.state.currentUser?.employee;
  if (!actorEmp) {
    return { usedRpc: false, rows: null, error: null };
  }
  const res = await callPhase3Rpc('app_fetch_scoped_table', {
    p_actor_emp_id: actorEmp.emp_id,
    p_actor_device_id: getActorCredential(ctx),
    p_table: params.table,
    p_limit: params.limit ?? 500,
    p_from_date: params.fromDate ?? null,
    p_to_date: params.toDate ?? null,
    p_filter_id: params.filterId ?? null,
  });
  if (res.missingFn) {
    return { usedRpc: false, rows: null, error: null };
  }
  if (res.missingTable) {
    return {
      usedRpc: true,
      rows: null,
      missingTable: true,
      error: { code: 'PGRST205', message: res.message || 'Missing table' },
    };
  }
  if (!res.ok) {
    return {
      usedRpc: true,
      rows: null,
      error: { code: res.code, message: res.message || 'RPC fetch error' },
    };
  }
  const rows = Array.isArray(res.data?.rows) ? res.data.rows : [];
  return { usedRpc: true, rows, error: null };
}

export async function insertRowResilient(
  ctx: StoreContext,
  table: string,
  fullPayload: Record<string, unknown>,
  corePayload?: Record<string, unknown>,
  options?: { ignoreMissingTable?: boolean; silentError?: boolean }
): Promise<{ data: unknown; error: SupabaseErrorLike }> {
  let activePayload = { ...fullPayload };
  let res = await supabase.from(table).insert(activePayload).select('*').maybeSingle();

  if (res.error && corePayload && isMissingColumnError(res.error)) {
    activePayload = { ...corePayload };
    res = await supabase.from(table).insert(activePayload).select('*').maybeSingle();
  }

  if (res.error && /null value in column "id"/i.test(res.error.message || '')) {
    res = await supabase
      .from(table)
      .insert({ ...activePayload, id: safeUuid() })
      .select('*')
      .maybeSingle();
  }

  if (res.error && !(options?.ignoreMissingTable && isMissingTableError(res.error))) {
    console.warn(`Supabase insert [${table}] error:`, res.error.message);
    if (!options?.silentError) {
      reportSupabaseWriteError(ctx, table, res.error.message);
    }
  }

  return res;
}

export async function updateRowResilient(
  ctx: StoreContext,
  table: string,
  match: Record<string, string>,
  fullPayload: Record<string, unknown>,
  corePayload?: Record<string, unknown>,
  options?: { ignoreMissingTable?: boolean; silentError?: boolean }
): Promise<{ data: unknown; error: SupabaseErrorLike }> {
  const buildQuery = (payload: Record<string, unknown>) => {
    let q = supabase.from(table).update(payload);
    for (const [k, v] of Object.entries(match)) {
      q = q.eq(k, v);
    }
    return q.select('*');
  };

  let res = await buildQuery(fullPayload);
  if (res.error && corePayload && isMissingColumnError(res.error)) {
    res = await buildQuery(corePayload);
  }

  if (res.error && !(options?.ignoreMissingTable && isMissingTableError(res.error))) {
    console.warn(`Supabase update [${table}] error:`, res.error.message);
    if (!options?.silentError) {
      reportSupabaseWriteError(ctx, table, res.error.message);
    }
  }

  return res;
}
