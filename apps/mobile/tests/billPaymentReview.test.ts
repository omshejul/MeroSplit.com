import test from 'node:test';
import assert from 'node:assert/strict';
import { isPersonalPayment } from '../src/personalBalances.ts';
import { paymentReturnNeedsConfirmation } from '../src/paymentReturn.ts';
import { find, group, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('a pending automatic payment review leaves amount, people and Record usable without a spinner', async () => {
  let finishReview!: () => void,
    finishSave!: () => void,
    saves = 0;
  const env = {
    useMemo: (fn: () => unknown) => fn(),
    useUI: () => ({ ui: {}, palette: {} }),
    isPersonalPayment,
    paymentReturnNeedsConfirmation,
    addSettlement: () => {},
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    PaymentAddress: 'PaymentAddress',
    PaymentHelpDialog: 'PaymentHelpDialog',
    UPIAppChooser: 'UPIAppChooser',
    WebPaymentQuote: 'WebPaymentQuote',
  };
  const app = harness('src/SettleForm.tsx', 'SettleForm', env);
  const props = {
    group: { ...group, transfers: [], balances: { self: '20000', other: '-20000' } },
    selfId: 'self',
    busy: false,
    initial: { sender: 'other', recipient: 'self', amount: '20000' },
    onReviewAttempt: () => new Promise<void>((resolve) => (finishReview = resolve)),
    onSave: () => {
      saves++;
      return new Promise<void>((resolve) => (finishSave = resolve));
    },
  };
  app.render(props);
  app.commit();
  let tree = app.render(props);
  assert.equal(nodes(tree).find((n) => n.type === 'AmountField')!.props.editable, true);
  assert.equal(nodes(tree).find((n) => n.type === 'DetailDialog')!.props.busy, false);
  const record = nodes(tree).find((n) => n.props.title?.startsWith('Record '))!;
  assert.equal(record.props.disabled, false);
  assert.ok(!nodes(tree).some((n) => n.type === 'LoadingSpinner'));
  record.props.onPress();
  const confirmation = nodes(app.render(props)).find((node) => node.type === 'ConfirmDialog')!;
  assert.equal(confirmation.props.action, 'Record payment');
  confirmation.props.onConfirm();
  confirmation.props.onConfirm();
  assert.equal(saves, 1);
  tree = app.render(props);
  assert.ok(find(tree, 'title', 'Recording…').props.disabled);
  finishSave();
  await tick();
  tree = app.render(props);
  assert.equal(nodes(tree).find((n) => n.type === 'AmountField')!.props.editable, true);
  finishReview();
  await tick();
  app.unmount();
});

test('background payment review failure is quiet and leaves manual recording available', async () => {
  const app = harness('src/SettleForm.tsx', 'SettleForm', {
    useMemo: (fn: () => unknown) => fn(), useUI: () => ({ ui: {}, palette: {} }), isPersonalPayment, paymentReturnNeedsConfirmation,
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    PaymentAddress: 'PaymentAddress', PaymentHelpDialog: 'PaymentHelpDialog', UPIAppChooser: 'UPIAppChooser', WebPaymentQuote: 'WebPaymentQuote',
  });
  const props = { group: { ...group, transfers: [] }, selfId: 'self', busy: false,
    initial: { sender: 'other', recipient: 'self', amount: '20000' }, onReviewAttempt: async () => { throw Error('Offline'); } };
  app.render(props); app.commit(); await tick(); const tree = app.render(props);
  assert.equal(nodes(tree).find(n => n.props.title?.startsWith('Record '))!.props.disabled, false);
  assert.ok(!nodes(tree).some(n => n.type === 'LoadingSpinner' || n.type === 'ErrorText'));
  app.unmount();
});

test('Appearance keeps its divider when ProfileSettings continues into the Me list', () => {
  const app = harness('src/ProfileSettings.tsx', 'ProfileSettings', {
    AppIconSettings: 'AppIconSettings', colorFamilies: [{ value: 'orchid', label: 'Orchid' }], isDarkOnly: () => false,
    useUI: () => ({ ui: {}, appearance: 'system', colorFamily: 'orchid', currency: 'INR' }),
  });
  const tree = app.render({ name: 'Asha', vpa: '', busy: false, onSaveName() {}, onSaveUPI() {}, onAppearance() {}, onColorFamily() {}, onCurrency() {} });
  assert.equal(nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Appearance')!.props.divider, true);
});
