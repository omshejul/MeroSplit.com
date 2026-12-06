import type { CachedGroup, Group } from './types';
import type { Database } from './storageSchema.ts';
import { visibleGroups } from './storageQueries.ts';

export async function saveGroup(db: Database, owner: string, group: Group, kind: CachedGroup['kind']): Promise<void> {
  const previous = await db.getFirstAsync<{ version: number | null }>(
    "SELECT MAX(version) AS version FROM (SELECT json_extract(snapshot,'$.version') AS version FROM groups_cache WHERE owner=? AND id=?" +
    " UNION ALL SELECT json_extract(snapshot,'$.version') FROM group_summaries WHERE owner=? AND id=?)",
    owner, group.id, owner, group.id,
  );
  const table = group.read_mode === 'summary' ? 'group_summaries' : 'groups_cache';
  await db.runAsync(
    `INSERT INTO ${table}(owner,id,kind,snapshot) VALUES(?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET kind=excluded.kind,snapshot=excluded.snapshot` +
    ` WHERE json_extract(${table}.snapshot,'$.version') <= json_extract(excluded.snapshot,'$.version')` +
    ` AND (${table}.kind<>excluded.kind OR ${table}.snapshot<>excluded.snapshot)`,
    owner, group.id, kind, JSON.stringify(group),
  );
  await db.runAsync('DELETE FROM expense_history WHERE owner=? AND group_id=? AND version<?', owner, group.id, group.version);
  if (previous?.version !== group.version) await db.runAsync('DELETE FROM sync_state WHERE owner=?', owner);
  // A newer authoritative version invalidates all old history, including redacted text.
  if (group.read_mode === 'summary') {
    const complete = await db.getFirstAsync<{
      id: string }>("SELECT id FROM groups_cache WHERE owner=? AND id=? AND kind='shared' AND json_extract(snapshot,'$.version') >= ?", owner, group.id,
      group.version);
    if (!complete) await db.runAsync('DELETE FROM sync_state WHERE owner=?', owner);
    await db.runAsync("DELETE FROM groups_cache WHERE owner=? AND id=? AND json_extract(snapshot,'$.version') < ?", owner, group.id, group.version);
  }
}

export async function listGroups(db: Database, owner: string): Promise<CachedGroup[]> {
  const rows = await db.getAllAsync<{ kind: CachedGroup['kind']; snapshot: string }>(`${visibleGroups} AND kind<>'unavailable' ORDER BY id`, owner, owner);
  return rows.map(row => ({ kind: row.kind, group: JSON.parse(row.snapshot) as Group }));
}

export async function listUnavailableGroups(db: Database, owner: string): Promise<Group[]> {
  const rows = await db.getAllAsync<{ snapshot: string }>(`${visibleGroups} AND kind='unavailable' ORDER BY id`, owner, owner);
  return rows.map(row => JSON.parse(row.snapshot) as Group);
}

export async function readVisibleGroup(db: Database, owner: string, id: string): Promise<CachedGroup | null> {
  const row = await db.getFirstAsync<{ kind: CachedGroup['kind']; snapshot: string }>(`${visibleGroups} AND id=?`, owner, owner, id);
  return row ? { kind: row.kind, group: JSON.parse(row.snapshot) as Group } : null;
}

export async function groupCacheHeads(db: Database, owner: string): Promise<Map<string, { kind: string; version: number }>> {
  const rows = await db.getAllAsync<{ id: string; kind: string;
    version: number }>(`SELECT id,kind,json_extract(snapshot,'$.version') AS version FROM (${visibleGroups})`, owner, owner);
  return new Map(rows.map(row => [row.id, { kind: row.kind, version: row.version }]));
}

export async function readGroup(db: Database, owner: string, id: string): Promise<CachedGroup | null> {
  const row = await db.getFirstAsync<{ kind: CachedGroup['kind']; snapshot: string }>('SELECT kind,snapshot FROM groups_cache WHERE owner=? AND id=?', owner,
    id);
  return row ? { kind: row.kind, group: JSON.parse(row.snapshot) as Group } : null;
}
