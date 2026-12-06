import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, refreshGroups } from '../src/api.ts';
import { enqueue, migrate, pendingCommands, readDraft, readGroup, saveDraft, saveGroup } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Group, Session } from '../src/types.ts';
const session: Session = { baseUrl: 'https://refresh.test', token: 'synthetic', userId: 'one', email: 'one@example.test' };
const owner = accountOwner(session);
const group = (id: string, version: number): Group => ({
  attribution_version: 1,
  simplify_debts: true,
  id,
  name: id,
  version,
  participants: [],
  expenses: [],
  settlements: [],
  balances: {},
  transfers: [],
  activity: [],
});

test('An unchanged complete index costs one request and zero cache writes', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), original = globalThis.fetch, calls: string[] = [];
  try {
    await migrate(db); await saveGroup(db, owner, group('a', 1), 'shared'); await saveGroup(db, owner, group('b', 2), 'shared');
    const before = raw.prepare('SELECT total_changes() AS n').get()!.n;
    globalThis.fetch = async url => { calls.push(String(url)); return Response.json({ groups: [{ id: 'a', version: 1 }, { id: 'b', version: 2 }] }); };
    assert.deepEqual(await refreshGroups(db, session), []);
    assert.deepEqual(calls, ['https://refresh.test/api/v1/groups']);
    assert.equal(raw.prepare('SELECT total_changes() AS n').get()!.n, before);
  } finally { raw.close(); globalThis.fetch = original; }
});

test('Changed/missing/incomplete snapshots fetch fully and unaffected accounts remain intact', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), original = globalThis.fetch, calls: string[] = [];
  try {
    await migrate(db); await saveGroup(db, owner, group('a', 1), 'shared'); await saveGroup(db, owner, group('b', 1), 'shared');
    await saveGroup(db, 'other-account', group('private', 10), 'shared');
    globalThis.fetch = async url => {
      calls.push(String(url));
      if (String(url).endsWith('/groups')) return Response.json({ groups: [{ id: 'a', version: 1 }, { id: 'b', version: 2 }, { id: 'c', version: 1 }] });
      return Response.json(String(url).endsWith('/b') ? group('b', 2) : group('c', 1));
    };
    await refreshGroups(db, session);
    assert.equal(calls.length, 3); assert.ok(!calls.some(url => url.endsWith('/a')));
    assert.equal((await readGroup(db, owner, 'b'))?.group.version, 2);
    assert.ok(await readGroup(db, 'other-account', 'private'));
    assert.ok(await readGroup(db, owner, 'c'));
  } finally { raw.close(); globalThis.fetch = original; }
});

test('A failed partial refresh never writes or prunes records, drafts or pending work', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), original = globalThis.fetch;
  try {
    await migrate(db); await saveGroup(db, owner, group('a', 1), 'shared'); await saveGroup(db, owner, group('b', 1), 'shared');
    await saveDraft(db, owner, 'a', { description: 'Saved edit' });
    await enqueue(db, owner, { command_id: 'pending', group_id: 'a', method: 'POST', path: '/groups/a/expenses', body: {}, state: 'pending', error: null });
    const before = raw.prepare('SELECT total_changes() AS n').get()!.n;
    globalThis.fetch = async url => {
      if (String(url).endsWith('/groups')) return Response.json({ groups: [{ id: 'b', version: 2 }, { id: 'c', version: 1 }] });
      if (String(url).endsWith('/b')) return Response.json(group('b', 2));
      throw new Error('Dropped connection');
    };
    await assert.rejects(refreshGroups(db, session), /Could not connect/);
    assert.equal(raw.prepare('SELECT total_changes() AS n').get()!.n, before);
    assert.equal((await readGroup(db, owner, 'b'))?.group.version, 1);
    assert.ok(await readGroup(db, owner, 'a')); assert.deepEqual(await readDraft(db, owner, 'a'), { description: 'Saved edit' });
    assert.equal((await pendingCommands(db, owner)).length, 1);
  } finally { raw.close(); globalThis.fetch = original; }
});

test('old equal-version member caches refresh once for authoritative account email metadata', async () => {
  const raw=new DatabaseSync(':memory:'),db=sqliteAdapter(raw),original=globalThis.fetch,calls:string[]=[];
  const old={...group('a',1),participants:[{id:'p',name:'John',recorded_name:'John',user_id:2}]};
  const current={...old,participants:[{...old.participants[0],account_email:'actual@example.invalid'}]};
  try {
    await migrate(db);
    await saveGroup(db,owner,old,'shared');
    globalThis.fetch=async url=>{calls.push(String(url));return Response.json(String(url).endsWith('/groups')?{groups:[{id:'a',version:1}]}:current);};
    await refreshGroups(db,session);
    assert.equal(calls.length,2);
    assert.equal((await readGroup(db,owner,'a'))?.group.participants[0].account_email,'actual@example.invalid');
    calls.length=0;
    await refreshGroups(db,session);
    assert.equal(calls.length,1);
  } finally {raw.close();globalThis.fetch=original;}
});

test('Photo metadata refreshes at equal ledger version without downloading group history', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), original = globalThis.fetch;
  const person = { id: 'p', name: 'Person', recorded_name: 'Person', account_email: 'person@example.test', user_id: 2 };
  let photos: Record<string, { url: string }> = { '2': { url: 'https://lh3.googleusercontent.com/v1' } }, requests = 0;
  try {
    await migrate(db);
    await saveGroup(db, owner, { ...group('a', 1), participants: [person] }, 'shared');
    globalThis.fetch = async (url) => {
      requests++;
      assert.ok(String(url).endsWith('/groups'));
      return Response.json({ groups: [{ id: 'a', version: 1 }], profile_photos: photos });
    };
    await refreshGroups(db, session);
    assert.deepEqual((await readGroup(db, owner, 'a'))?.group.participants[0].profile_photo, photos['2']);
    photos = {};
    await refreshGroups(db, session);
    assert.equal((await readGroup(db, owner, 'a'))?.group.participants[0].profile_photo, null);
    assert.equal((await readGroup(db, owner, 'a'))?.group.version, 1);
    assert.equal(requests, 2);
  } finally { raw.close(); globalThis.fetch = original; }
});

test('same-version guest rows refresh once when the API adds canonical identities', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), original = globalThis.fetch;
  const guest = { id: 'copy', name: 'Dev', recorded_name: 'Dev', account_email: null, user_id: null };
  const old = { ...group('a', 1), quick_split: true, participants: [guest] };
  let upgraded = false, details = 0;
  try {
    await migrate(db);
    await saveGroup(db, owner, old, 'shared');
    globalThis.fetch = async url => {
      if (String(url).endsWith('/groups')) return Response.json({ groups: [{ id: 'a', version: 1 }], ...(upgraded ? { quick_split_guest_ids: true } : {}) });
      details++;
      return Response.json({ ...old, participants: [{ ...guest, quick_split_guest_id: 'original' }] });
    };
    await refreshGroups(db, session);
    assert.equal(details, 0);
    upgraded = true;
    await refreshGroups(db, session);
    await refreshGroups(db, session);
    assert.equal(details, 1);
    assert.equal((await readGroup(db, owner, 'a'))?.group.participants[0].quick_split_guest_id, 'original');
  } finally { raw.close(); globalThis.fetch = original; }
});
