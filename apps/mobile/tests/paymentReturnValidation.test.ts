import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate, enqueue, pendingCommands, readDraft, saveDraft, readVisibleGroup } from '../src/storage.ts';
import { PaymentReturnReviewError } from '../src/paymentReturn.ts';
import { savePaymentReturn, listPaymentReturns, paymentReturnCommand, resolvePaymentReturn } from '../src/paymentReturnStorage.ts';
import { session, owner, identity, record, fixture, memory } from './paymentReturnStorageTestHelpers.ts';

test('changed group, terminal attempt, removed party and wrong payer fail closed without generating financial IDs', async () => {
  for (const variant of ['changed-version', 'reported', 'recorded-other', 'confirmed-other', 'reversed', 'removed', 'wrong-payer']) {
    const { raw, db } = memory(), server = fixture();
    try {
      await migrate(db);
      await savePaymentReturn(db, owner, record());
      if (variant === 'changed-version') server.group = { ...server.group, version: 8 };
      if (variant === 'reported') server.state = 'reported';
      if (variant.includes('other') || variant === 'reversed') {
        server.state = variant.startsWith('confirmed') ? 'confirmed' : 'recorded';
        server.settlement = {
          id: variant === 'reversed' ? identity.settlementId : 'someone-elses-payment',
          sender: 'self',
          recipient: 'payee',
          amount: '334',
          attempt_id: identity.attemptId,
          reversed: variant === 'reversed',
        };
      }
      if (variant === 'removed') server.group.participants[1].removed = true;
      if (variant === 'wrong-payer') server.group.participants[0].user_id = 99;
      await assert.rejects(resolvePaymentReturn(db, session, record()), PaymentReturnReviewError, variant);
      assert.equal(server.posts.length, 0, variant);
      assert.deepEqual(await pendingCommands(db, owner), []);
      assert.deepEqual(await listPaymentReturns(db, owner), [record()]);
    } finally { server.restore(); raw.close(); }
  }
});

test('another account, backend or unknown attempt cannot resolve the saved payer record', async () => {
  const { raw, db } = memory(), server = fixture();
  try {
    await migrate(db);
    await savePaymentReturn(db, owner, record());
    for (const other of [{ ...session, userId: '99' }, { ...session, baseUrl: 'https://another.invalid' }])
      await assert.rejects(resolvePaymentReturn(db, other, record()), PaymentReturnReviewError);
    assert.equal(server.reads, 0);
    server.denyAttempt(404);
    await assert.rejects(resolvePaymentReturn(db, session, record()), PaymentReturnReviewError);
    assert.equal(server.posts.length, 0);
    assert.deepEqual(await listPaymentReturns(db, owner), [record()]);
  } finally { server.restore(); raw.close(); }
});

test('an incomplete canonical summary cannot authorize a write or clear an accepted reminder', async () => {
  for (const accepted of [false, true]) {
    const { raw, db } = memory(), server = fixture();
    try {
      await migrate(db);
      await savePaymentReturn(db, owner, record());
      if (accepted) {
        server.state = 'recorded';
        server.settlement = { id: identity.settlementId, sender: 'self', recipient: 'payee', amount: '334', attempt_id: identity.attemptId, reversed: false };
      }
      server.changeSummary(group => { const { totals, history, balances, ...incomplete } = group; return incomplete; });
      await assert.rejects(resolvePaymentReturn(db, session, record()));
      assert.equal(server.posts.length, 0, 'incomplete financial evidence must fail before POST');
      assert.deepEqual(await listPaymentReturns(db, owner), [record()]);
      assert.equal(await readVisibleGroup(db, owner, 'g'), null);
    } finally { server.restore(); raw.close(); }
  }
});

test('a mismatched queued body is never replayed under the reserved financial identity', async () => {
  const { raw, db } = memory(), server = fixture();
  try {
    await migrate(db); await savePaymentReturn(db, owner, record());
    const command = paymentReturnCommand(record()); await enqueue(db, owner, { ...command, body: { ...command.body, amount: '335' } });
    await assert.rejects(resolvePaymentReturn(db, session, record()), PaymentReturnReviewError);
    assert.equal(server.posts.length, 0); assert.equal((await pendingCommands(db, owner))[0].body.amount, '335');
  } finally { server.restore(); raw.close(); }
});

test('incomplete local reminders stay available for recovery without reaching the payment UI', async () => {
  const { raw, db } = memory();
  try {
    await migrate(db);
    const partial = { schemaVersion: 1, groupId: 'g', groupVersion: 7, attemptId: 'incomplete' };
    await saveDraft(db, owner, 'payment-return:incomplete', partial);
    assert.deepEqual(await listPaymentReturns(db, owner), []);
    assert.deepEqual(await readDraft(db, owner, 'payment-return:incomplete'), partial);
  } finally { raw.close(); }
});

test('a queued mutation with another HTTP method is not an exact immutable retry', async () => {
  const { raw, db } = memory(), server = fixture();
  try {
    await migrate(db); await savePaymentReturn(db, owner, record());
    await enqueue(db, owner, { ...paymentReturnCommand(record()), method: 'PUT' });
    await assert.rejects(resolvePaymentReturn(db, session, record()), PaymentReturnReviewError);
    assert.equal(server.posts.length, 0); assert.equal(server.reads, 0);
    assert.equal((await pendingCommands(db, owner))[0].method, 'PUT');
  } finally { server.restore(); raw.close(); }
});

test('No on an already reported attempt preserves that report rather than cancelling or recording', async () => {
  const { raw, db } = memory(), server = fixture(), unpaid = record('unpaid');
  try {
    await migrate(db); await savePaymentReturn(db, owner, unpaid); server.state = 'reported';
    await assert.rejects(resolvePaymentReturn(db, session, unpaid), PaymentReturnReviewError);
    assert.equal(server.posts.length, 0); assert.equal(server.state, 'reported'); assert.equal(server.group.settlements.length, 0);
    assert.deepEqual(await listPaymentReturns(db, owner), [unpaid]);
  } finally { server.restore(); raw.close(); }
});
