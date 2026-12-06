import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, pendingCommands, readDraft, saveDraft, readVisibleGroup } from '../src/storage.ts';
import { savePaymentReturn, listPaymentReturns, clearPaymentReturn, paymentReturnCommand, resolvePaymentReturn } from '../src/paymentReturnStorage.ts';
import { sqliteAdapter } from './sqlite.ts';
import { session, owner, identity, record, fixture, memory } from './paymentReturnStorageTestHelpers.ts';

test('payment-return reservations survive real SQLite restart without overwriting bill drafts or another account', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'merosplit-return-')), file = join(folder, 'qa.db');
  let raw = new DatabaseSync(file), db = sqliteAdapter(raw);
  try {
    await migrate(db);
    await saveDraft(db, owner, 'g', { description: 'Unsent dinner', amount: '12.34' });
    await savePaymentReturn(db, owner, record());
    await savePaymentReturn(db, 'other-owner', { ...record(), yesCommandId: 'other-yes' });
    raw.close();
    raw = new DatabaseSync(file);
    db = sqliteAdapter(raw);
    assert.deepEqual(await listPaymentReturns(db, owner), [record()]);
    assert.deepEqual(await readDraft(db, owner, 'g'), { description: 'Unsent dinner', amount: '12.34' });
    for (const change of [
      { amount: '335' },
      { recipient: 'another' },
      { groupVersion: 8 },
      { yesCommandId: 'new-yes' },
      { noCommandId: 'new-no' },
      { settlementId: 'new-payment' },
      { date: '2026-10-18' },
      { decision: 'unpaid' as const },
    ])
      await assert.rejects(savePaymentReturn(db, owner, { ...record(), ...change }), /cannot be changed/);
    await clearPaymentReturn(db, owner, identity.attemptId);
    assert.deepEqual(await listPaymentReturns(db, owner), []);
    assert.equal((await listPaymentReturns(db, 'other-owner'))[0].yesCommandId, 'other-yes');
    assert.ok(await readDraft(db, owner, 'g'));
  } finally { raw.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('concurrent first reservations cannot replace frozen financial identities', async () => {
  const { raw, db } = memory();
  try {
    await migrate(db);
    const competing = { ...record(), yesCommandId: 'racing-yes', settlementId: 'racing-payment' };
    const results = await Promise.allSettled([savePaymentReturn(db, owner, record()), savePaymentReturn(db, owner, competing)]);
    assert.equal(results.filter(value => value.status === 'fulfilled').length, 1, 'only one immutable identity can win');
    const winner = results[0].status === 'fulfilled' ? record() : competing;
    assert.deepEqual(await listPaymentReturns(db, owner), [winner]);
  } finally { raw.close(); }
});

test('Yes applies one exact frozen settlement; canonical replay clears reminder without a second POST', async () => {
  const { raw, db } = memory(), server = fixture();
  try {
    await migrate(db); await savePaymentReturn(db, owner, record());
    const result = await resolvePaymentReturn(db, session, record());
    assert.equal(result.balances.self, '-666'); assert.equal(server.applied, 1);
    assert.deepEqual(server.posts[0], { path: '/groups/g/settlements', body: paymentReturnCommand(record()).body });
    assert.deepEqual(await pendingCommands(db, owner), []); assert.deepEqual(await listPaymentReturns(db, owner), []);
    // Simulate interruption after accepted canonical read but before deleting the reminder.
    await savePaymentReturn(db, owner, record());
    await resolvePaymentReturn(db, session, record());
    assert.equal(server.posts.length, 1); assert.equal(server.group.settlements.length, 1);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.version, 8);
  } finally { server.restore(); raw.close(); }
});

test('No cancels only its exact prepared attempt and never posts a settlement', async () => {
  const { raw, db } = memory(), server = fixture(), unpaid = record('unpaid');
  try {
    await migrate(db); await savePaymentReturn(db, owner, unpaid);
    await resolvePaymentReturn(db, session, unpaid);
    assert.deepEqual(server.posts, [{ path: `/groups/g/payment-attempts/${identity.attemptId}/cancel`, body: { command_id: identity.noCommandId } }]);
    assert.equal(server.state, 'cancelled'); assert.equal(server.group.settlements.length, 0); assert.equal(server.group.balances.self, '-1000');
    await savePaymentReturn(db, owner, unpaid); await resolvePaymentReturn(db, session, unpaid);
    assert.equal(server.posts.length, 1);
  } finally { server.restore(); raw.close(); }
});

test('accepted POST then lost GET survives restart and replays exactly the same command once', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'merosplit-return-retry-')), file = join(folder, 'qa.db');
  let raw = new DatabaseSync(file), db = sqliteAdapter(raw); const server = fixture();
  try {
    await migrate(db); await savePaymentReturn(db, owner, record()); server.failNextAcceptedRead();
    await assert.rejects(resolvePaymentReturn(db, session, record()), /Could not connect/);
    assert.equal(server.applied, 1); assert.equal((await pendingCommands(db, owner))[0].state, 'pending');
    raw.close(); raw = new DatabaseSync(file); db = sqliteAdapter(raw);
    const restored = (await listPaymentReturns(db, owner))[0];
    assert.deepEqual(restored, record()); await resolvePaymentReturn(db, session, restored);
    assert.equal(server.posts.length, 2); assert.deepEqual(server.posts[1], server.posts[0]);
    assert.equal(server.applied, 1); assert.equal(server.group.settlements.length, 1);
    assert.deepEqual(await pendingCommands(db, owner), []); assert.deepEqual(await listPaymentReturns(db, owner), []);
  } finally { server.restore(); raw.close(); rmSync(folder, { recursive: true, force: true }); }
});
