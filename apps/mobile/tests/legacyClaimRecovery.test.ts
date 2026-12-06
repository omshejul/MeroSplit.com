import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, claimLegacyGroup, request, syncOutbox } from '../src/api.ts';
import { emptyGroup, previewPending } from '../src/ledger.ts';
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
import type { Command, Group, Session } from '../src/types.ts';
import { canonical, ids, legacy, missing, owner, server, session } from './legacyClaimFixtures.ts';

test('An account display-name change reuses the matching historical ledger and preserves recovery without duplicate bills', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await saveGroup(db, 'local', legacy, 'local');
    const renamed = {
      ...canonical,
      participants: canonical.participants.map((person) => ({
        ...person,
        recorded_name: person.name,
        name: person.user_id === 1 ? 'Updated profile name' : person.name,
      })),
    };
    const result = await claimLegacyGroup(
      db,
      session,
      'g',
      'A',
      () => {
        throw new Error('No duplicate commands');
      },
      server(renamed),
    );
    assert.equal(result.status, 'existing');
    assert.deepEqual((await readGroup(db, owner, 'g'))?.group, renamed);
    assert.deepEqual(await pendingCommands(db, owner), []);
    assert.deepEqual((await listLegacyRecoveries(db, owner))[0].group, legacy);
  } finally {
    raw.close();
  }
});

test('Copied migration drafts rebase only their revision while retaining the proposal and original source', async () => {
  for (const accepted of [null, canonical]) {
    const raw = new DatabaseSync(':memory:'),
      db = sqliteAdapter(raw);
    try {
      await migrate(db);
      await saveGroup(db, 'local', legacy, 'local');
      const draft = {
        schemaVersion: 1,
        groupId: 'g',
        expenseId: 'e',
        expenseVersion: 99,
        id: 'e',
        description: 'Unfinished proposal',
        amount: '150.00',
        payerAmounts: { A: '150.00' },
        participantIds: ['A', 'B'],
      };
      await saveDraft(db, 'local', 'g', draft);
      await claimLegacyGroup(db, session, 'g', 'A', ids(), accepted ? server(accepted) : missing);
      assert.deepEqual(await readDraft(db, owner, 'g'), { ...draft, expenseVersion: accepted ? canonical.expenses[0].version : 1 });
      assert.deepEqual((await listLegacyRecoveries(db, owner))[0].draft, draft);
    } finally {
      raw.close();
    }
  }
});

test('A still-pending published shadow reuses its existing queued identities and account draft', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw);
  try {
    await migrate(db); await saveGroup(db, 'local', legacy, 'local');
    await claimLegacyGroup(db, session, 'g', 'A', ids(), missing);
    const queued = await pendingCommands(db, owner);
    // Recreate the earlier app's global shadow beside its account pending copy.
    await db.runAsync("DELETE FROM drafts WHERE owner=? AND group_id='legacy-recovery:g'", owner);
    await saveGroup(db, 'local', legacy, 'local'); await saveDraft(db, owner, 'g', { description: 'Keep account draft' });
    await claimLegacyGroup(db, session, 'g', 'A', () => { throw new Error('Must retain original pending IDs'); }, missing);
    assert.deepEqual(await pendingCommands(db, owner), queued);
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Keep account draft' });
    assert.equal((await listLegacyRecoveries(db, owner))[0].status, 'queued');
  } finally { raw.close(); }
});

test('Divergent shadows and their drafts/commands are preserved without overwriting canonical or another account', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    const edited = { ...legacy, expenses: legacy.expenses.map((expense) => ({ ...expense, notes: 'Private difference' })) };
    const localCommand: Command = {
      command_id: 'private-command',
      group_id: 'g',
      method: 'PUT',
      path: '/groups/g/expenses/e',
      body: { notes: 'Original pending edit' },
      state: 'conflict',
      error: 'Original conflict',
    };
    await saveGroup(db, 'local', edited, 'local');
    await saveDraft(db, 'local', 'g', { description: 'Phone draft' });
    await enqueue(db, 'local', localCommand);
    await saveDraft(db, owner, 'g', { description: 'Account draft' });
    await saveGroup(db, 'another-account', legacy, 'shared');
    const result = await claimLegacyGroup(db, session, 'g', 'A', ids(), server(canonical));
    assert.equal(result.status, 'conflict');
    assert.deepEqual((await readGroup(db, owner, 'g'))?.group, canonical);
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Account draft' });
    assert.deepEqual(await pendingCommands(db, owner), []);
    const [recovery] = await listLegacyRecoveries(db, owner);
    assert.deepEqual(recovery.group, edited);
    assert.deepEqual(recovery.commands, [localCommand]);
    assert.deepEqual(recovery.draft, { description: 'Phone draft' });
    assert.deepEqual((await readGroup(db, 'another-account', 'g'))?.group, legacy);
    assert.deepEqual(await listLegacyRecoveries(db, 'another-account'), []);
  } finally {
    raw.close();
  }
});

test('Interrupted claim rolls back ownership transfer, source deletion, recovery and queued writes together', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await saveGroup(db, 'local', legacy, 'local');
    await saveDraft(db, 'local', 'g', { description: 'Keep me' });
    raw.exec(
      "CREATE TRIGGER interrupt_legacy_delete BEFORE DELETE ON groups_cache WHEN OLD.owner='" +
        "local' BEGIN SELECT RAISE(ABORT, 'interrupted claim'); END;",
    );
    await assert.rejects(claimLegacyGroup(db, session, 'g', 'A', ids(), missing), /interrupted claim/);
    assert.deepEqual((await readGroup(db, 'local', 'g'))?.group, legacy);
    assert.deepEqual(await readDraft(db, 'local', 'g'), { description: 'Keep me' });
    assert.equal(await readGroup(db, owner, 'g'), null);
    assert.deepEqual(await pendingCommands(db, owner), []);
    assert.deepEqual(await listLegacyRecoveries(db, owner), []);
    const source = (await readLegacySource(db, 'g'))!;
    await assert.rejects(
      bindLegacyGroup(db, 'local', { ...source, selfId: 'A', status: 'queued', reason: null }, null, []),
      /Sign in/,
    );
  } finally {
    raw.close();
  }
});

test('A source changed during live lookup is not claimed, and explicit recovery removal affects only that owner backup', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await saveGroup(db, 'local', legacy, 'local');
    const changed: typeof request = async <T,>(): Promise<T> => {
      await saveDraft(db, 'local', 'g', { description: 'Late saved draft' });
      throw new ApiError(404, 'Group not found');
    };
    await assert.rejects(claimLegacyGroup(db, session, 'g', 'A', ids(), changed), /Phone records changed/);
    assert.deepEqual(await listLegacyGroups(db), [legacy]);
    assert.deepEqual(await pendingCommands(db, owner), []);
    await claimLegacyGroup(db, session, 'g', 'A', ids(), missing);
    const queued = await pendingCommands(db, owner);
    await removeLegacyRecovery(db, 'another-account', 'g');
    assert.equal((await listLegacyRecoveries(db, owner)).length, 1);
    await removeLegacyRecovery(db, owner, 'g');
    assert.deepEqual(await listLegacyRecoveries(db, owner), []);
    assert.deepEqual(await pendingCommands(db, owner), queued);
    assert.ok(await readGroup(db, owner, 'g'));
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Late saved draft' });
  } finally {
    raw.close();
  }
});

test('Lost creation response retries the same legacy command; a hidden UUID collision stays recoverable without remapping', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    originalFetch = globalThis.fetch;
  try {
    await migrate(db);
    await saveGroup(db, 'local', emptyGroup('g', 'Trip', legacy.participants), 'local');
    await claimLegacyGroup(db, session, 'g', 'A', ids(), missing);
    const writes: string[] = [];
    let lost = true;
    globalThis.fetch = async (_url, options) => {
      if (options?.method === 'POST') {
        writes.push(String(options.body));
        if (lost) {
          lost = false;
          throw new Error('Lost after commit');
        }
        return Response.json({ id: 'g', version: 1 });
      }
      return Response.json({ ...canonical, expenses: [], balances: { A: '0', B: '0' } });
    };
    await assert.rejects(syncOutbox(db, session), /Could not connect/);
    await syncOutbox(db, session);
    assert.equal(writes.length, 2);
    assert.equal(writes[0], writes[1]);
    assert.deepEqual(await pendingCommands(db, owner), []);
    await saveGroup(db, 'local', emptyGroup('hidden', 'Unpublished', legacy.participants), 'local');
    await claimLegacyGroup(db, session, 'hidden', 'A', ids(), missing);
    globalThis.fetch = async () => Response.json({ detail: 'A supplied ID is already in use' }, { status: 409 });
    await assert.rejects(syncOutbox(db, session), /already in use/);
    assert.equal((await pendingCommands(db, owner))[0].state, 'conflict');
    assert.equal((await pendingCommands(db, owner))[0].body.id, 'hidden');
    assert.ok((await listLegacyRecoveries(db, owner)).some((row) => row.group.id === 'hidden'));
  } finally {
    globalThis.fetch = originalFetch;
    raw.close();
  }
});
