import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPending } from '../src/ledger.ts';
import type { Command, Group } from '../src/types.ts';
import { billRow, elements, group, production } from './groupRowsFixtures.ts';

test('complete offline caches keep every payment in the dated bill timeline and preserve detail actions', () => {
  const bill = billRow({ id: 'newer', date: '2026-10-28' }),
    old = billRow({ id: 'older', date: '2026-10-25' });
  const payment = { id: 'received', sender: 'other', recipient: 'self', amount: '500', date: '2026-10-27', reversed: true };
  const betweenOthers = {
    ...payment,
    id: 'other-members',
    sender: 'other',
    recipient: 'third',
    date: '2026-10-26',
    reversed: false,
  };
  const value = { ...group, name: 'Trip', expenses: [old, bill], settlements: [payment, betweenOthers], transfers: [] };
  const open: unknown[] = [];
  for (const is_direct of [false, true]) {
    const full = { ...value, is_direct };
    const tree = production('GroupScreen')({
      group: full,
      accepted: full,
      selfId: 'self',
      pending: [],
      busy: false,
      online: false,
      onPayment: (row: unknown) => open.push(row),
    });
    const nodes = elements(tree),
      list = nodes.find((node) => node.type === 'FlatList')!;
    assert.deepEqual(
      list.props.data.map((row: any) => row.bill?.id ?? row.payment.id),
      ['newer', 'received', 'other-members', 'older'],
    );
    assert.ok(!nodes.some((node) => node.type === 'DetailDialog' && node.props.title === 'Payment records'));
    const row = list.props.renderItem({ item: list.props.data[1] }).children[0].children[0];
    assert.equal(row.type, 'PaymentRow');
    elements(production('PaymentRow')(row.props))
      .find((node) => node.type === 'LogRow')!
      .props.onPress();
  }
  assert.deepEqual(open, [payment, payment]);
});

test('offline search uses downloaded bill descriptions and notes and excludes payments like server search', () => {
  let cursor = 0;
  const states: any[] = [];
  const render = production('GroupScreen', {
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [
        states[i],
        (value: any) => {
          states[i] = value;
        },
      ];
    },
  });
  const bill = billRow({ notes: 'airport pickup' });
  const value = {
    ...group,
    expenses: [bill],
    settlements: Array.from({ length: 5 }, (_, i) => ({
      id: String(i),
      sender: 'other',
      recipient: 'self',
      amount: '100',
      date: '2026-10-17',
    })),
    transfers: [],
  };
  const view = () => {
    cursor = 0;
    return elements(render({ group: value, accepted: value, pending: [], selfId: 'self', busy: false, online: false }));
  };
  view()
    .find((node) => node.props.accessibilityLabel === 'Search bills')!
    .props.onPress();
  for (const [query, ids] of [
    ['pickup', ['bill']],
    ['Lunch', ['bill']],
    ['nothing', []],
    ['', ['bill', '4', '3', '2', '1', '0']],
  ] as const) {
    view()
      .find((node) => node.type === 'BillSearch')!
      .props.onChange(query);
    const tree = view();
    assert.ok(tree.some((node) => node.type === 'BillSearch'));
    assert.deepEqual(
      tree.find((node) => node.type === 'FlatList')!.props.data.map((row: any) => row.bill?.id ?? row.payment.id),
      ids,
    );
  }
});

test('payment-only complete caches render payment rows without a separate dialog', () => {
  const payment = { id: 'received', sender: 'other', recipient: 'self', amount: '500', date: null };
  const value = { ...group, expenses: [], settlements: [payment], transfers: [] };
  const nodes = elements(production('GroupScreen')({ group: value, accepted: value, selfId: 'self', pending: [], busy: false, online: false }));
  assert.deepEqual(nodes.find(node => node.type === 'FlatList')!.props.data.map((row: any) => row.kind), ['payment']);
  assert.ok(!nodes.some(node => node.type === 'DetailDialog'));
});

test('actual GroupScreen transaction rows expose offline new/edit bills and their detail callback', () => {
  const bill = {
    ...billRow({ id: 'accepted', total: '1000', paid: { self: '1000' }, shares: { self: '500', other: '500' } }),
    category: 'other',
    notes: '',
    split: { mode: 'equal' as const, values: { self: '1', other: '1' } },
  };
  const accepted: Group = {
    ...group,
    name: 'Trip',
    version: 1,
    read_mode: 'summary',
    expenses: [bill],
    settlements: [],
    balances: { self: '500', other: '-500' },
    transfers: [{ sender: 'other', recipient: 'self', amount: '500' }],
    activity: [],
    transactions: [{ kind: 'bill', date: bill.date, bill }],
    history: { transactions: { next_cursor: 'older' } },
  };
  const pending: Command[] = [
    {
      command_id: 'edit',
      group_id: 'g',
      base_version: 1,
      state: 'pending',
      error: null,
      method: 'PUT',
      path: '/groups/g/expenses/accepted',
      body: { ...bill, description: 'Saved accepted edit' },
    },
    {
      command_id: 'photo',
      group_id: 'g',
      base_version: 1,
      state: 'pending',
      error: null,
      method: 'POST',
      path: '/groups/g/expenses',
      body: { ...bill, id: 'photo', date: '2026-10-27', description: 'Saved photo bill' },
    },
  ];
  const projected = previewPending(accepted, pending),
    opened: string[] = [];
  const tree = production('GroupScreen')({
    group: projected,
    accepted,
    pending,
    selfId: 'self',
    busy: false,
    online: false,
    onExpense: (bill: any) => opened.push(bill.id),
  });
  const list = elements(tree).find((node) => node.type === 'FlatList')!;
  assert.deepEqual(
    list.props.data.map((row: any) => row.bill.id),
    ['photo', 'accepted'],
  );
  assert.equal(list.props.data[1].bill.description, 'Saved accepted edit');
  assert.deepEqual(list.props.data.map(list.props.keyExtractor), ['bill:photo', 'bill:accepted']);
  const row = list.props.renderItem({ item: list.props.data[0] }).children[0].children[0];
  assert.equal(row.props.group, projected);
  const rendered = production('BillTimelineRow')(row.props);
  elements(rendered)
    .find((node) => node.type === 'LogRow')!
    .props.onPress();
  assert.deepEqual(opened, ['photo'], 'the newly saved bill reaches the existing detail callback offline');
  assert.equal(elements(tree).find((node) => node.type === 'PersonalTransferRow')!.props.disabled, true);
  assert.deepEqual(projected.history, accepted.history);
});
