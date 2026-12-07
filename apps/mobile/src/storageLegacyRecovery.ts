import type { Command, Group, LegacyRecovery, LegacySource } from './types';
import type { Database } from './storageSchema.ts';
import { readDraft, saveDraft } from './storageDrafts.ts';
import { listGroups, readGroup, saveGroup } from './storageGroups.ts';
import { enqueue, pendingCommands } from './storageOutbox.ts';

// Existing installs have unowned phone data. Only an explicit claim can bind it
// to an account. Recovery snapshots are not another visible ledger or outbox.
const legacyKey = (id: string) => `legacy-recovery:${id}`;
export async function listLegacyGroups(db: Database): Promise<Group[]> {
  return (await listGroups(db, 'local')).map(row => row.group);
}

export async function readLegacySource(db: Database, id: string): Promise<LegacySource | null> {
  const cached = await readGroup(db, 'local', id);
  return cached ? { group: cached.group, draft: await readDraft(db, 'local', id), commands: (await pendingCommands(db, 'local')).filter(command =>
    command.group_id === id) } : null;
}

export async function listLegacyRecoveries(db: Database, owner: string): Promise<LegacyRecovery[]> {
  const rows = await db.getAllAsync<{ body: string }>("SELECT body FROM drafts WHERE owner=? AND group_id LIKE 'legacy-recovery:%' ORDER BY group_id", owner);
  return rows.map(row => JSON.parse(row.body) as LegacyRecovery | null).filter((row): row is LegacyRecovery => row !== null);
}

export async function removeLegacyRecovery(db: Database, owner: string, id: string): Promise<void> {
  await db.runAsync('DELETE FROM drafts WHERE owner=? AND group_id=?', owner, legacyKey(id));
}

export async function readLegacyRecovery(db: Database, owner: string, id: string): Promise<LegacyRecovery | null> {
  return readDraft(db, owner, legacyKey(id));
}

export async function bindLegacyGroup(db: Database, owner: string, recovery: LegacyRecovery, canonical: Group | null, commands: Command[]): Promise<void> {
  if (!owner || owner === 'local') throw new Error('Sign in before recovering phone records.');
  await db.withExclusiveTransactionAsync(async tx => {
    const source = await readLegacySource(tx, recovery.group.id);
    if (!source || JSON.stringify(source) !== JSON.stringify({ group: recovery.group, draft: recovery.draft,
      commands: recovery.commands })) throw new Error('Phone records changed. Review them again before recovering.');
    if (await readLegacyRecovery(tx, owner, recovery.group.id)) throw new Error('This account already has a recovery snapshot for this group.');
    await saveDraft(tx, owner, legacyKey(recovery.group.id), recovery);
    if (recovery.status !== 'conflict' && recovery.draft != null && await readDraft(tx, owner, recovery.group.id) == null) {
      let draft = recovery.draft;
      if (typeof draft === 'object' && !Array.isArray(draft)) {
        const body = draft as Record<string, unknown>, editing = body.editing as { id?: string; version?: number } | null | undefined;
        const id = body.schemaVersion === 1 ? body.expenseId : editing?.id;
        const original = recovery.group.expenses.find(expense => expense.id === id);
        const version = canonical?.expenses.find(expense => expense.id === id)?.version ?? (recovery.status === 'queued' && original ? original.deleted ?
          2 : 1 : undefined);
        // Only rebase the copied draft. Keep every proposed financial value and
        // the complete original draft in recovery for review/export.
        if (version) draft = body.schemaVersion === 1 ? { ...body, expenseVersion: version } : { ...body, editing: { ...editing, version } };
      }
      await saveDraft(tx, owner, recovery.group.id, draft);
    }
    if (canonical) await saveGroup(tx, owner, canonical, 'shared');
    for (const command of commands) await enqueue(tx, owner, command);
    await tx.runAsync('DELETE FROM outbox WHERE owner=? AND group_id=?', 'local', recovery.group.id);
    await tx.runAsync('DELETE FROM drafts WHERE owner=? AND group_id=?', 'local', recovery.group.id);
    await tx.runAsync('DELETE FROM groups_cache WHERE owner=? AND id=?', 'local', recovery.group.id);
  });
}
