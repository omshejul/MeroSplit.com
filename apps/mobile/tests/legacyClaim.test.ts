import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountOwner, ApiError, claimLegacyGroup, request, syncOutbox } from '../src/api.ts';
import { emptyGroup, previewPending } from '../src/ledger.ts';
import { putLocalExpense, recalculateLocal } from './fixtures.ts';
import {
  bindLegacyGroup,
  enqueue,
  listLegacyGroups,
  listLegacyRecoveries,
  migrate,
  pendingCommands,
  readDraft,
  readGroup,
  readLegacySource,
  removeLegacyRecovery,
  saveDraft,
  saveGroup,
} from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import { canonical, ids, legacy, missing, owner, server, session } from './legacyClaimFixtures.ts';

test('Unowned phone records remain unassigned until an explicit account claim; other accounts cannot reclaim them', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw);
  try {
    await migrate(db); await saveGroup(db, 'local', legacy, 'local');
    assert.deepEqual(await listLegacyGroups(db), [legacy]);
    assert.equal(await readGroup(db, owner, 'g'), null); assert.deepEqual(await listLegacyRecoveries(db, owner), []);
    await assert.rejects(claimLegacyGroup(db, session, 'g', 'unknown-person', ids(), missing), /Choose which person/);
    await assert.rejects(claimLegacyGroup(db, session, 'g', 'A', ids(), async <T>(): Promise<T> => { throw new Error('Offline'); }), /Offline/);
    assert.deepEqual(await listLegacyGroups(db), [legacy]);
    assert.equal((await claimLegacyGroup(db, session, 'g', 'A', ids(), missing)).status, 'queued');
    assert.deepEqual(await listLegacyGroups(db), []);
    const other = { ...session, userId: '2' };
    assert.deepEqual(await listLegacyRecoveries(db, accountOwner(other)), []);
    await assert.rejects(claimLegacyGroup(db, other, 'g', 'A', ids(), missing), /no longer available to this account/);
    assert.equal(await readGroup(db, accountOwner(other), 'g'), null);
  } finally { raw.close(); }
});

test('Claim keeps deleted bills, reversed payments, original activity and drafts, with immutable retry IDs across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'merosplit-claim-')),
    file = join(directory, 'test.db');
  let raw = new DatabaseSync(file),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    const original = recalculateLocal({
      ...legacy,
      version: 30,
      activity: ['Original phone history'],
      expenses: legacy.expenses.map((expense) => ({ ...expense, deleted: true })),
      settlements: [{ id: 'payment', sender: 'B', recipient: 'A', amount: '1250', reversed: true }],
    });
    await saveGroup(db, 'local', original, 'local');
    await saveDraft(db, 'local', 'g', { description: 'Unfinished bill' });
    await claimLegacyGroup(db, session, 'g', 'A', ids(), missing);
    const commands = await pendingCommands(db, owner);
    assert.deepEqual(
      commands.map((command) => `${command.method} ${command.path}`),
      [
        'POST /groups',
        'POST /groups/g/expenses',
        'POST /groups/g/expenses/e/reverse',
        'POST /groups/g/settlements',
        'POST /groups/g/settlements/payment/reverse',
      ],
    );
    assert.equal(commands[2].body.version, 1);
    assert.equal(commands[3].body.date, null);
    assert.equal(new Set(commands.map((command) => command.command_id)).size, 5);
    const cached = (await readGroup(db, owner, 'g'))!.group;
    assert.equal(cached.version, 0);
    assert.deepEqual(previewPending(cached, commands).balances, original.balances);
    assert.deepEqual(
      cached.participants.map((person) => person.user_id),
      [1, null],
    );
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Unfinished bill' });
    assert.deepEqual((await listLegacyRecoveries(db, owner))[0].group, original);
    raw.close();
    raw = new DatabaseSync(file);
    db = sqliteAdapter(raw);
    await claimLegacyGroup(
      db,
      session,
      'g',
      'A',
      () => {
        throw new Error('Must reuse saved IDs');
      },
      missing,
    );
    assert.deepEqual(await pendingCommands(db, owner), commands);
  } finally {
    raw.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Same-UUID published shadows reuse server records and never enqueue a duplicate bill', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw);
  try {
    await migrate(db); await saveGroup(db, 'local', { ...legacy, version: 99 }, 'local');
    const result = await claimLegacyGroup(db, session, 'g', 'A', () => { throw new Error('No new command needed'); }, server(canonical));
    assert.equal(result.status, 'existing'); assert.deepEqual((await readGroup(db, owner, 'g'))?.group, canonical);
    assert.deepEqual(await pendingCommands(db, owner), []); assert.deepEqual(await listLegacyGroups(db), []);
    assert.equal((await listLegacyRecoveries(db, owner))[0].group.version, 99);
  } finally { raw.close(); }
});
