import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { directTransfers } from '../src/accounting.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustmentToPaise, formatMoney, integer, rupeesToPaise, validateExpense } from '../src/accounting.ts';
import { isPersonalPayment } from '../src/personalBalances.ts';
import { paymentReturnNeedsConfirmation } from '../src/paymentReturn.ts';
import { find, group, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('Record payment has one section gap, with a live status slot only when feedback exists', () => {
  const app = harness('src/SettleForm.tsx', 'SettleForm', {
    isPersonalPayment, paymentReturnNeedsConfirmation, PaymentAddress: 'PaymentAddress',
    UPIAppChooser: 'UPIAppChooser', useWindowDimensions: () => ({ height: 844, fontScale: 1 }),
  });
  const props = { group: { ...group, transfers: [] }, selfId: 'self', busy: false, returnPayment: null };
  const form = app.render(props);
  const card = (child: any) => nodes(child).some(node => node.children.includes(
    'Recording a payment only updates your balance. No money will be moved.'));
  const record = (child: any) => child?.props.title === 'Record payment';
  const visible = form.children.filter(Boolean);
  assert.equal(form.props.style.gap, 12);
  assert.ok(visible.findIndex(card) >= 0);
  assert.equal(visible.findIndex(record) - visible.findIndex(card), 1);
  const archived = app.render({ ...props, group: { ...props.group, archived: true } }).children.filter(Boolean);
  assert.equal(archived.findIndex(record), visible.findIndex(record));
  const status = archived.slice(archived.findIndex(record) + 1).find((child: any) => child.type === 'ScrollView');
  assert.equal(status.props.style.at(-1).maxHeight, 44);
  assert.equal(nodes(status).find(node => node.type === 'Text')?.props.accessibilityLiveRegion, 'polite');
});

test('Record screen reminders use current incoming debt, guard eligibility and block duplicate taps', async () => {
  const debt = { sender: 'other', recipient: 'self', amount: '50000' };
  const paymentGroup = { ...group, archived: false, transfers: [debt], participants: [
    { id: 'self', name: 'Riya', user_id: 1 }, { id: 'other', name: 'Asha', user_id: 2 },
  ] };
  const env = { useMemo: (fn: () => unknown) => fn(), useUI: () => ({ ui: {}, palette: {} }), isPersonalPayment, paymentReturnNeedsConfirmation,
    PaymentAddress: 'PaymentAddress', PaymentHelpDialog: 'PaymentHelpDialog', UPIAppChooser: 'UPIAppChooser', WebPaymentQuote: 'WebPaymentQuote' };
  const calls: unknown[] = []; let finish!: () => void;
  const props = { group: paymentGroup, initial: debt, selfId: 'self', busy: false, returnPayment: null,
    onRemind: (value: unknown) => { calls.push(value); return new Promise<void>(resolve => { finish = resolve; }); } };
  const app = harness('src/SettleForm.tsx', 'SettleForm', env);
  let tree = app.render(props);
  nodes(tree).find(node => node.type === 'AmountField')!.props.onChangeText('1.00');
  tree = app.render(props);
  const remind = find(tree, 'title', 'Remind');
  assert.equal(remind.props.icon, 'notifications');
  remind.props.onPress(); remind.props.onPress();
  assert.deepEqual(calls, [debt], 'edited payment amount never changes the canonical reminder');
  tree = app.render(props);
  assert.equal(find(tree, 'title', 'Sending…').props.disabled, true);
  assert.equal(nodes(tree).find(node => node.props.title?.startsWith('Record '))!.props.disabled, true);
  finish(); await tick();
  assert.equal(find(app.render(props), 'title', 'Remind').props.disabled, false);
  for (const changes of [
    { onRemind: undefined }, { group: { ...paymentGroup, archived: true } },
    { group: { ...paymentGroup, transfers: [] } },
    { group: { ...paymentGroup, participants: paymentGroup.participants.map(p => p.id === 'other' ? { ...p, removed: true } : p) } },
    { group: { ...paymentGroup, participants: paymentGroup.participants.map(p => p.id === 'other' ? { ...p, user_id: null } : p) } },
    { initial: { ...debt, sender: 'self', recipient: 'other' }, group: { ...paymentGroup, transfers: [{ ...debt, sender: 'self', recipient: 'other' }] } },
  ]) {
    const tree = harness('src/SettleForm.tsx', 'SettleForm', env).render({ ...props, ...changes });
    assert.equal(find(tree, 'title', 'Remind'), undefined);
  }
  tree = app.render({ ...props, busy: true });
  find(tree, 'title', 'Remind').props.onPress(); assert.equal(calls.length, 1);
  tree = app.render({ ...props, onRemind: async () => { throw Error('Reconnect and sync before sending a reminder.'); } });
  find(tree, 'title', 'Remind').props.onPress(); await tick();
  tree = app.render(props);
  assert.ok(nodes(tree).some(node => node.type === 'ErrorText' && node.children.includes('Reconnect and sync before sending a reminder.')));
  assert.equal(find(tree, 'title', 'Remind').props.disabled, false);
});

test('direct breakdown uses signed expandable contributions and labels payments without inventing a bill share', () => {
  const expenses = [
    {
      id: 'lunch',
      description: 'Lunch',
      total: '1000',
      paid: { A: '1000' },
      shares: { A: '500', B: '500' },
      category: 'food',
      date: '2026-10-28',
      deleted: false,
    },
    {
      id: 'taxi',
      description: 'Taxi',
      total: '200',
      paid: { B: '200' },
      shares: { A: '200' },
      category: 'transport',
      date: '2026-10-28',
      deleted: false,
    },
  ];
  const settlements = [{ id: 'paid', sender: 'B', recipient: 'A', amount: '100', date: '2026-10-29' }];
  const group: any = {
    id: 'pair',
    version: 1,
    name: 'Trip',
    simplify_debts: false,
    participants: [
      { id: 'A', name: 'Me' },
      { id: 'B', name: 'Asha' },
    ],
    expenses,
    settlements,
    balances: { A: '200', B: '-200' },
    transfers: directTransfers(expenses as any, settlements),
    activity: [],
  };
  const value = explainTransfer(group, group, 'A', group.transfers[0]);
  const app = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', {
    categoryIcon,
    expenseCategory,
    useUI: () => ({ ui: {}, palette: {} }),
  });
  const tree = app.render({ value, selfId: 'A' });
  assert.ok(nodes(tree).some((node) => node.children.includes('Asha owes you')));
  assert.ok(nodes(tree).some((node) => node.children.includes(formatMoney('200'))));
  const rows = nodes(tree).filter((node) => typeof node.type === 'function' && node.type.name === 'InlineDetails');
  assert.deepEqual(
    rows.map((row) => row.props.amount),
    ['500', '-200', '-100'],
  );
  assert.equal(rows[0].props.icon, categoryIcon('food'));
  assert.equal(rows[2].props.title, 'Recorded payment');
  assert.ok(!nodes(rows[2]).some((node) => node.children.includes('Your share: ')));
  assert.ok(
    !nodes(rows[1]).some((node) => node.children.some((value) => typeof value === 'string' && value.includes('for this bill'))),
  );
  assert.ok(nodes(rows[2]).some((node) => node.children.includes('Reduces this payment by ₹1.00')));
  const disclosure = harness('src/BalanceExplanationDialog.tsx', 'InlineDetails', { useUI: () => ({ ui: {}, palette: {} }) });
  let row = disclosure.render({ ...rows[1].props, children: rows[1].children });
  assert.ok(nodes(row).some((node) => node.children.includes('−')));
  assert.ok(!nodes(row).some((node) => node.children.includes('Your share') && node.children.includes('₹2.00')));
  find(row, 'accessibilityRole', 'button').props.onPress();
  row = disclosure.render({ ...rows[1].props, children: rows[1].children });
  assert.equal(find(row, 'accessibilityRole', 'button').props.accessibilityState.expanded, true);
  assert.ok(nodes(row).some((node) => node.children.includes('Your share') && node.children.includes('₹2.00')));
});

test('rejected attachments explain recovery and suppress a futile retry after reopening', async () => {
  for (const rejection of [undefined, 'Animated images cannot be attached. Save a still image.']) {
    const saved = { id: 'file', path: '/groups/g/expenses/e/attachments', file: { name: 'IMG_1340.jpeg' }, rejection };
    const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
      accountOwner: () => 'owner', pendingMediaUpload: async () => saved,
      request: async () => ({ attachments: [], can_modify: true }),
    });
    const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
    app.render(props); app.commit(); await tick(); const tree = app.render(props);
    const message = nodes(tree).flatMap(node => node.children).filter(value => typeof value === 'string').join(' ');
    assert.match(message, /saved on this device/);
    assert.ok(find(tree, 'title', 'Remove file'));
    assert.equal(!!find(tree, 'title', 'Retry upload'), !rejection);
    assert.match(message, rejection ? /still image.*Remove it to choose another file/ : /Retry when online/);
    app.unmount();
  }
});
