import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { getSafeSupabaseClientArgs } from '../../src/config/supabaseEnv.ts';
import { validateTelegramNotifyPolicy } from '../../src/utils/telegramPolicy.ts';
import {
  checkTelegramRateLimitPersistent,
  type RateLimitSupabaseClientLike,
} from '../../src/utils/telegramRateLimit.ts';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => void;
}

interface NotifyRequestBody {
  botType?: 'attendance' | 'accounting';
  purpose?: string;
  message?: string;
  chatId?: string;
  token?: string;
  actorEmpId?: string;
  actorDeviceId?: string;
}

const MISSING_SERVICE_ROLE_MSG =
  'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅក្នុង Vercel Environment Variables ទេ — សូមចូលទៅ Vercel → Project Settings → Environment Variables បន្ថែម SUPABASE_SERVICE_ROLE_KEY (យកពី Supabase → Project Settings → API → service_role) រួចចុច Redeploy។';

function sendJson(res: VercelResponse, statusCode: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function parseJsonBody(req: VercelRequest): Promise<NotifyRequestBody> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        const parsed = JSON.parse(req.body);
        return parsed && typeof parsed === 'object' ? (parsed as NotifyRequestBody) : {};
      } catch {
        return {};
      }
    }
    if (typeof req.body === 'object') {
      return req.body as NotifyRequestBody;
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BYTES = 128 * 1024;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes <= MAX_BYTES) {
        chunks.push(buf);
      }
    });
    req.on('end', () => {
      if (chunks.length === 0 || totalBytes > MAX_BYTES) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as NotifyRequestBody) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    const isProduction = process.env.NODE_ENV === 'production';
    const { url: supabaseUrl, anonKey: supabaseAnonKey, env: supabaseEnv } =
      getSafeSupabaseClientArgs();

    if (!supabaseEnv.isConfigured) {
      console.error(`[api/telegram/notify][CONFIG] ${supabaseEnv.errorMessage}`);
      sendJson(res, 503, {
        success: false,
        code: 'MISSING_SUPABASE_ENV',
        message: supabaseEnv.errorMessage,
      });
      return;
    }

    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const hasServiceRole = Boolean(serviceRoleKey);

    if (!hasServiceRole) {
      if (isProduction) {
        console.error(
          '[api/telegram/notify][CRITICAL] SUPABASE_SERVICE_ROLE_KEY is missing in production. Returning HTTP 503 without falling back to anon key.'
        );
        sendJson(res, 503, {
          success: false,
          code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
          message: MISSING_SERVICE_ROLE_MSG,
        });
        return;
      }
      console.warn(
        '[api/telegram/notify] SUPABASE_SERVICE_ROLE_KEY is not set — falling back to anon key in development.'
      );
    }

    const supabase = createClient(
      supabaseUrl,
      isProduction ? serviceRoleKey : serviceRoleKey || supabaseAnonKey
    );

    const body = await parseJsonBody(req);
    const headerEmp = req.headers['x-actor-emp-id'];
    const headerDev = req.headers['x-actor-device-id'];
    const authHeaderRaw = req.headers['authorization'];
    const authHeader = String(
      (Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw) ?? ''
    ).trim();
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch ? bearerMatch[1].trim() : '';

    const actorEmpId = String(
      body.actorEmpId ?? (Array.isArray(headerEmp) ? headerEmp[0] : headerEmp) ?? ''
    ).trim();
    const actorDeviceId = String(
      body.actorDeviceId ?? (Array.isArray(headerDev) ? headerDev[0] : headerDev) ?? ''
    ).trim();
    const actorToken = bearerToken || actorDeviceId;

    if (!actorEmpId || !actorToken) {
      sendJson(res, 401, {
        success: false,
        message: 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងសម័យប្រើប្រាស់ (Unauthorized)។',
      });
      return;
    }

    let isAdmin = false;
    let actorRole = 'Staff';
    let verifiedViaSessionRpc = false;

    const { data: sessionRpcData, error: sessionRpcErr } = await supabase.rpc(
      'verify_actor_session',
      {
        p_actor_emp_id: actorEmpId,
        p_actor_token: actorToken,
        p_allowed_roles: null,
        p_action_key: null,
        p_view_key: null,
      }
    );

    if (!sessionRpcErr && sessionRpcData && typeof sessionRpcData === 'object') {
      const rpcRes = sessionRpcData as {
        ok?: boolean;
        status?: number;
        role?: string;
        is_admin?: boolean;
        message?: string;
      };
      if (!rpcRes.ok) {
        sendJson(res, rpcRes.status === 403 ? 403 : 401, {
          success: false,
          message: rpcRes.message || 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។',
        });
        return;
      }
      actorRole = String(rpcRes.role || 'Staff');
      isAdmin = Boolean(rpcRes.is_admin ?? actorRole.toLowerCase() === 'admin');
      verifiedViaSessionRpc = true;
    } else if (sessionRpcErr) {
      const errMsg = sessionRpcErr.message || '';
      const isMissingFn =
        sessionRpcErr.code === 'PGRST202' ||
        (sessionRpcErr.code === '42883' && /function .* does not exist/i.test(errMsg)) ||
        /could not find the function|function .* does not exist/i.test(errMsg);
      if (!isMissingFn) {
        sendJson(res, 401, {
          success: false,
          message: 'មិនអាចផ្ទៀងផ្ទាត់សម័យប្រើប្រាស់បានទេ។',
        });
        return;
      }
    }

    if (!verifiedViaSessionRpc) {
      if (!actorDeviceId) {
        sendJson(res, 401, {
          success: false,
          message: 'ត្រូវការការផ្ទៀងផ្ទាត់គណនី និងឧបករណ៍ (Unauthorized)។',
        });
        return;
      }

      let actorRow:
        | { emp_id?: string; role?: string; status?: string; bound_device_id?: string | null }
        | undefined;

      if (hasServiceRole) {
        const { data: empRows, error: empErr } = await supabase
          .from('employees')
          .select('emp_id, role, status, bound_device_id')
          .eq('emp_id', actorEmpId)
          .limit(1);
        if (!empErr && Array.isArray(empRows) && empRows.length > 0) {
          actorRow = empRows[0];
        }
      }

      if (!actorRow) {
        const { data: pubRows, error: pubErr } = await supabase
          .from('employees_public')
          .select('emp_id, role, status, bound_device_id')
          .eq('emp_id', actorEmpId)
          .limit(1);
        if (!pubErr && Array.isArray(pubRows) && pubRows.length > 0) {
          actorRow = pubRows[0];
        } else {
          const { data: rpcRows } = await supabase.rpc('get_employees_public');
          if (Array.isArray(rpcRows)) {
            actorRow = (rpcRows as Array<Record<string, unknown>>).find(
              (r) => String(r.emp_id || '') === actorEmpId
            ) as typeof actorRow;
          }
        }
      }

      if (
        !actorRow ||
        String(actorRow.status || '').toLowerCase() !== 'active' ||
        actorRow.bound_device_id !== actorDeviceId
      ) {
        sendJson(res, 401, {
          success: false,
          message: 'សម័យប្រើប្រាស់មិនត្រឹមត្រូវ ឬឧបករណ៍មិនត្រូវគ្នា។',
        });
        return;
      }

      actorRole = String(actorRow.role || 'Staff');
      isAdmin = actorRole.toLowerCase() === 'admin';
    }

    const rateResult = await checkTelegramRateLimitPersistent({
      supabase: supabase as unknown as RateLimitSupabaseClientLike,
      hasServiceRole,
      empId: actorEmpId,
      role: actorRole,
      isAdmin,
    });
    if (!rateResult.allowed) {
      sendJson(res, 429, {
        success: false,
        message: 'អ្នកបានផ្ញើសារជូនដំណឹងញឹកញាប់ពេក។ សូមរង់ចាំ ១ នាទីសិន។',
      });
      return;
    }

    const message = String(body.message || '').trim();
    if (!message) {
      sendJson(res, 400, { success: false, message: 'Message body is required.' });
      return;
    }
    if (message.length > 4096) {
      sendJson(res, 400, {
        success: false,
        message: 'សារជូនដំណឹងវែងពេក (អតិបរមា ៤០៩៦ តួអក្សរ)។',
      });
      return;
    }

    const policyCheck = validateTelegramNotifyPolicy({
      actorEmpId,
      actorRole,
      isAdmin,
      botType: body.botType,
      purpose: body.purpose,
      message,
    });
    if (!policyCheck.ok) {
      sendJson(res, policyCheck.status, { success: false, message: policyCheck.message });
      return;
    }

    const isAccounting = body.botType === 'accounting';
    const settingsMap: Record<string, string> = {};
    const { data: setRows } = await supabase
      .from('settings')
      .select('config_name, config_value')
      .in('config_name', [
        'Telegram_Bot_Token',
        'Telegram_Chat_ID',
        'Accounting_Telegram_Bot_Token',
        'Accounting_Telegram_Chat_ID',
      ]);

    if (Array.isArray(setRows)) {
      for (const row of setRows as Array<{ config_name?: string; config_value?: string }>) {
        if (row.config_name) {
          settingsMap[row.config_name] = row.config_value ?? '';
        }
      }
    }

    const savedToken =
      (isAccounting
        ? settingsMap.Accounting_Telegram_Bot_Token
        : settingsMap.Telegram_Bot_Token) || '';
    const savedChatId =
      (isAccounting ? settingsMap.Accounting_Telegram_Chat_ID : settingsMap.Telegram_Chat_ID) ||
      '';

    const resolvedToken = (
      isAdmin && body.token?.trim() ? body.token.trim() : savedToken
    ).trim();
    const resolvedChatId = (
      isAdmin && body.chatId?.trim() ? body.chatId.trim() : savedChatId
    ).trim();

    if (!resolvedToken && !hasServiceRole) {
      sendJson(res, 503, {
        success: false,
        code: 'MISSING_SUPABASE_SERVICE_ROLE_KEY',
        message: MISSING_SERVICE_ROLE_MSG,
      });
      return;
    }

    if (!resolvedToken || !resolvedChatId) {
      sendJson(res, 400, {
        success: false,
        message: isAccounting
          ? 'សូមបញ្ចូល Bot Token និង Chat ID របស់ Bot គណនេយ្យជាមុនសិន។'
          : 'សូមបញ្ចូល Telegram Bot Token និង Chat ID ជាមុនសិន។',
      });
      return;
    }

    const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(resolvedToken)}/sendMessage`;
    const tgResponse = await fetch(tgUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: resolvedChatId,
        text: message,
        parse_mode: 'HTML',
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const tgData = (await tgResponse.json()) as { ok?: boolean; description?: string };
    if (tgData.ok) {
      sendJson(res, 200, {
        success: true,
        message: 'បានផ្ញើសារជូនដំណឹងតាម Telegram ដោយជោគជ័យ!',
      });
      return;
    }

    sendJson(res, 502, {
      success: false,
      message: `Telegram Error: ${tgData.description || 'បរាជ័យក្នុងការផ្ញើសារ'}`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Server error';
    sendJson(res, 500, {
      success: false,
      message: `Telegram Proxy Server Error: ${msg}`,
    });
  }
}
