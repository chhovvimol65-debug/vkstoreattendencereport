import type { AuditLogEntry } from '../../../types';
import { generateUid } from '../../../utils/helpers';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getAuditLog(ctx: StoreContext): AuditLogEntry[] {
  return [...ctx.state.auditLog];
}

export function addAudit(
  ctx: StoreContext,
  action: string,
  target: string,
  details?: string,
  result: string = 'OK'
): void {
  const actor = ctx.state.currentUser?.employee?.name || 'ប្រព័ន្ធ (System)';
  const role = ctx.state.currentUser?.employee?.role || 'Admin';
  const entry: AuditLogEntry = {
    id: generateUid('AUD'),
    timestamp: new Date().toISOString(),
    actor_name: actor,
    actor_role: role,
    action,
    target,
    result,
    details,
  };
  ctx.state.auditLog = [entry, ...ctx.state.auditLog].slice(0, 200);
  saveToStorage('audit_log', ctx.state.auditLog);

  const coreAudit = {
    timestamp: entry.timestamp,
    actor_name: entry.actor_name,
    actor_role: entry.actor_role,
    action: entry.action,
    target: entry.target,
    result: entry.result,
  };
  const fullAudit = { ...coreAudit, details: details || null };
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_audit_log', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_payload: fullAudit,
      });
      if (rpcRes.ok || !rpcRes.missingFn) return;
    }
    await ctx.insertRowResilient('audit_log', fullAudit, coreAudit, {
      silentError: true,
    });
  })();
}
