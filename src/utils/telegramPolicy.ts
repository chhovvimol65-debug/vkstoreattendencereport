export interface TelegramPolicyInput {
  actorEmpId: string;
  actorRole: string;
  isAdmin: boolean;
  botType?: string;
  purpose?: string;
  message: string;
}

export type TelegramPolicyResult =
  | { ok: true }
  | { ok: false; status: number; message: string };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function hasOnlySafeStaffTelegramHtml(message: string): boolean {
  const withoutAllowedTags = message.replace(/<\/?(?:b|i|code)>/gi, '');
  if (/[<>]/.test(withoutAllowedTags)) {
    return false;
  }

  for (const tag of ['b', 'i', 'code'] as const) {
    const openCount = (message.match(new RegExp(`<${tag}>`, 'gi')) || []).length;
    const closeCount = (message.match(new RegExp(`</${tag}>`, 'gi')) || []).length;
    if (openCount !== closeCount) {
      return false;
    }
  }

  return true;
}

export function validateTelegramNotifyPolicy(
  params: TelegramPolicyInput
): TelegramPolicyResult {
  const roleLower = String(params.actorRole || 'staff').toLowerCase();
  const isPrivilegedHr = params.isAdmin || roleLower === 'manager';
  const isFinanceOrHr = isPrivilegedHr || roleLower === 'finance';
  const botType = params.botType === 'accounting' ? 'accounting' : 'attendance';
  const purpose = String(params.purpose || (isPrivilegedHr ? 'admin_alert' : '')).trim();

  if (botType === 'accounting' && !isFinanceOrHr) {
    return {
      ok: false,
      status: 403,
      message: 'មានតែ Admin, Manager ឬ Finance ប៉ុណ្ណោះដែលអាចផ្ញើសារទៅ Bot គណនេយ្យបាន។',
    };
  }

  if (purpose === 'admin_test' && !params.isAdmin) {
    return {
      ok: false,
      status: 403,
      message: 'មានតែ Admin ប៉ុណ្ណោះដែលអាចផ្ញើសារតេស្ត Bot បាន។',
    };
  }

  if (purpose === 'payroll_alert' && !isFinanceOrHr) {
    return {
      ok: false,
      status: 403,
      message: 'គ្មានសិទ្ធិផ្ញើសារជូនដំណឹង Pay Slip រួមទេ។',
    };
  }

  const staffAllowedPurposes = new Set([
    'attendance',
    'payslip_rejected',
    'dayoff_preference',
    'dayoff_swap',
  ]);

  if (!isPrivilegedHr) {
    if (!staffAllowedPurposes.has(purpose)) {
      return {
        ok: false,
        status: 403,
        message:
          'បុគ្គលិកធម្មតាអាចផ្ញើបានតែសារជូនដំណឹងប្រព័ន្ធ (Check-In/Out, Payslip Reject, Day Off) ប៉ុណ្ណោះ។',
      };
    }
    if (botType !== 'attendance') {
      return {
        ok: false,
        status: 403,
        message: 'បុគ្គលិកមិនមានសិទ្ធិផ្ញើសារទៅ Bot គណនេយ្យទេ។',
      };
    }
    if (params.message.length > 1500) {
      return {
        ok: false,
        status: 400,
        message: 'សារជូនដំណឹងវែងពេកសម្រាប់គណនីបុគ្គលិក (អតិបរមា ១៥០០ តួអក្សរ)។',
      };
    }

    const prefixMatches =
      (purpose === 'attendance' &&
        (params.message.startsWith('🟢 <b>កត់ត្រាវត្តមានចូល (CHECK-IN)</b>') ||
          params.message.startsWith('🔴 <b>កត់ត្រាម៉ោងចេញ (CHECK-OUT)</b>'))) ||
      (purpose === 'payslip_rejected' &&
        params.message.startsWith('⚠️ <b>បុគ្គលិកបានបដិសេធ Pay Slip (PAYSLIP REJECTED)</b>')) ||
      (purpose === 'dayoff_preference' &&
        params.message.startsWith('🗓️ <b>សំណើថ្ងៃឈប់ដើមខែ')) ||
      (purpose === 'dayoff_swap' &&
        params.message.startsWith('🔁 <b>សំណើប្តូរថ្ងៃឈប់សម្រាក'));

    if (!prefixMatches) {
      return {
        ok: false,
        status: 403,
        message: 'ទម្រង់សារជូនដំណឹងមិនត្រឹមត្រូវតាមប្រភេទដែលបានអនុញ្ញាតទេ។',
      };
    }

    const empMarkerRegex = new RegExp(
      `\\(ID:\\s*${escapeRegExp(params.actorEmpId)}(?:\\)|\\s*·\\s*)`
    );
    if (!empMarkerRegex.test(params.message)) {
      return {
        ok: false,
        status: 403,
        message: 'សារជូនដំណឹងត្រូវតែផ្គូផ្គងជាមួយលេខកូដបុគ្គលិកផ្ទាល់ខ្លួន។',
      };
    }

    if (!hasOnlySafeStaffTelegramHtml(params.message)) {
      return {
        ok: false,
        status: 403,
        message: 'សារជូនដំណឹងបុគ្គលិកមិនអនុញ្ញាតឱ្យមាន HTML Tag ក្រៅពីប្រព័ន្ធ (ដូចជា <a> ឬ <script>) ទេ។',
      };
    }

    if (/(?:https?:\/\/|tg:\/\/|www\.)/i.test(params.message)) {
      return {
        ok: false,
        status: 403,
        message: 'សារជូនដំណឹងបុគ្គលិកមិនអនុញ្ញាតឱ្យភ្ជាប់តំណភ្ជាប់ (URL/Link) ទេ។',
      };
    }
  }

  return { ok: true };
}
