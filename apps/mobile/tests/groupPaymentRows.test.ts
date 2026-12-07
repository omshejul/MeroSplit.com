import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseBalanceChange, formatMoney } from '../src/accounting.ts';
import { elements, group, production, text } from './groupRowsFixtures.ts';

test('accepted payment is a compact, single-line sentence with an unboxed icon and the same details action', () => {
  const render = production('PaymentRow');
  const payment = { id: 'record', sender: 'self', recipient: 'other', amount: '334', method: 'manual_record', date: null };
  const opened: unknown[] = [];
  const base = { group, selfId: 'self', busy: false, onPayment: (value: unknown) => opened.push(value), payment };
  assert.equal(render({ ...base, accepted: { settlements: [] } }), null);
  const tree = render({ ...base, accepted: { settlements: [payment] } });
  assert.equal(tree.type, 'LogRow'); assert.equal(tree.props.date, null); assert.equal(tree.props.trailing, undefined);
  assert.equal(tree.props.label, `Payment, You paid Noor, ${formatMoney('334')}, Date unavailable`);
  const nodes = elements(tree), sentence = nodes.find(node => node.type === 'Text')!;
  assert.equal(text(sentence), `You paid Noor ${formatMoney('334')}`);
  assert.equal(tree.props.leading.type, 'TransactionIcon'); assert.equal(tree.props.leading.props.name, 'payment');
  assert.ok(!nodes.some(node => ['IconBadge', 'AmountText'].includes(String(node.type))));
  assert.equal(sentence.props.numberOfLines, 1);
  assert.equal(sentence.props.ellipsizeMode, 'tail');
  tree.props.onPress(); assert.equal(opened[0], payment);
  assert.equal(render({ ...base, busy: true, accepted: { settlements: [payment] } }).props.busy, true);
});

test('compact payments retain exact confirmation and reversal truth in text and their accessible label', () => {
  const render = production('PaymentRow');
  for (const [method, reversed, status] of [
    ['manual_record', false, ''],
    ['recipient_confirmed', false, 'Recipient confirmed'],
    ['manual_then_confirmed', false, 'Recipient confirmed'],
    ['recipient_confirmed', true, 'Record reversed'],
  ] as const) {
    const payment = { id: 'record', sender: 'other', recipient: 'self', amount: '334', method, reversed, date: '2026-10-18' };
    const tree = render({ group, selfId: 'self', busy: false, payment, accepted: { settlements: [], transactions: [{ kind: 'payment', payment }] } });
    assert.ok(text(tree).includes(`Noor paid you ${formatMoney('334')}`));
    if (status) { assert.ok(text(tree).includes(status)); assert.ok(tree.props.label.includes(status)); }
    assert.ok(!`${text(tree)} ${tree.props.label}`.includes('Receipt unconfirmed'));
    assert.ok(tree.props.label.includes('18 Oct 2026')); assert.equal(tree.props.date, '2026-10-18');
    assert.equal(tree.props.leading.type, 'TransactionIcon'); assert.equal(tree.props.leading.props.name, reversed ? 'refresh' : 'payment');
    assert.ok(!elements(tree).some(node => node.type === 'RecordAttribution'));
    assert.ok(!/bank verified|bank confirmed|refunded/i.test(text(tree)));
  }
});

test('long names and exact large payment amounts remain in the same unconstrained text flow', () => {
  const render = production('PaymentRow');
  const name = 'Alexandra Examplewithaverylongfamilyname',
    amount = '1234567890123456789012345678901234567890';
  const payment = { id: 'long-record', sender: 'other', recipient: 'self', amount, date: null };
  const tree = render({
    group: { ...group, participants: [{ id: 'other', name }, { id: 'same-first-name', name: 'Alexandra Jones' }] },
    selfId: 'self',
    busy: false,
    payment,
    accepted: { settlements: [payment] },
  });
  const sentence = elements(tree).find((node) => node.type === 'Text')!;
  assert.ok(text(sentence).includes(`${name} paid you ${formatMoney(amount)}`));
  assert.ok(tree.props.label.includes(name));
  assert.ok(tree.props.label.includes(formatMoney(amount)));
  const styles = Object.assign({}, ...sentence.props.style.filter(Boolean));
  assert.equal(styles.flex, 1);
  assert.equal(styles.minWidth, 0);
  assert.equal(styles.fontWeight, '400');
  assert.equal(sentence.props.allowFontScaling, undefined);
});

test('virtualized timeline and legacy bill/payment lists preserve server order', () => {
  const render = production('GroupScreen');
  const bill = { id: 'bill', description: 'Lunch', date: '2026-10-18' };
  const first = { id: 'first', sender: 'self', recipient: 'other', amount: '334' };
  const second = { ...first, id: 'second', reversed: true };
  const value = {
    ...group,
    read_mode: 'summary',
    expenses: [bill],
    settlements: [first, second],
    transfers: [],
    transactions: [
      { kind: 'bill', bill },
      { kind: 'payment', payment: first },
      { kind: 'payment', payment: second },
    ],
  };
  const props = { group: value, accepted: value, selfId: 'self', pending: [], busy: true, onPayment() {}, onExpense() {} };
  const list = elements(render(props)).find((node) => node.type === 'FlatList')!;
  assert.deepEqual(
    list.props.data.map((row: any) => row.bill?.id ?? row.payment.id),
    ['bill', 'first', 'second'],
  );
  const rows = list.props.data.map((item: any, index: number) => list.props.renderItem({ item, index }).children[0].children[0]);
  assert.ok(rows.every((row: any) => row.props.busy));
  assert.ok(
    rows
      .filter((row: any) => row.type === 'PaymentRow')
      .every((row: any) => row.props.accepted === value && row.props.onPayment === props.onPayment),
  );
  const fallback = { ...value, read_mode: 'summary', transactions: undefined };
  const history = render({ ...props, group: fallback, accepted: fallback });
  assert.deepEqual(
    elements(history)
      .find((node) => node.type === 'FlatList')!
      .props.data.map((row: any) => row.bill.id),
    ['bill'],
  );
  const payments = elements(history).find((node) => node.type === 'LegacyPayments')!;
  assert.equal(payments.props.group, fallback);
  assert.ok(elements(history).some((node) => node.type === 'DetailDialog' && node.props.title === 'Payment records'));
  assert.ok(!elements(history).some((node) => node.type === 'HistoryPages'));
});
