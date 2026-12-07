import type { Command, Group } from './types';
import type { Database } from './storageSchema.ts';
import { readDraft, saveDraft } from './storageDrafts.ts';
import { readGroup, readVisibleGroup, saveGroup } from './storageGroups.ts';

export async function enqueue(db: Database, owner: string, command: Command): Promise<void> {
  const existing = await db.getFirstAsync<{ body: string; path: string; method: string }>('SELECT body,path,method FROM outbox WHERE owner=? AND command_id=?',
    owner, command.command_id);
  const body = JSON.stringify(command.body);
  if (existing) {
    if (existing.body !== body || existing.path !== command.path || existing.method !== command.method) throw new Error(
      'A command ID cannot be reused for different data.');
    return;
  }
  await db.runAsync('INSERT INTO outbox(owner,command_id,group_id,method,path,body,state,error,base_version) VALUES(?,?,?,?,?,?,?,?,?)', owner,
    command.command_id, command.group_id, command.method, command.path, body, command.state, command.error, command.base_version ?? null);
}

export async function pendingCommands(db: Database, owner: string, limit = -1): Promise<Command[]> {
  const rows = await db.getAllAsync<Omit<Command,
    'body'> & { body: string }>(
    'SELECT command_id,group_id,method,path,body,state,error,base_version,attempted FROM outbox WHERE owner=? ORDER BY ordinal LIMIT ?', owner, limit);
  return rows.map(({ base_version, attempted, ...row }) => ({ ...row, ...(attempted ? { attempted: true } : {}), body: JSON.parse(row.body) as Command['body'],
    ...(base_version == null ? {} : { base_version }) }));
}

export async function markCommand(db: Database, owner: string, id: string, state: Command['state'], error: string): Promise<void> {
  await db.runAsync('UPDATE outbox SET state=?,error=? WHERE owner=? AND command_id=?', state, error, owner, id);
}

export async function discardCommand(db: Database, owner: string, id: string): Promise<void> {
  await db.runAsync('DELETE FROM outbox WHERE owner=? AND command_id=?', owner, id);
}

export async function discardUnsentGroup(db: Database, owner: string, groupId: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    const cached = await readGroup(tx, owner, groupId);
    const creation = await tx.getFirstAsync<{ command_id: string }>(
      "SELECT command_id FROM outbox WHERE owner=? AND group_id=? AND method='POST' AND path='/groups' AND json_extract(body,'$.id')=? LIMIT 1",
      owner, groupId, groupId,
    );
    if (cached?.kind !== 'shared' || cached.group.version !== 0 || !creation) {
      throw new Error('Only an unsynced new group can be discarded. Refresh this group before trying again.');
    }
    await tx.runAsync('DELETE FROM outbox WHERE owner=? AND group_id=?', owner, groupId);
    await tx.runAsync('DELETE FROM drafts WHERE owner=? AND group_id=?', owner, groupId);
    await tx.runAsync('DELETE FROM groups_cache WHERE owner=? AND id=?', owner, groupId);
  });
}

export async function replaceCommand(db: Database, owner: string, previousId: string, command: Command): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    await discardCommand(tx, owner, previousId);
    await enqueue(tx, owner, command);
  });
}

export async function acceptCommand(db: Database, owner: string, id: string, group: Group, quickSplit?: { draftGroupId: string;
  expenseId: string }): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    if (quickSplit) {
      const suffix = `/expenses/${quickSplit.expenseId}/attachments`;
      const from = `media-upload:/groups/${quickSplit.draftGroupId}${suffix}`;
      const upload = await readDraft<Record<string, unknown>>(tx, owner, from);
      if (upload) {
        const path = `/groups/${group.id}${suffix}`;
        await saveDraft(tx, owner, `media-upload:${path}`, { ...upload, path });
        await saveDraft(tx, owner, from, null);
      }
    }
    await saveGroup(tx, owner, group, 'shared');
    await discardCommand(tx, owner, id);
  });
}

export async function createPendingGroup(db: Database, owner: string, group: Group, commands: Command[]): Promise<void> {
  if (!owner || owner === 'local') throw new Error('Sign in before creating a group.');
  await db.withExclusiveTransactionAsync(async tx => {
    if (await readVisibleGroup(tx, owner, group.id)) throw new Error('This account already has this group.');
    // Local revisions do not share the server's sequence space.
    const empty = { ...group, version: 0, activity: [], expenses: [], settlements: [], balances: Object.fromEntries(group.participants.map(p => [p.id, '0'])),
      transfers: [] };
    await saveGroup(tx, owner, empty, 'shared');
    for (const command of commands) await enqueue(tx, owner, command);
  });
}

// Only an unattempted bill can be edited in place. An uncertain write retains
// its immutable ID/body until its server result is reconciled.
export async function enqueueBill(db: Database, owner: string, command: Command): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    const previous = (await pendingCommands(tx, owner)).find(row => row.group_id === command.group_id && row.body.id === command.body.id &&
      /\/expenses(?:\/[^/]+)?$/.test(row.path));
    if (!previous) {
      await enqueue(tx, owner, command);
      if (command.path === '/quick-splits/expenses') await saveDraft(tx, owner, command.group_id, null);
      return;
    }
    if (previous.attempted || previous.state !== 'pending') throw new Error(
      'Reconnect and review this bill before editing an unconfirmed change. Its original saved change is kept.');
    const body: Record<string, unknown> = { ...command.body, command_id: previous.command_id };
    if (previous.method === 'POST') delete body.version;
    else body.version = previous.body.version;
    await tx.runAsync('UPDATE outbox SET body=? WHERE owner=? AND command_id=? AND attempted=0', JSON.stringify(body), owner, previous.command_id);
    if (command.path === '/quick-splits/expenses') await saveDraft(tx, owner, command.group_id, null);
  });
}
