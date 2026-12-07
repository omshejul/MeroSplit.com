import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { launchPaymentReturn, paymentReturnEvent, paymentReturnNeedsConfirmation, PaymentReturnReviewError } from '../src/paymentReturn.ts';
import type { PaymentReturn, PaymentReturnEvent } from '../src/paymentReturn.ts';
import { buildUPIUrl, openUPIPayment } from '../src/upi.ts';
import { identity, fresh, tracking } from './paymentReturnTestHelpers.ts';

const quote = {
  id: identity.attemptId,
  amount: identity.amount,
  recipient: identity.payeeName,
  vpa: identity.vpa,
  currency: 'INR',
  note: 'Synthetic only',
  bank_verified: false as const,
  direct_launch_supported: true,
  expires_at: '2099-01-01T00:00:00Z',
  group_version: 1,
};

// Exercise actual production callsites with the OS/API boundaries replaced. No
// React renderer, payment app, network, or copied implementation is involved.
const source = readFileSync(new URL('../src/SettleForm.tsx', import.meta.url), 'utf8');

const file = ts.createSourceFile('SettleForm.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const returnHook = readFileSync(new URL('../src/useSettleReturn.ts', import.meta.url), 'utf8');

const returnFile = ts.createSourceFile('useSettleReturn.ts', returnHook, ts.ScriptTarget.Latest, true);

function productionFunction(name: string, context: Record<string, unknown>) {
  let found: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node; ts.forEachChild(node, visit); }
  const sourceFile = ['persistReturn', 'transitionReturn', 'resolveReturn'].includes(name) ? returnFile : file;
  visit(sourceFile); assert.ok(found, `${name} production callsite exists`);
  const javascript = ts.transpileModule(found.getText(sourceFile), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return Function(...Object.keys(context), `${javascript}; return ${name};`)(...Object.values(context));
}

test('production native handoff persists frozen quote before bound Linking and captures early lifecycle return', async () => {
  const flow = tracking(), calls: string[] = [];
  const Linking = {
    marker: true,
    async openURL(url: string) {
      assert.equal(this.marker, true);
      assert.match(url, /^gpay:\/\/upi\/pay\?/);
      calls.push('OS');
      await flow.event({ type: 'background' });
      await flow.event({ type: 'active' });
    },
  };
  const handoff = productionFunction('handoff', {
    onPrepareUPI: async () => quote,
    mounted: { current: true },
    buildUPIUrl,
    Platform: { OS: 'ios' },
    setWebQuote: () => assert.fail('not web'),
    launchPaymentReturn,
    armReturn: async (payment: unknown, actualQuote: unknown) => { assert.equal(actualQuote, quote); calls.push('persist'); },
    transitionReturn: flow.event,
    openUPIPayment,
    Linking,
  });
  await handoff({ sender: 'self', recipient: 'payee', amount: '334' }, { name: identity.payeeName, vpa: identity.vpa }, { id: 'google-pay' });
  assert.deepEqual(calls, ['persist', 'OS']);
  assert.equal(paymentReturnNeedsConfirmation(flow.record), true);
  await assert.rejects(
    handoff({ sender: 'self', recipient: 'payee', amount: '335' }, { name: identity.payeeName, vpa: identity.vpa }, { id: 'google-pay' }),
    /changed/,
  );
  assert.equal(calls.length, 2, 'mismatched quote cannot arm or open');
});

test('production Android native chooser cancellation flows through UPI helper and suppresses the return question', async () => {
  for (const selected of [false, true]) {
    const flow = tracking();
    const handoff = productionFunction('handoff', {
      onPrepareUPI: async () => quote,
      mounted: { current: true },
      buildUPIUrl,
      Platform: { OS: 'android' },
      setWebQuote: () => {},
      launchPaymentReturn,
      armReturn: async () => {},
      transitionReturn: flow.event,
      openUPIPayment,
      Linking: { openURL: () => assert.fail('Android must use selection-aware adapter') },
      openAndroidUPIChooser: async (url: string) => {
        assert.match(url, /^upi:\/\/pay\?/);
        await flow.event({ type: 'background' });
        await flow.event({ type: 'active' });
        return selected;
      },
    });
    await handoff({ sender: 'self', recipient: 'payee', amount: '334' }, { name: identity.payeeName, vpa: identity.vpa }, { id: 'upi' });
    assert.equal(paymentReturnNeedsConfirmation(flow.record), selected);
  }
});

test('leaving the production screen during durable arm prevents the OS handoff', async () => {
  const flow = tracking(), mounted = { current: true };
  const handoff = productionFunction('handoff', {
    onPrepareUPI: async () => quote,
    mounted,
    buildUPIUrl,
    Platform: { OS: 'ios' },
    setWebQuote: () => {},
    launchPaymentReturn,
    armReturn: async () => { mounted.current = false; },
    transitionReturn: flow.event,
    openUPIPayment,
    Linking: { openURL: () => assert.fail('screen/account left before launch') },
  });
  await assert.rejects(
    handoff({ sender: 'self', recipient: 'payee', amount: '334' }, { name: identity.payeeName, vpa: identity.vpa }, { id: 'google-pay' }),
    /Open this payment again/,
  );
  assert.equal(flow.record.launch, 'failed');
  assert.equal(paymentReturnNeedsConfirmation(flow.record), false);
});

test('production review persists before a decision is accepted and the decision persists before resolution', async () => {
  const returnRef = { current: paymentReturnEvent(fresh(), { type: 'opening' }) };
  const returnWrites = { current: Promise.resolve() };
  const mounted = { current: true };
  const lock = { current: false };
  const persisted: PaymentReturn[] = [];
  const sent: PaymentReturn[] = [];
  const persistReturn = productionFunction('persistReturn', {
    returnRef, returnWrites, mounted, setReturnRecord: () => {},
    returnChange: { current: async (record: PaymentReturn) => { persisted.push(record); } },
  });
  const transitionReturn = productionFunction('transitionReturn', { returnRef, paymentReturnEvent, persistReturn });
  const resolveReturn = productionFunction('resolveReturn', {
    lock, busy: false, returnRef, returnWrites, mounted, paymentReturnNeedsConfirmation, transitionReturn,
    setSaving: () => {}, setAnswering: () => {}, setReturnError: () => {}, setReturnReview: () => {}, PaymentReturnReviewError,
    onResolveReturn: async (record: PaymentReturn) => {
      assert.equal(persisted.at(-1), record);
      sent.push(record);
    },
  });
  await resolveReturn(true);
  assert.equal(persisted.length, 0);
  assert.equal(sent.length, 0);
  const review = productionFunction('reviewWebPayment', {
    webQuote: { quote }, lock, busy: false, mounted, setSaving: () => {}, setError: () => {}, transitionReturn,
  });
  await review();
  assert.deepEqual(persisted.map(record => [record.reviewRequested, record.decision]), [[true, null]]);
  assert.equal(sent.length, 0);
  await resolveReturn(true);
  assert.deepEqual(persisted.map(record => [record.reviewRequested, record.decision]), [[true, null], [true, 'paid']]);
  assert.deepEqual(sent, [persisted[1]]);
});

test('production Yes is single-flight; uncertain retry preserves one frozen payload and cannot become No', async () => {
  const record = paymentReturnEvent(fresh(), { type: 'review' });
  const returnRef = { current: record }, lock = { current: false }, errors: string[] = [], sent: PaymentReturn[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let first = true;
  const resolveReturn = productionFunction('resolveReturn', {
    lock,
    busy: false,
    returnRef,
    paymentReturnNeedsConfirmation,
    setSaving: () => {},
    setReturnError: (value: string) => errors.push(value),
    setReturnReview: () => {},
    mounted: { current: true },
    PaymentReturnReviewError,
    setAnswering: () => {},
    transitionReturn: async (event: PaymentReturnEvent) => { returnRef.current = paymentReturnEvent(returnRef.current, event); },
    returnWrites: { current: Promise.resolve() },
    onResolveReturn: async (frozen: PaymentReturn, paid: boolean) => {
      assert.equal(paid, true);
      sent.push(structuredClone(frozen));
      if (first) { first = false; await gate; throw Error('response lost'); }
    },
  });
  const firstPress = resolveReturn(true);
  await Promise.resolve();
  await resolveReturn(true);
  release();
  await firstPress;
  assert.equal(sent.length, 1);
  assert.equal(errors.at(-1), 'Could not confirm the update. Try again.');
  await resolveReturn(false);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], sent[0]);
  assert.equal(sent[1].decision, 'paid');
});

test('in-app multiple-app selection does not prepare or arm until a choice is made', async () => {
  let chooser: unknown;
  const pay = productionFunction('pay', {
    lock: { current: false },
    busy: false,
    group: { archived: false },
    setSaving: () => {},
    setSavingAction: () => {},
    setError: () => {},
    setNotice: () => {},
    chooser: null,
    sender: 'self',
    recipient: 'other',
    amount: '3.34',
    rupeesToPaise: () => '334',
    selfId: 'self',
    validateUPIPayment: () => ({ vpa: identity.vpa, name: identity.payeeName }),
    Platform: { OS: 'ios' },
    availableUPIApps: async () => [{ id: 'phonepe' }, { id: 'google-pay' }],
    Linking: { canOpenURL: async () => true },
    mounted: { current: true },
    handoff: () => assert.fail('chooser has not selected an app'),
    setChooser: (next: unknown) => { chooser = next; },
  });
  await pay();
  assert.ok(chooser);
});

test('production web preparation durably arms before rendering a clickable handoff', async () => {
  const order: string[] = [];
  const handoff = productionFunction('handoff', {
    onPrepareUPI: async () => quote,
    mounted: { current: true },
    buildUPIUrl,
    Platform: { OS: 'web' },
    setPeopleOpen: () => {},
    armReturn: async () => { order.push('arm durable'); },
    transitionReturn: async (event: PaymentReturnEvent) => { order.push(event.type + ' durable'); },
    setWebQuote: () => { order.push('render button'); },
  });
  await handoff({ sender: 'self', recipient: 'payee', amount: '334' }, { name: identity.payeeName, vpa: identity.vpa });
  assert.deepEqual(order, ['arm durable', 'opening durable', 'render button']);
});

test('production web button invokes bound URL opener in the original gesture before a promise tick', async () => {
  const order: string[] = [];
  const frozen = paymentReturnEvent(fresh(), { type: 'opening' });
  const openWebPayment = productionFunction('openWebPayment', {
    webQuote: { quote, target: { name: identity.payeeName, vpa: identity.vpa } },
    lock: { current: false },
    busy: false,
    returnRef: { current: frozen },
    setSaving: () => {},
    setSavingAction: () => {},
    setError: () => {},
    openUPIPayment,
    Linking: {
      bound: true,
      async openURL(this: { bound: boolean }, url: string) { assert.equal(this.bound, true); assert.match(url, /^upi:\/\/pay\?/); order.push('open URL'); },
    },
    transitionReturn: async (event: PaymentReturnEvent) => { order.push(event.type); },
    mounted: { current: true },
    setWebQuote: () => {},
  });
  queueMicrotask(() => order.push('promise tick'));
  openWebPayment();
  assert.deepEqual(order, ['open URL']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ['open URL', 'promise tick', 'opened']);
});

test('web prearmed reminder survives reload for explicit review without pretending a handoff happened', () => {
  const prepared = paymentReturnEvent(fresh(), { type: 'opening' });
  const restored: PaymentReturn = JSON.parse(JSON.stringify(prepared));
  const active = paymentReturnEvent(restored, { type: 'active' });
  assert.equal(paymentReturnNeedsConfirmation(active), false);
  const reviewed = paymentReturnEvent(active, { type: 'review' });
  assert.equal(paymentReturnNeedsConfirmation(reviewed), true);
  assert.equal(reviewed.handoffConfirmed, false); assert.equal(reviewed.leftApp, false);
  assert.deepEqual(paymentReturnEvent(reviewed, { type: 'decision', paid: true }).yesCommandId, identity.yesCommandId);
});
