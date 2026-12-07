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
import { bill, owner, session, summary } from './browsingFixtures.ts';

test('a changed summary refetches the loaded history depth instead of dropping the older visible bill', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  const row = (id: string) => ({ kind: 'bill' as const, date: bill.date, bill: { ...bill, id } });
  const cached = {
    ...summary(),
    transactions: [row('first'), row('older')],
    history: { ...summary().history, transactions: { cursor: null, next_cursor: 'old-cursor', query: '' } },
  };
  const latest = {
    ...summary(2),
    transactions: [row('first')],
    history: { ...summary(2).history, transactions: { next_cursor: 'new-cursor' } },
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, cached, 'shared');
    globalThis.fetch = async (url) => {
      const path = String(url);
      if (path.endsWith('/groups')) return Response.json({ groups: [{ id: 'g', version: 2 }] });
      if (path.endsWith('/summary')) return Response.json(latest);
      assert.ok(path.includes('version=2'));
      return Response.json({ read_mode: 'page', group_id: 'g', version: 2, items: [row('older')], next_cursor: null });
    };
    await refreshGroups(db, session, 'summary');
    assert.deepEqual(
      (await readVisibleGroup(db, owner, 'g'))?.group.transactions?.map((row) =>
        row.kind === 'bill' ? row.bill.id : row.payment.id,
      ),
      ['first', 'older'],
    );
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('accepting an edited bill refetches the expanded history before replacing its cache', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  const row = (id: string, description = id) => ({ kind: 'bill' as const, date: bill.date, bill: { ...bill, id, description } });
  const cached = {
    ...summary(),
    transactions: [row('first'), row('older')],
    history: { ...summary().history, transactions: { cursor: null, next_cursor: 'old-cursor', query: '' } },
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, cached, 'shared');
    await enqueue(db, owner, {
      command_id: 'edit',
      group_id: 'g',
      base_version: 1,
      method: 'PUT',
      path: '/groups/g/expenses/older',
      body: { id: 'older' },
      state: 'pending',
      error: null,
    });
    globalThis.fetch = async (url, init) => {
      if (init?.method === 'PUT') return Response.json({ id: 'older', version: 2 });
      if (String(url).includes('/history/'))
        return Response.json({
          read_mode: 'page',
          group_id: 'g',
          version: 2,
          items: [row('older', 'Updated body')],
          next_cursor: null,
        });
      return Response.json({
        ...summary(2),
        transactions: [row('first')],
        history: { ...summary(2).history, transactions: { next_cursor: 'new-cursor' } },
      });
    };
    await syncOutbox(db, session, 'summary');
    const shown = (await readVisibleGroup(db, owner, 'g'))!.group;
    assert.equal(shown.transactions?.length, 2);
    assert.equal(shown.transactions?.[1].kind === 'bill' ? shown.transactions[1].bill.description : '', 'Updated body');
    assert.equal((await pendingCommands(db, owner)).length, 0);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('history depth refresh rejects stale, foreign and revoked pages without reusing old text', async () => {
  const original = globalThis.fetch,
    row = (id: string) => ({ kind: 'bill' as const, date: bill.date, bill: { ...bill, id } });
  const previous = { ...summary(), transactions: [row('first'), row('older')] };
  const latest = { ...summary(2), transactions: [row('first')], history: { transactions: { next_cursor: 'new' } } };
  try {
    for (const response of [
      { read_mode: 'page', group_id: 'g', version: 1, items: [row('older')], next_cursor: null },
      { read_mode: 'page', group_id: 'other', version: 2, items: [row('older')], next_cursor: null },
    ]) {
      globalThis.fetch = async () => Response.json(response);
      await assert.rejects(retainHistoryWindow(session, latest, previous), /History changed/);
    }
    globalThis.fetch = async () => new Response('', { status: 403 });
    await assert.rejects(retainHistoryWindow(session, latest, previous));
    let current = true;
    globalThis.fetch = async () => {
      current = false;
      return Response.json({ read_mode: 'page', group_id: 'g', version: 2, items: [row('older')], next_cursor: null });
    };
    await assert.rejects(
      retainHistoryWindow(session, latest, previous, () => current),
      /account changed/,
    );
    assert.equal(latest.transactions.length, 1, 'failed pages never alter the supplied snapshot');
  } finally {
    globalThis.fetch = original;
  }
});

test('a live revision re-runs the active search and preserves downloaded matching history', async () => {
  const original = globalThis.fetch,
    calls: string[] = [];
  const row = (id: string) => ({ kind: 'bill' as const, date: bill.date, bill: { ...bill, id, description: 'Coffee ' + id } });
  const previous = {
    ...summary(),
    transactions: [row('first'), row('older')],
    history: { ...summary().history, transactions: { cursor: 'old-search-page', next_cursor: 'old-cursor', query: 'Coffee' } },
  };
  const latest = {
    ...summary(2),
    transactions: [{ ...row('unrelated'), bill: { ...bill, id: 'unrelated', description: 'Taxi' } }],
    history: { ...summary(2).history, transactions: { next_cursor: 'wrong-unfiltered-cursor' } },
  };
  try {
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      calls.push(url.href);
      assert.equal(url.searchParams.get('q'), 'Coffee');
      assert.equal(url.searchParams.get('version'), '2');
      return Response.json({
        read_mode: 'page',
        group_id: 'g',
        version: 2,
        items: [row(url.searchParams.has('cursor') ? 'older' : 'first')],
        next_cursor: url.searchParams.has('cursor') ? null : 'new-filtered-cursor',
      });
    };
    const refreshed = await retainHistoryWindow(session, latest, previous);
    assert.deepEqual(
      refreshed.transactions?.map((row) => (row.kind === 'bill' ? row.bill.id : row.payment.id)),
      ['first', 'older'],
    );
    assert.equal(refreshed.history?.transactions?.query, 'Coffee');
    assert.equal(calls.length, 2);
    const empty = await retainHistoryWindow(session, latest, { ...previous, transactions: [] });
    assert.equal(empty.history?.transactions?.query, 'Coffee');
  } finally {
    globalThis.fetch = original;
  }
});
