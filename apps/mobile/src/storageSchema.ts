import { clearExpenseIcons } from './expenseIconCache.ts';
import { clearNotificationChannels } from './channelPreferences.ts';

type Bind = string | number | null;
// Small seam for native SQLite and the real SQLite adapter used by Node tests.
export interface Database {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: Bind[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: Bind[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: Bind[]): Promise<T[]>;
  withExclusiveTransactionAsync(task: (transaction: Database) => Promise<void>): Promise<void>;
}

// total_changes covers this connection; data_version catches changes committed
// through any other SQLite connection.
export async function storageRevision(db: Database): Promise<string> {
  const [own, other] = await Promise.all([
    db.getFirstAsync<{ n: number }>('SELECT total_changes() AS n'),
    db.getFirstAsync<{ data_version: number }>('PRAGMA data_version'),
  ]);
  return `${own?.n ?? 0}:${other?.data_version ?? 0}`;
}

export async function migrate(db: Database): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if ((row?.user_version ?? 0) > 6) throw new Error('This database needs a newer app.');
  if (row?.user_version === 6) return;
  await db.withExclusiveTransactionAsync(async tx => {
    await tx.execAsync(`
      CREATE TABLE IF NOT EXISTS groups_cache (
        owner TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL,
        snapshot TEXT NOT NULL, PRIMARY KEY(owner, id)
      );
      CREATE TABLE IF NOT EXISTS outbox (
        ordinal INTEGER PRIMARY KEY AUTOINCREMENT,
        owner TEXT NOT NULL, command_id TEXT NOT NULL, group_id TEXT NOT NULL,
        method TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending', error TEXT,
        UNIQUE(owner, command_id)
      );
      CREATE TABLE IF NOT EXISTS drafts (
        owner TEXT NOT NULL, group_id TEXT NOT NULL, body TEXT NOT NULL,
        PRIMARY KEY(owner, group_id)
      );
      CREATE TABLE IF NOT EXISTS group_summaries (
        owner TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL,
        snapshot TEXT NOT NULL, PRIMARY KEY(owner, id)
      );
      CREATE TABLE IF NOT EXISTS sync_state (owner TEXT PRIMARY KEY, confirmed_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS expense_history (
        owner TEXT NOT NULL, group_id TEXT NOT NULL, expense_id TEXT NOT NULL,
        version INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(owner,group_id,expense_id)
      );
      DELETE FROM sync_state;
      PRAGMA user_version = 6;
    `);
    const columns = await tx.getAllAsync<{ name: string }>('PRAGMA table_info(outbox)');
    if (!columns.some(column => column.name === 'base_version')) await tx.execAsync('ALTER TABLE outbox ADD COLUMN base_version INTEGER;');
    if (!columns.some(column => column.name === 'attempted')) await tx.execAsync('ALTER TABLE outbox ADD COLUMN attempted INTEGER NOT NULL DEFAULT 0;');
    // Older queues did not distinguish unsent writes from lost server responses.
    if ((row?.user_version ?? 0) < 5) await tx.runAsync('UPDATE outbox SET attempted=1');
  });
}

export async function wipeAccount(db: Database, owner: string): Promise<void> {
  await clearExpenseIcons(db, owner);
  await clearNotificationChannels(db, owner);
  await db.withExclusiveTransactionAsync(async tx => {
    await tx.runAsync('DELETE FROM outbox WHERE owner=?', owner);
    await tx.runAsync('DELETE FROM groups_cache WHERE owner=?', owner);
    await tx.runAsync('DELETE FROM group_summaries WHERE owner=?', owner);
    await tx.runAsync('DELETE FROM drafts WHERE owner=?', owner);
    await tx.runAsync('DELETE FROM sync_state WHERE owner=?', owner);
    await tx.runAsync('DELETE FROM expense_history WHERE owner=?', owner);
  });
}
