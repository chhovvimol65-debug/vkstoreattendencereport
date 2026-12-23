import type {
  AccountingDivisionId,
  AccountingEntry,
  AccountingEntryUpdate,
} from '../../../types';
import { canUserDo, generateUid } from '../../../utils/helpers';
import { supabase } from '../client';
import { isMissingColumnError, normalizeDivision } from '../helpers';
import { loadFromStorage, saveToStorage } from '../storage';
import type { StoreContext } from '../internalTypes';

export function getAccounting(ctx: StoreContext): AccountingEntry[] {
  return ctx.state.accounting.map((a) => ({
    ...a,
    division: normalizeDivision(a.division),
    actual_cash_amount:
      a.type === 'income' && a.actual_cash_amount != null
        ? Math.max(0, Number(a.actual_cash_amount) || 0)
        : undefined,
    qr_amount: a.type === 'income' ? Math.max(0, Number(a.qr_amount) || 0) : 0,
  }));
}

export function addAccounting(
  ctx: StoreContext,
  entry: Omit<AccountingEntry, 'id' | 'entry_id' | 'status'>
): AccountingEntry {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'accounting_write')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកត់ត្រាទិន្នន័យគណនេយ្យទេ។');
  }
  const division = normalizeDivision(entry.division);
  const qrAmount = entry.type === 'income' ? Math.max(0, Number(entry.qr_amount) || 0) : 0;
  const actualCashAmount =
    entry.type === 'income' && entry.actual_cash_amount != null
      ? Math.max(0, Number(entry.actual_cash_amount) || 0)
      : undefined;
  const newEntry: AccountingEntry = {
    ...entry,
    division,
    actual_cash_amount: actualCashAmount,
    qr_amount: qrAmount,
    id: generateUid('ACC_REC'),
    entry_id: entry.type === 'income' ? generateUid('INC') : generateUid('EXP'),
    status: 'Active',
  };
  ctx.state.accounting = [newEntry, ...ctx.state.accounting];
  saveToStorage('accounting', ctx.state.accounting);

  const cachedDivs = loadFromStorage<Record<string, AccountingDivisionId>>(
    'accounting_divisions',
    {}
  );
  cachedDivs[newEntry.entry_id] = division;
  cachedDivs[newEntry.id] = division;
  saveToStorage('accounting_divisions', cachedDivs);

  if (entry.type === 'income') {
    if (qrAmount > 0) {
      const cachedQrAmounts = loadFromStorage<Record<string, number>>(
        'accounting_qr_amounts',
        {}
      );
      cachedQrAmounts[newEntry.entry_id] = qrAmount;
      cachedQrAmounts[newEntry.id] = qrAmount;
      saveToStorage('accounting_qr_amounts', cachedQrAmounts);
    }
    if (actualCashAmount != null) {
      const cachedActualCash = loadFromStorage<Record<string, number>>(
        'accounting_actual_cash',
        {}
      );
      cachedActualCash[newEntry.entry_id] = actualCashAmount;
      cachedActualCash[newEntry.id] = actualCashAmount;
      saveToStorage('accounting_actual_cash', cachedActualCash);
    }
  }

  const cashDetail =
    actualCashAmount != null ? ` · ប្រាក់ជាក់ស្តែង: ${actualCashAmount} ${entry.currency}` : '';
  const qrDetail = qrAmount > 0 ? ` · ប្រាក់ត្រូវបាញ់ QR: ${qrAmount} KHR` : '';
  ctx.addAudit(
    `ADD_${entry.type.toUpperCase()}`,
    newEntry.entry_id,
    `ផ្នែក: ${division} · ចំនួន: ${entry.amount} ${entry.currency}${cashDetail}${qrDetail}`
  );
  ctx.notify();

  const table = entry.type === 'income' ? 'income' : 'expense';
  const idCol = entry.type === 'income' ? 'income_id' : 'expense_id';
  const coreRow = {
    [idCol]: newEntry.entry_id,
    date: newEntry.date,
    category: newEntry.category,
    amount: newEntry.amount,
    currency: newEntry.currency,
    description: newEntry.description,
    created_by: newEntry.created_by,
    status: newEntry.status,
  };

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    const divRow = { ...coreRow, division };
    const fullPayload =
      entry.type === 'income'
        ? {
            ...divRow,
            qr_amount: qrAmount,
            ...(actualCashAmount != null ? { actual_cash_amount: actualCashAmount } : {}),
          }
        : divRow;

    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_accounting', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: entry.type === 'income' ? 'insert_income' : 'insert_expense',
        p_payload: fullPayload,
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError(table, rpcRes.message);
        return;
      }
    }

    if (entry.type === 'income') {
      const res = await ctx.insertRowResilient(table, fullPayload, divRow, {
        silentError: true,
      });
      if (res.error && isMissingColumnError(res.error)) {
        await ctx.insertRowResilient(table, coreRow);
      } else if (res.error) {
        ctx.reportSupabaseWriteError(table, res.error.message);
      }
    } else {
      await ctx.insertRowResilient(table, divRow, coreRow);
    }
  })();

  return newEntry;
}

export function updateAccountingDivision(
  ctx: StoreContext,
  id: string,
  division: AccountingDivisionId
): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'accounting_write')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែផ្នែកគណនេយ្យទេ។');
  }
  const targetDiv = normalizeDivision(division);
  const entry = ctx.state.accounting.find((a) => a.id === id);
  if (!entry) return;
  entry.division = targetDiv;
  saveToStorage('accounting', ctx.state.accounting);

  const cachedDivs = loadFromStorage<Record<string, AccountingDivisionId>>(
    'accounting_divisions',
    {}
  );
  cachedDivs[entry.entry_id] = targetDiv;
  cachedDivs[entry.id] = targetDiv;
  saveToStorage('accounting_divisions', cachedDivs);

  ctx.addAudit('UPDATE_ACCOUNTING_DIVISION', entry.entry_id, `ប្តូរទៅផ្នែក: ${targetDiv}`);
  ctx.notify();

  const table = entry.type === 'income' ? 'income' : 'expense';
  const idCol = entry.type === 'income' ? 'income_id' : 'expense_id';
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_accounting', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'update_division',
        p_payload: {
          type: entry.type,
          entry_id: entry.entry_id,
          id: entry.id,
          division: targetDiv,
        },
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError(table, rpcRes.message);
        return;
      }
    }

    const res = await supabase
      .from(table)
      .update({ division: targetDiv })
      .eq(idCol, entry.entry_id)
      .select(idCol);
    if (res.error && !isMissingColumnError(res.error)) {
      ctx.reportSupabaseWriteError(table, res.error.message);
    } else if (!res.error && Array.isArray(res.data) && res.data.length === 0) {
      const byId = await supabase.from(table).update({ division: targetDiv }).eq('id', entry.id);
      if (byId.error && !isMissingColumnError(byId.error)) {
        ctx.reportSupabaseWriteError(table, byId.error.message);
      }
    }
  })();
}

export function updateAccounting(
  ctx: StoreContext,
  id: string,
  updates: AccountingEntryUpdate
): AccountingEntry | undefined {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'accounting_write')) {
    throw new Error('អ្នកមិនមានសិទ្ធិកែប្រែទិន្នន័យគណនេយ្យទេ។');
  }

  const index = ctx.state.accounting.findIndex((a) => a.id === id || a.entry_id === id);
  if (index === -1) return undefined;

  const prev = ctx.state.accounting[index];
  if (prev.status !== 'Active') {
    throw new Error('មិនអាចកែប្រែកំណត់ត្រាដែលបាន Void បានទេ។');
  }

  const division =
    updates.division !== undefined
      ? normalizeDivision(updates.division)
      : normalizeDivision(prev.division);
  const currency: 'KHR' | 'USD' =
    updates.currency !== undefined ? (updates.currency === 'USD' ? 'USD' : 'KHR') : prev.currency;
  const amount =
    updates.amount !== undefined
      ? Math.max(0, Number(updates.amount) || 0)
      : Math.max(0, Number(prev.amount) || 0);
  const date =
    updates.date !== undefined ? (updates.date || prev.date).slice(0, 10) : prev.date;
  const category =
    updates.category !== undefined ? updates.category.trim() || prev.category : prev.category;
  const description =
    updates.description !== undefined ? updates.description.trim() : prev.description;

  const isIncome = prev.type === 'income';
  const qrAmount = isIncome
    ? updates.qr_amount !== undefined
      ? Math.max(0, Math.round(Number(updates.qr_amount) || 0))
      : Math.max(0, Math.round(Number(prev.qr_amount) || 0))
    : 0;
  const actualCashAmount = isIncome
    ? updates.actual_cash_amount === null
      ? undefined
      : updates.actual_cash_amount !== undefined
        ? Math.max(0, Number(updates.actual_cash_amount) || 0)
        : prev.actual_cash_amount != null
          ? Math.max(0, Number(prev.actual_cash_amount) || 0)
          : undefined
    : undefined;

  const updatedEntry: AccountingEntry = {
    ...prev,
    division,
    date,
    category,
    amount,
    currency,
    description,
    actual_cash_amount: actualCashAmount,
    qr_amount: qrAmount,
  };

  const nextAccounting = [...ctx.state.accounting];
  nextAccounting[index] = updatedEntry;
  ctx.state.accounting = nextAccounting;
  saveToStorage('accounting', ctx.state.accounting);

  const cachedDivs = loadFromStorage<Record<string, AccountingDivisionId>>(
    'accounting_divisions',
    {}
  );
  cachedDivs[updatedEntry.entry_id] = division;
  cachedDivs[updatedEntry.id] = division;
  saveToStorage('accounting_divisions', cachedDivs);

  if (isIncome) {
    const cachedQrAmounts = loadFromStorage<Record<string, number>>(
      'accounting_qr_amounts',
      {}
    );
    if (qrAmount > 0) {
      cachedQrAmounts[updatedEntry.entry_id] = qrAmount;
      cachedQrAmounts[updatedEntry.id] = qrAmount;
    } else {
      delete cachedQrAmounts[updatedEntry.entry_id];
      delete cachedQrAmounts[updatedEntry.id];
    }
    saveToStorage('accounting_qr_amounts', cachedQrAmounts);

    const cachedActualCash = loadFromStorage<Record<string, number>>(
      'accounting_actual_cash',
      {}
    );
    if (actualCashAmount != null) {
      cachedActualCash[updatedEntry.entry_id] = actualCashAmount;
      cachedActualCash[updatedEntry.id] = actualCashAmount;
    } else {
      delete cachedActualCash[updatedEntry.entry_id];
      delete cachedActualCash[updatedEntry.id];
    }
    saveToStorage('accounting_actual_cash', cachedActualCash);
  }

  const cashDetail =
    actualCashAmount != null ? ` · ប្រាក់ជាក់ស្តែង: ${actualCashAmount} ${currency}` : '';
  const qrDetail = isIncome && qrAmount > 0 ? ` · QR: ${qrAmount} KHR` : '';
  ctx.addAudit(
    `UPDATE_${prev.type.toUpperCase()}`,
    updatedEntry.entry_id,
    `ផ្នែក: ${division} · ថ្ងៃ: ${date} · ប្រភេទ: ${category} · ចំនួន: ${prev.amount} ${prev.currency} → ${amount} ${currency}${cashDetail}${qrDetail}`
  );
  ctx.notify();

  const table = isIncome ? 'income' : 'expense';
  const idCol = isIncome ? 'income_id' : 'expense_id';
  const corePayload = {
    date,
    category,
    amount,
    currency,
    description,
  };
  const divPayload = { ...corePayload, division };
  const fullPayload = isIncome
    ? {
        ...divPayload,
        qr_amount: qrAmount,
        actual_cash_amount: actualCashAmount ?? null,
      }
    : divPayload;

  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_accounting', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: isIncome ? 'update_income' : 'update_expense',
        p_payload: {
          ...fullPayload,
          type: prev.type,
          entry_id: updatedEntry.entry_id,
          id: updatedEntry.id,
        },
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError(table, rpcRes.message);
        return;
      }
    }

    const byCode = await ctx.updateRowResilient(
      table,
      { [idCol]: updatedEntry.entry_id },
      fullPayload,
      divPayload,
      { silentError: true }
    );
    if (byCode.error && isMissingColumnError(byCode.error)) {
      const coreByCode = await ctx.updateRowResilient(
        table,
        { [idCol]: updatedEntry.entry_id },
        corePayload
      );
      if (!coreByCode.error && Array.isArray(coreByCode.data) && coreByCode.data.length === 0) {
        await ctx.updateRowResilient(table, { id: updatedEntry.id }, corePayload);
      }
    } else if (byCode.error) {
      ctx.reportSupabaseWriteError(table, byCode.error.message);
    } else if (Array.isArray(byCode.data) && byCode.data.length === 0) {
      await ctx.updateRowResilient(
        table,
        { id: updatedEntry.id },
        fullPayload,
        divPayload
      );
    }
  })();

  return updatedEntry;
}

export function voidAccounting(ctx: StoreContext, id: string): void {
  const actor = ctx.state.currentUser?.employee || 'Staff';
  if (!canUserDo(actor, 'accounting_write')) {
    throw new Error('អ្នកមិនមានសិទ្ធិបោះបង់ប្រតិបត្តិការគណនេយ្យទេ។');
  }
  const entry = ctx.state.accounting.find((a) => a.id === id);
  if (!entry) return;
  entry.status = 'Void';
  saveToStorage('accounting', ctx.state.accounting);
  ctx.addAudit('VOID_ACCOUNTING', entry.entry_id, 'កែប្រែស្ថានភាពទៅ Void');
  ctx.notify();

  const table = entry.type === 'income' ? 'income' : 'expense';
  const idCol = entry.type === 'income' ? 'income_id' : 'expense_id';
  void (async () => {
    const actorEmp = ctx.state.currentUser?.employee;
    if (actorEmp) {
      const rpcRes = await ctx.callPhase3Rpc('app_write_accounting', {
        p_actor_emp_id: actorEmp.emp_id,
        p_actor_device_id: ctx.getActorCredential(),
        p_action: 'void',
        p_payload: {
          type: entry.type,
          entry_id: entry.entry_id,
          id: entry.id,
        },
      });
      if (rpcRes.ok) return;
      if (!rpcRes.missingFn) {
        ctx.reportSupabaseWriteError(table, rpcRes.message);
        return;
      }
    }

    const byCode = await ctx.updateRowResilient(
      table,
      { [idCol]: entry.entry_id },
      { status: 'Void' }
    );
    if (!byCode.error && Array.isArray(byCode.data) && byCode.data.length === 0) {
      await ctx.updateRowResilient(table, { id: entry.id }, { status: 'Void' });
    }
  })();
}
