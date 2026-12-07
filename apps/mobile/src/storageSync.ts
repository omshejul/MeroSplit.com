import type { Group } from './types';
import type { Database } from './storageSchema.ts';
import { readExpenseHistory } from './storageBillHistory.ts';
import { readDraft } from './storageDrafts.ts';
import { groupCacheHeads, listGroups, readGroup, saveGroup } from './storageGroups.ts';
import { readLegacyRecovery } from './storageLegacyRecovery.ts';
import { discardCommand, pendingCommands } from './storageOutbox.ts';
import { visibleGroups } from './storageQueries.ts';

// Only call after the index and every listed snapshot were fetched successfully.
// A failed refresh must not interpret a partial result as revoked access.
export type MembershipReceipt = { id: string; version: number; disposition: 'left' | 'hidden' | 'restored' };
export type AcceptedMembership = { commandId: string; receipt: MembershipReceipt };

export async function reconcileGroupCache(db: Database, owner: string, authorized: Group[], acceptedMembership?: AcceptedMembership,
  current: () => boolean = () => true, before?: Awaited<ReturnType<typeof groupCacheHeads>>): Promise<string[]> {
  const visible = new Set(authorized.map(group => group.id)), unavailable: string[] = [];
  if (visible.size !== authorized.length) throw new Error('The group refresh was incomplete. Try again.');
  await db.withExclusiveTransactionAsync(async tx => {
    if (!current()) throw new Error('The signed-in account changed.');
    if (acceptedMembership) {
      const { commandId, receipt } = acceptedMembership;
      const command = (await pendingCommands(tx, owner)).find(row => row.command_id === commandId);
      const action = receipt.disposition === 'restored' ? 'restore' : 'leave';
      const group = authorized.find(row => row.id === receipt.id);
      if (!command || command.state !== 'pending' || command.method !== 'POST' || command.group_id !== receipt.id
        || command.path !== `/groups/${receipt.id}/${action}` || command.body.command_id !== commandId
        || !(Object.keys(command.body).length === 1 || action === 'leave' && Object.keys(command.body).length === 2 && command.body.remove_membership === true)
        || command.body.remove_membership === true && receipt.disposition !== 'left'
        || !Number.isSafeInteger(receipt.version) || receipt.version < 0 || !['left', 'hidden', 'restored'].includes(receipt.disposition)
        || (receipt.disposition === 'left' ? !!group : !group || group.version < receipt.version || !!group.hidden !== (receipt.disposition === 'hidden'))) {
        throw new Error('The membership update could not be confirmed. Try again.');
      }
      await discardCommand(tx, owner, commandId);
    }
    for (const group of authorized) await saveGroup(tx, owner, group, 'shared');
    const queued = await pendingCommands(tx, owner);
    const cached = await tx.getAllAsync<{ id: string; kind: string; snapshot: string }>(visibleGroups, owner, owner);
    for (const row of cached) {
      if (visible.has(row.id)) continue;
      const commands = queued.filter(command => command.group_id === row.id), group = JSON.parse(row.snapshot) as Group;
      // A read started before this accepted change cannot revoke its cache.
      const previous = before?.get(row.id);
      if (before && (!previous || previous.kind !== row.kind || previous.version !== group.version)) continue;
      if (group.version === 0 && commands.some(command => command.method === 'POST' && command.path === '/groups' && command.body.id === row.id)) continue;
      await tx.runAsync('DELETE FROM expense_history WHERE owner=? AND group_id=?', owner, row.id);
      await tx.runAsync('DELETE FROM sync_state WHERE owner=?', owner);
      const keep = commands.length || await readDraft(tx, owner, row.id) != null || await readLegacyRecovery(tx, owner, row.id);
      for (const table of ['groups_cache', 'group_summaries']) {
        if (keep) await tx.runAsync(`UPDATE ${table} SET kind='unavailable' WHERE owner=? AND id=?`, owner, row.id);
        else await tx.runAsync(`DELETE FROM ${table} WHERE owner=? AND id=?`, owner, row.id);
      }
      if (row.kind !== 'unavailable') unavailable.push(row.id);
    }
    if (!current()) throw new Error('The signed-in account changed.');
  });
  return unavailable;
}

export async function confirmedSync(db: Database, owner: string): Promise<string | null> {
  return (await db.getFirstAsync<{ confirmed_at: string }>('SELECT confirmed_at FROM sync_state WHERE owner=?', owner))?.confirmed_at ?? null;
}
export async function confirmSync(db: Database, owner: string, current: () => boolean = () => true): Promise<boolean> {
  let confirmed = false;
  await db.withExclusiveTransactionAsync(async tx => {
    if (!current() || (await pendingCommands(tx, owner)).length) return;
    const waiting = await tx.getFirstAsync<{ n: number }>("SELECT count(*) AS n FROM drafts WHERE owner=? AND group_id LIKE 'media-upload:%' AND body<>?",
      owner, 'null');
    if (waiting?.n) return;
    for (const row of await listGroups(tx, owner)) {
      const full = await tx.getFirstAsync<{ version: number }>(
        "SELECT json_extract(snapshot,'$.version') AS version FROM groups_cache WHERE owner=? AND id=?" +
        " AND kind='shared' AND json_extract(snapshot,'$.read_mode') IS NULL",
        owner, row.group.id,
      );
      if (!full || full.version < row.group.version) return;
      const snapshot = await readGroup(tx, owner, row.group.id);
      for (const expense of snapshot!.group.expenses) {
        const history = await readExpenseHistory(tx, owner, row.group.id, expense.id, row.group.version);
        if (!history || history.next_before !== null) return;
      }
    }
    if (!current()) return;
    await tx.runAsync('INSERT INTO sync_state(owner,confirmed_at) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET confirmed_at=excluded.confirmed_at', owner,
      new Date().toISOString());
    if (!current()) throw new Error('The signed-in account changed.');
    confirmed = true;
  });
  return confirmed;
}
