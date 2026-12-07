import test from 'node:test';
import assert from 'node:assert/strict';
import { launchPaymentReturn, paymentReturnEvent, paymentReturnNeedsConfirmation } from '../src/paymentReturn.ts';
import type { PaymentReturn } from '../src/paymentReturn.ts';
import { identity, fresh, tracking } from './paymentReturnTestHelpers.ts';

test('successful handoff waits for actual leave and return; unrelated foreground and no departure never prompt', async () => {
  const flow = tracking();
  await flow.event({ type: 'background' }); await flow.event({ type: 'active' });
  assert.equal(paymentReturnNeedsConfirmation(flow.record), false);
  await launchPaymentReturn(async () => {}, flow.event, async () => {}, true);
  await flow.event({ type: 'active' });
  assert.equal(paymentReturnNeedsConfirmation(flow.record), false);
  await flow.event({ type: 'background' });
  assert.equal(paymentReturnNeedsConfirmation(flow.record), false);
  await flow.event({ type: 'active' });
  assert.equal(paymentReturnNeedsConfirmation(flow.record), true);
  assert.strictEqual(paymentReturnEvent(flow.record, { type: 'active' }), flow.record, 'repeated foreground is inert');
});

test('departure and return before native open promise resolves are preserved, but failed open clears them', async () => {
  for (const fail of [false, true]) {
    const flow = tracking();
    const open = async () => { await flow.event({ type: 'background' }); await flow.event({ type: 'active' }); if (fail) throw Error('OS refused'); };
    const action = launchPaymentReturn(async () => {}, flow.event, open, true);
    if (fail) await assert.rejects(action, /OS refused/); else await action;
    assert.equal(paymentReturnNeedsConfirmation(flow.record), !fail);
  }
});

test('chooser cancellation never prompts even when the chooser backgrounds our Activity; ambiguous browser launch needs explicit review', async () => {
  const cancelled = tracking();
  await launchPaymentReturn(
    async () => {},
    cancelled.event,
    async () => { await cancelled.event({ type: 'background' }); await cancelled.event({ type: 'active' }); return false; },
    true,
  );
  assert.equal(cancelled.record.launch, 'failed');
  assert.equal(paymentReturnNeedsConfirmation(cancelled.record), false);
  const browser = tracking();
  await launchPaymentReturn(
    async () => {},
    browser.event,
    async () => { await browser.event({ type: 'background' }); await browser.event({ type: 'active' }); },
    false,
  );
  assert.equal(paymentReturnNeedsConfirmation(browser.record), false);
  await browser.event({ type: 'review' });
  assert.equal(paymentReturnNeedsConfirmation(browser.record), true);
});

test('durable arming and opening complete before crossing the OS boundary; persistence failure prevents launch', async () => {
  const order: string[] = [];
  await launchPaymentReturn(
    async () => { order.push('persist identity'); },
    async event => { order.push(event.type); },
    async () => { order.push('OS'); },
    true,
  );
  assert.deepEqual(order, ['persist identity', 'opening', 'OS', 'opened']);
  let opens = 0;
  await assert.rejects(launchPaymentReturn(async () => { throw Error('disk'); }, async () => {}, async () => { opens++; }, true), /disk/);
  await assert.rejects(launchPaymentReturn(async () => {}, async () => { throw Error('disk'); }, async () => { opens++; }, true), /disk/);
  assert.equal(opens, 0);
});

test('restart restores only proven departure and freezes paise, payee and each decision command on retries', async () => {
  const flow = tracking();
  await launchPaymentReturn(async () => {}, flow.event, async () => {}, true);
  await flow.event({ type: 'background' });
  const restored: PaymentReturn = JSON.parse(JSON.stringify(flow.record));
  const returned = paymentReturnEvent(restored, { type: 'active' });
  assert.equal(paymentReturnNeedsConfirmation(returned), true);
  for (const paid of [true, false]) {
    const decided = paymentReturnEvent(returned, { type: 'decision', paid });
    assert.deepEqual(Object.fromEntries(Object.keys(identity).map(key => [key, decided[key as keyof PaymentReturn]])), identity);
    assert.strictEqual(paymentReturnEvent(decided, { type: 'decision', paid: !paid }), decided, 'ambiguous retry cannot switch Yes/No');
    assert.strictEqual(paymentReturnEvent(decided, { type: 'opening' }), decided, 'cannot relaunch a decided payment');
  }
  assert.equal(paymentReturnNeedsConfirmation(paymentReturnEvent(fresh(), { type: 'active' })), false);
});
