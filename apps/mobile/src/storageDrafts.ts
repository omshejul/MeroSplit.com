import type { Database } from './storageSchema.ts';

export async function saveDraft(db: Database, owner: string, groupId: string, draft: unknown): Promise<void> {
  await db.runAsync('INSERT INTO drafts(owner,group_id,body) VALUES(?,?,?) ON CONFLICT(owner,group_id) DO UPDATE SET body=excluded.body', owner, groupId,
    JSON.stringify(draft));
}

export async function readDraft<T>(db: Database, owner: string, groupId: string): Promise<T | null> {
  const row = await db.getFirstAsync<{ body: string }>('SELECT body FROM drafts WHERE owner=? AND group_id=?', owner, groupId);
  return row ? JSON.parse(row.body) as T : null;
}
