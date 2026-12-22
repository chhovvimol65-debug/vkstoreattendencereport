import type { LeaveRequest } from '../../../types';
import { canUserDo, generateUid, getTodayDateString } from '../../../utils/helpers';
import { saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getLeaves(ctx: StoreContext): LeaveRequest[] {
  return [...ctx.state.leaves];
}

export function addLeaveRequest(
  ctx: StoreContext,
  leave: Omit<LeaveRequest, 'id' | 'leave_id' | 'request_date' | 'status'>
): LeaveRequest {
  const newLeave: LeaveRequest = {
    ...leave,
    id: generateUid('LR_REC'),
    leave_id: generateUid('LEAVE'),
    request_date: getTodayDateString(),
    status: 'Pending',
  };
  const prevLeaves = [...ctx.state.leaves];
  ctx.state.leaves = [newLeave, ...ctx.state.leaves];
  saveToStorage('leaves', ctx.state.leaves);
  ctx.addAudit('LEAVE_REQUEST', newLeave.leave_id, `ដាក់ពាក្យសុំច្បាប់ ${newLeave.leave_type}`);
  ctx.notify();

  // Matches live `leave_requests` columns: leave_id, emp_id, emp_name, leave_type, start_date, end_date, total_days, reason, status
  const coreLeaveInsert = {
    leave_id: newLeave.leave_id,
    emp_id: newLeave.emp_id,
    emp_name: newLeave.emp_name,
    leave_type: newLeave.leave_type,
    start_date: newLeave.start_date,
    end_date: newLeave.end_date,
    total_days: newLeave.total_days,
    reason: newLeave.reason,
    status: 'Pending',
  };
  const fullLeaveInsert = { ...coreLeaveInsert, department: newLeave.department || null };
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_upsert_leave_request', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'create',
        p_payload: fullLeaveInsert,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.state.leaves = prevLeaves;
        saveToStorage('leaves', prevLeaves);
        ctx.reportSupabaseWriteError('leave_requests', rpcRes.message);
        ctx.notify();
        return;
      }
    }
    const insertRes = await ctx.insertRowResilient(
      'leave_requests',
      fullLeaveInsert,
      coreLeaveInsert
    );
    if (insertRes.error) {
      ctx.state.leaves = prevLeaves;
      saveToStorage('leaves', prevLeaves);
      ctx.notify();
    }
  })();

  return newLeave;
}

export function updateLeaveStatus(
  ctx: StoreContext,
  id: string,
  status: 'Approved' | 'Rejected',
  approverId: string
): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'leave_approve')) {
    throw new Error('អ្នកមិនមានសិទ្ធិអនុម័ត ឬបដិសេធសំណើច្បាប់ទេ។');
  }
  const index = ctx.state.leaves.findIndex((l) => l.id === id);
  if (index === -1) return;
  const prevLeaves = [...ctx.state.leaves];
  const targetLeave = ctx.state.leaves[index];
  ctx.state.leaves[index] = {
    ...targetLeave,
    status,
    approved_by: approverId,
  };
  saveToStorage('leaves', ctx.state.leaves);
  ctx.addAudit(`LEAVE_${status.toUpperCase()}`, targetLeave.leave_id, `ស្ថានភាព: ${status}`);
  ctx.notify();

  void (async () => {
    const payload = { status, approved_by: approverId };
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_upsert_leave_request', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'update_status',
        p_payload: {
          id: targetLeave.id,
          leave_id: targetLeave.leave_id,
          ...payload,
        },
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.state.leaves = prevLeaves;
        saveToStorage('leaves', prevLeaves);
        ctx.reportSupabaseWriteError('leave_requests', rpcRes.message);
        ctx.notify();
        return;
      }
    }

    const byLeaveId = await ctx.updateRowResilient(
      'leave_requests',
      { leave_id: targetLeave.leave_id },
      payload
    );
    if (!byLeaveId.error && Array.isArray(byLeaveId.data) && byLeaveId.data.length === 0) {
      const byId = await ctx.updateRowResilient('leave_requests', { id: targetLeave.id }, payload);
      if (byId.error) {
        ctx.state.leaves = prevLeaves;
        saveToStorage('leaves', prevLeaves);
        ctx.notify();
      }
    } else if (byLeaveId.error) {
      ctx.state.leaves = prevLeaves;
      saveToStorage('leaves', prevLeaves);
      ctx.notify();
    }
  })();
}
