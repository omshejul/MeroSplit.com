import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, refreshGroups, retainHistoryWindow, syncOutbox } from '../src/api.ts';
import {
  migrate,
  saveGroup,
  readGroup,
  readVisibleGroup,
  listGroups,
  saveDraft,
  readDraft,
  enqueue,
  pendingCommands,
  reconcileGroupCache,
} from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import { full, owner, session, summary } from './browsingFixtures.ts';

test('Browsing pages live separately from complete snapshots and a newer version invalidates old text', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw);
  try {
    await migrate(db); await saveGroup(db, owner, full, 'shared'); await saveGroup(db, owner, summary(), 'shared');
    assert.equal((await readGroup(db, owner, 'g'))?.group.expenses.length, 1);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.read_mode, 'summary');
    assert.equal((await listGroups(db, owner)).length, 1);
    await saveGroup(db, owner, summary(2), 'shared');
    assert.equal(await readGroup(db, owner, 'g'), null, 'old complete history is invalidated rather than retaining redacted text');
    await saveGroup(db, owner, summary(1), 'shared');
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.version, 2);
  } finally { raw.close(); }
});

test('Cold bounded refresh fetches summary only and unchanged refresh reuses its page with zero writes', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch,
    calls: string[] = [];
  try {
    await migrate(db);
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json(String(url).endsWith('/groups') ? { groups: [{ id: 'g', version: 1 }] } : summary());
    };
    await refreshGroups(db, session, 'summary');
    assert.deepEqual(calls, ['https://browsing.test/api/v1/groups', 'https://browsing.test/api/v1/groups/g/summary']);
    const before = raw.prepare('SELECT total_changes() n').get()!.n;
    calls.length = 0;
    await refreshGroups(db, session, 'summary');
    assert.deepEqual(calls, ['https://browsing.test/api/v1/groups']);
    assert.equal(raw.prepare('SELECT total_changes() n').get()!.n, before);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('A same-version summary from before canonical profile names refreshes once, then reuses the upgraded cache', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch,
    calls: string[] = [];
  try {
    await migrate(db);
    await saveGroup(db, owner, { ...summary(), participants: full.participants }, 'shared');
    const canonical = {
      ...summary(),
      participants: summary().participants.map((person) => ({
        ...person,
        name: person.id === 'a' ? 'New canonical name' : person.name,
      })),
    };
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json(String(url).endsWith('/groups') ? { groups: [{ id: 'g', version: 1 }] } : canonical);
    };
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 2);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.participants[0].name, 'New canonical name');
    assert.deepEqual((await readVisibleGroup(db, owner, 'g'))?.group.balances, full.balances);
    calls.length = 0;
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 1, 'normal equal-version refresh remains bounded after the one-time upgrade');
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('Equal-version summaries from before the mixed timeline refresh once without changing finances', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch,
    calls: string[] = [];
  try {
    await migrate(db);
    const old = summary();
    delete old.transactions;
    delete old.history!.transactions;
    await saveGroup(db, owner, old, 'shared');
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json(String(url).endsWith('/groups') ? { groups: [{ id: 'g', version: 1 }] } : summary());
    };
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 2);
    assert.deepEqual((await readVisibleGroup(db, owner, 'g'))?.group.balances, full.balances);
    calls.length = 0;
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('Bounded acknowledgments atomically retain accepted summary and clear immutable command, never claiming complete history', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  try {
    await migrate(db);
    await saveGroup(db, owner, summary(), 'shared');
    await enqueue(db, owner, {
      command_id: 'c',
      group_id: 'g',
      path: '/groups/g/expenses',
      method: 'POST',
      body: { command_id: 'c' },
      state: 'pending',
      error: null,
    });
    globalThis.fetch = async (url, init) => Response.json(init?.method === 'POST' ? { id: 'g', version: 2 } : summary(2));
    await syncOutbox(db, session, 'summary');
    assert.equal((await pendingCommands(db, owner)).length, 0);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.version, 2);
    assert.equal(await readGroup(db, owner, 'g'), null);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('Revocation hides both cache forms, preserves pending work and never prunes after failed changed-group fetch', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  try {
    await migrate(db);
    await saveGroup(db, owner, full, 'shared');
    await saveGroup(db, owner, summary(), 'shared');
    await saveDraft(db, owner, 'g', { description: 'Keep this' });
    globalThis.fetch = async (url) =>
      String(url).endsWith('/groups')
        ? Response.json({ groups: [{ id: 'other', version: 1 }] })
        : Promise.reject(new Error('offline'));
    await assert.rejects(refreshGroups(db, session, 'summary'));
    assert.equal((await listGroups(db, owner)).length, 1);
    assert.deepEqual(await reconcileGroupCache(db, owner, []), ['g']);
    assert.equal((await listGroups(db, owner)).length, 0);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.kind, 'unavailable');
    assert.equal((await readGroup(db, owner, 'g'))?.kind, 'unavailable');
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Keep this' });
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});
