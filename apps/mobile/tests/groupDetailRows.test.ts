import test from 'node:test';
import assert from 'node:assert/strict';
import { elements, group, production, text, type Element } from './groupRowsFixtures.ts';

test('saved bill details expose one guarded reversal action and retain reversed originals', () => {
  const render = production('BillDetail'),
    reversed: string[] = [];
  const expense = {
    id: 'bill',
    version: 1,
    description: 'Lunch',
    total: '1001',
    paid: { self: '1001' },
    shares: { self: '501', other: '500' },
    split: { mode: 'equal', values: { self: '1', other: '1' } },
    date: '2026-10-18',
    deleted: false,
  };
  const base = {
    expense,
    group: { ...group, expenses: [expense] },
    selfId: 'self',
    busy: false,
    canEdit: true,
    onEdit() {},
    onReverse: () => reversed.push(expense.id),
  };
  const buttons = (tree: Element) => elements(tree).filter((node) => node.type === 'Button');
  const tree = render(base),
    actions = buttons(tree);
  assert.deepEqual(
    actions.map((node) => node.props.title),
    ['Edit bill', 'Reverse bill'],
  );
  actions.find((node) => node.props.title === 'Reverse bill')!.props.onPress();
  assert.deepEqual(reversed, ['bill']);
  for (const guard of [{ busy: true }, { canEdit: false }]) {
    assert.ok(buttons(render({ ...base, ...guard })).every((node) => node.props.disabled));
  }
  const retained = render({ ...base, expense: { ...expense, deleted: true } });
  assert.equal(buttons(retained).length, 0);
  assert.ok(text(retained).includes('The original and its reversal are kept in history.'));
  assert.equal(elements(retained).find((node) => node.type === 'RecordSummary')!.props.amount, '1001');
  assert.ok(elements(retained).some((node) => node.type === 'AmountText' && node.props.amount === '1001'));
});

test('settled presentation uses the shared empty state when there are no personal transfers', () => {
  const render = production('GroupScreen');
  const value = { ...group, balances: { self: '0', other: '0' }, expenses: [], settlements: [], transfers: [], activity: [] };
  const base = { group: value, accepted: value, selfId: 'self', pending: [], busy: false };
  assert.ok(elements(render(base)).some(node => node.type === 'Text' && text(node) === '🎉 All settled'));
  for (const props of [
    { pending: [{ state: 'pending' }] },
    { accepted: { ...value, balances: {} } },
    { accepted: { ...value, balances: { self: '100' } } },
    { pending: [{ state: 'pending' }], accepted: { ...value, balances: { self: '100' } } },
  ]) {
    const tree = render({ ...base, ...props });
    assert.ok(!text(tree).includes('🎉')); assert.ok(text(tree).includes('All settled'));
  }
  assert.ok(!text(render({ ...base, group: { ...value, transfers: [{ sender: 'self', recipient: 'other', amount: '100' }] } })).includes('All settled'));
});

test('detail attribution is short, truthful about missing actors and absent from compact rows', () => {
  const render = production('RecordAttribution');
  assert.equal(text(render({ action: 'Added', name: 'Recorder' })), 'Added by Recorder');
  assert.equal(text(render({ action: 'Reversed', name: null })), 'Reversed by unknown');
  const payment = {
    id: 'p',
    sender: 'self',
    recipient: 'other',
    amount: '100',
    reversed: true,
    recorded_by_name: 'Actual recorder',
    reversal: { actor_name: 'Actual reverser' },
  };
  const tree = production('PaymentDetail')({ payment, group, selfId: 'self', busy: false, canReverse: true });
  assert.deepEqual(
    elements(tree)
      .filter((node) => node.type === 'RecordAttribution')
      .map((node) => [node.props.action, node.props.name]),
    [
      ['Marked paid', 'Actual recorder'],
      ['Reversed', 'Actual reverser'],
    ],
  );
  const bill = {
    id: 'b',
    description: 'Lunch',
    total: '100',
    paid: { self: '100' },
    shares: { self: '100' },
    split: { mode: 'equal', values: { self: '1' } },
    deleted: true,
    added_by: 'Actual creator',
    reversal: { actor_name: 'Another reverser' },
  };
  const detail = production('BillDetail')({
    expense: bill,
    group: { ...group, expenses: [bill] },
    selfId: 'self',
    busy: false,
    canEdit: true,
  });
  assert.deepEqual(
    elements(detail)
      .filter((node) => node.type === 'RecordAttribution')
      .map((node) => [node.props.action, node.props.name]),
    [
      ['Added', 'Actual creator'],
      ['Reversed', 'Another reverser'],
    ],
  );
});

test('manual payment details omit an unconfirmed label and dangling separator', () => {
  const payment = { id: 'record', sender: 'self', recipient: 'other', amount: '334', method: 'manual_record', date: null };
  const tree = production('PaymentDetail')({ payment, group: { ...group, name: 'Trip' }, selfId: 'self', busy: false, canReverse: true });
  const caption = elements(tree).find(node => node.type === 'Text')!;
  assert.equal(text(caption), 'Trip · Date unavailable');
});
