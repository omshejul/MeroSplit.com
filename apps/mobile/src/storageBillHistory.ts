import type { ExpenseHistoryPage } from './expenseHistory';
import type { Database } from './storageSchema.ts';
import { visibleGroups } from './storageQueries.ts';

export async function readExpenseHistory(db: Database, owner: string, groupId: string, expenseId: string, version?: number): Promise<ExpenseHistoryPage |
  null> {
  const group = await db.getFirstAsync<{ kind: string;
    version: number }>(`SELECT kind,json_extract(snapshot,'$.version') AS version FROM (${visibleGroups} AND id=?)`, owner, owner, groupId);
  if (group?.kind !== 'shared' || version !== undefined && group.version !== version) return null;
  const row = await db.getFirstAsync<{ body: string }>('SELECT body FROM expense_history WHERE owner=? AND group_id=? AND expense_id=? AND version=?', owner,
    groupId, expenseId, group.version);
  return row ? JSON.parse(row.body) as ExpenseHistoryPage : null;
}

export async function saveExpenseHistory(db: Database, owner: string, groupId: string, expenseId: string, page: ExpenseHistoryPage, before?: number,
  current: () => boolean = () => true): Promise<ExpenseHistoryPage> {
  if (page.group_id !== groupId || page.expense_id !== expenseId || !Number.isSafeInteger(page.version) || page.version < 0 || !Array.isArray(page.items) ||
    page.items.length > 50
    || page.next_before !== null && (!Number.isSafeInteger(page.next_before) || page.next_before < 1 || before !== undefined && page.next_before >= before)
    || page.items.some((item, index) => !item.id || !Number.isSafeInteger(item.sequence) || item.sequence < 1 || before !== undefined &&
      item.sequence >= before || index > 0 && page.items[index - 1].sequence <= item.sequence || !Array.isArray(item.changes))
    || new Set(page.items.map(item => item.id)).size !== page.items.length) throw new Error('This history is unavailable.');
  let saved = page;
  await db.withExclusiveTransactionAsync(async tx => {
    const group = await tx.getFirstAsync<{ kind: string;
      version: number }>(`SELECT kind,json_extract(snapshot,'$.version') AS version FROM (${visibleGroups} AND id=?)`, owner, owner, groupId);
    if (!current() || group?.kind !== 'shared' || group.version !== page.version) throw new Error('History changed. Refresh to see the latest.');
    const old = await readExpenseHistory(tx, owner, groupId, expenseId, page.version);
    if (before !== undefined && (!old || old.next_before !== null && before < old.next_before)) throw new Error('History changed. Refresh to see the latest.');
    if (old) {
      const next = old.next_before === null || page.next_before === null ? null : Math.min(old.next_before, page.next_before);
      saved = { ...page, items: [...old.items.filter(item => !page.items.some(value => value.id === item.id)), ...page.items].sort((a,
        b) => b.sequence - a.sequence), next_before: next, legacy_gap: old.legacy_gap || page.legacy_gap };
    }
    await tx.runAsync(
      'INSERT INTO expense_history(owner,group_id,expense_id,version,body) VALUES(?,?,?,?,?)' +
      ' ON CONFLICT(owner,group_id,expense_id) DO UPDATE SET version=excluded.version,body=excluded.body',
      owner, groupId, expenseId, page.version, JSON.stringify(saved),
    );
    if (!current()) throw new Error('The signed-in account changed.');
  });
  return saved;
}

export async function forgetExpenseHistory(db: Database, owner: string, groupId: string, expenseId: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async tx => {
    await tx.runAsync('DELETE FROM expense_history WHERE owner=? AND group_id=? AND expense_id=?', owner, groupId, expenseId);
    await tx.runAsync('DELETE FROM sync_state WHERE owner=?', owner);
  });
}
