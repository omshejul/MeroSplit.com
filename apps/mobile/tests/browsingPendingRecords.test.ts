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
import { previewPending } from '../src/ledger.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Group, Expense, Session, Command } from '../src/types.ts';
import { bill, owner, session, summary } from './browsingFixtures.ts';

test('Missing older bill cannot create a false pending balance; one focused detail permits exact delta without loading all history', () => {
  const change: Command = {
    command_id: 'edit',
    group_id: 'g',
    base_version: 1,
    path: '/groups/g/expenses/bill',
    method: 'PUT',
    body: { ...bill, total: '1200', paid: { a: '1200', b: '0' }, split: { mode: 'exact', values: { a: '400', b: '800' } } },
    state: 'pending',
    error: null,
  };
  assert.throws(() => previewPending(summary(), [change]), /Open this saved bill/);
  const preview = previewPending({ ...summary(), focused_expense: bill }, [change]);
  assert.deepEqual(preview.balances, { a: '800', b: '-800' });
  assert.deepEqual(summary().totals?.spending, '900', 'complete accepted totals are independent of the displayed page');
});

test('Lost acknowledgments for backdated bills and old payments cannot double-count complete server balances', async () => {
  const accepted = { ...summary(2), balances: { a: '600', b: '-600' } };
  const billCommand: Command = {
    command_id: 'lost',
    group_id: 'g',
    base_version: 1,
    path: '/groups/g/expenses',
    method: 'POST',
    body: bill,
    state: 'pending',
    error: null,
  };
  const payment: Command = {
    ...billCommand,
    path: '/groups/g/settlements',
    body: { id: 'old-payment', sender: 'b', recipient: 'a', amount: '100' },
  };
  for (const command of [billCommand, payment, { ...billCommand, base_version: undefined }])
    assert.throws(() => previewPending(accepted, [command]), /Balances show accepted records/);
  assert.deepEqual(
    previewPending(summary(), [billCommand]).balances,
    { a: '1200', b: '-1200' },
    'known unchanged baseline permits an exact offline preview',
  );
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await enqueue(db, owner, billCommand);
    assert.equal((await pendingCommands(db, owner))[0].base_version, 1);
  } finally {
    raw.close();
  }
});

test('Upgrade a previously opened browsing database without changing old immutable command bodies', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await enqueue(db, owner, {
      command_id: 'old',
      group_id: 'g',
      path: '/groups/g/expenses',
      method: 'POST',
      body: { command_id: 'old', description: 'Unsent old bill' },
      state: 'pending',
      error: null,
    });
    raw.exec('ALTER TABLE outbox DROP COLUMN base_version; PRAGMA user_version=3;');
    await migrate(db);
    const command = (await pendingCommands(db, owner))[0];
    assert.equal(command.command_id, 'old');
    assert.equal(command.base_version, undefined);
    assert.deepEqual(command.body, { command_id: 'old', description: 'Unsent old bill' });
    assert.throws(() => previewPending(summary(), [command]), /Balances show accepted records/);
  } finally {
    raw.close();
  }
});

test('appended history keeps the first page and refresh reuses it without discarding older loaded rows', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch,
    calls: string[] = [];
  const first = { ...bill, id: 'newest', date: '2026-10-19' },
    older = { ...bill, id: 'older', date: '2026-05-15' };
  const cached: Group = {
    ...summary(),
    expenses: [first, older],
    transactions: [
      { kind: 'bill', date: first.date, bill: first },
      { kind: 'bill', date: older.date, bill: older },
    ],
    history: { ...summary().history, transactions: { cursor: null, next_cursor: 'even-older', query: '', previous: [] } },
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, cached, 'shared');
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json({ groups: [{ id: 'g', version: 1 }] });
    };
    await refreshGroups(db, session, 'summary');
    assert.deepEqual(calls, [session.baseUrl + '/api/v1/groups']);
    assert.deepEqual((await readVisibleGroup(db, owner, 'g'))?.group.transactions, cached.transactions);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});

test('pre-setting caches refresh once at the same revision to discover group repayment mode', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch,
    calls: string[] = [];
  try {
    await migrate(db);
    const legacy = summary();
    delete legacy.simplify_debts;
    await saveGroup(db, owner, legacy, 'shared');
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return Response.json(
        String(url).endsWith('/groups') ? { groups: [{ id: 'g', version: 1 }] } : { ...summary(), simplify_debts: false },
      );
    };
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 2);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.simplify_debts, false);
    calls.length = 0;
    await refreshGroups(db, session, 'summary');
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = original;
    raw.close();
  }
});
