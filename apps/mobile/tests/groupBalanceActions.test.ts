import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow, elements, group, production, text, type Element } from './groupRowsFixtures.ts';

test('balance rows have one Settle action', () => {
  const render = production('PersonalTransferRow');
  const linked = {
    ...group,
    participants: [
      { id: 'self', name: 'You', user_id: 1 },
      { id: 'other', name: 'Noor', user_id: 2, payment_profile: { vpa: 'noor@example' } },
    ],
  };
  for (const outgoing of [false, true]) {
    const transfer = { sender: outgoing ? 'self' : 'other', recipient: outgoing ? 'other' : 'self', amount: '50000' };
    let opened = false;
    const tree = render({
      transfer,
      group: linked,
      selfId: 'self',
      disabled: false,
      onSettle: (value: unknown) => {
        assert.equal(value, transfer);
        opened = true;
      },
      onExplain() {},
    });
    const buttons = elements(tree).filter((node) => node.type === 'Button' && node.props.title);
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].props.title, 'Settle');
    buttons[0].props.onPress();
    assert.equal(opened, true);
  }
});

test('balance explanation and Settle remain independent siblings with unchanged payment guards', () => {
  const render = production('PersonalTransferRow'),
    transfer = { sender: 'other', recipient: 'self', amount: '501' };
  let explanations = 0,
    records = 0;
  const props = {
    transfer,
    group,
    selfId: 'self',
    disabled: false,
    onSettle: (row: unknown) => {
      assert.equal(row, transfer);
      records++;
    },
    onExplain: (row: unknown, focus: unknown) => {
      assert.equal(row, transfer);
      assert.equal(typeof focus, 'function');
      explanations++;
    },
  };
  const tree = render(props);
  assert.deepEqual(tree.props.insetSurface, { innerRadius: 22, inset: 10 });
  const direct = tree.children.flat(Infinity).filter(Boolean) as Element[];
  assert.equal(direct.length, 2);
  assert.equal(direct[1].props.title, 'Settle');
  assert.equal(direct[1].props.style.height, 44);
  const copy = elements(direct[0]).find((node) => node.type === 'View')!;
  const copyStyle = Object.assign({}, ...copy.props.style);
  assert.equal(tree.props.style.paddingLeft, undefined);
  assert.equal(tree.props.insetSurface.inset + (copyStyle.paddingLeft ?? 0), 24);
  assert.match(JSON.stringify(direct[0].props.style({ pressed: false })), /"paddingVertical":0/);
  const record = (tree: unknown) => elements(tree).find((node) => node.props.title === 'Settle')!;
  direct[0].props.onPress();
  assert.equal(explanations, 1);
  assert.equal(records, 0);
  record(tree).props.onPress();
  assert.equal(explanations, 1);
  assert.equal(records, 1);
  assert.equal(record(tree).props.disabled, false);
  assert.equal(record(render({ ...props, disabled: true })).props.disabled, true);
  const removed = { ...group, participants: group.participants.map((person) => ({ ...person, removed: person.id === 'other' })) };
  const removedRow = render({ ...props, group: removed });
  assert.equal(record(removedRow).props.disabled, true);
  assert.ok(text(removedRow).includes('Owed to you · Removed'));
});

test('local full-history search remains editable and clearable after filtering below five rows or to zero', () => {
  let cursor = 0;
  const states: any[] = [];
  const render = production('GroupScreen', {
    useState: (initial: any) => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [
        states[index],
        (value: any) => {
          states[index] = value;
        },
      ];
    },
  });
  const bills = Array.from({ length: 6 }, (_, index) => ({
    ...billRow(),
    id: `bill${index}`,
    description: `Bill ${index}`,
    notes: '',
  }));
  const value = { ...group, expenses: bills, settlements: [], transfers: [], balances: { self: '0', other: '0' } };
  const view = () => {
    cursor = 0;
    return elements(render({ group: value, accepted: value, selfId: 'self', pending: [], busy: false }));
  };
  view()
    .find((node) => node.type === 'Button' && node.props.accessibilityLabel === 'Search bills')!
    .props.onPress();
  for (const [query, count] of [
    ['Bill 1', 1],
    ['no matching bill', 0],
    ['', 6],
  ] as const) {
    view()
      .find((node) => node.type === 'BillSearch')!
      .props.onChange(query);
    const tree = view(),
      field = tree.find((node) => node.type === 'BillSearch');
    assert.ok(field, `the active local search remains available for ${count} results`);
    assert.equal(field.props.value, query);
    assert.equal(field.props.showSubmit, false);
    assert.equal(tree.filter((node) => node.type === 'BillTimelineRow').length, count);
  }
});

test('group and person balances use the same tonal Settle button without changing guards', () => {
  const render = production('PersonalTransferRow'),
    transfer = { sender: 'self', recipient: 'other', amount: '501' };
  const payable = {
    ...group,
    participants: group.participants.map((person) =>
      person.id === 'other' ? { ...person, user_id: 2, payment_profile: { vpa: 'other@bank' } } : person,
    ),
  };
  for (const direct of [false, true]) {
    let calls = 0;
    const props = {
      group: { ...payable, is_direct: direct },
      transfer,
      selfId: 'self',
      disabled: false,
      onSettle: (value: unknown) => {
        assert.equal(value, transfer);
        calls++;
      },
      onExplain() {},
    };
    const button = elements(render(props)).find((node) => node.props.title === 'Settle')!;
    assert.equal(button.props.title, 'Settle');
    assert.equal(button.props.kind, 'tonal');
    assert.equal(button.props.compact, undefined);
    button.props.onPress();
    assert.equal(calls, 1);
    assert.equal(elements(render({ ...props, disabled: true })).find((node) => node.props.title === 'Settle')!.props.disabled, true);
  }
});

test('payment attempts never add receipt confirmation cards to the group or person log', () => {
  const render = production('GroupScreen', { ReceiptRequest: 'ReceiptRequest' });
  const value = {
    ...group,
    name: 'Om 2',
    expenses: [],
    settlements: [],
    transfers: [],
    payment_attempts: ['cancelled', 'cancelled', 'reported', 'recorded', 'confirmed', 'prepared'].map((state, index) => ({
      id: `attempt-${index}`,
      sender: 'other',
      recipient: 'self',
      amount: '3533',
      state,
    })),
  };
  const tree = render({ group: value, accepted: value, selfId: 'self', pending: [], busy: false });
  assert.equal(
    elements(tree).filter((node) => node.type === 'ReceiptRequest').length,
    0,
    'payment attempts must not become confirmation cards',
  );
  assert.ok(!text(tree).includes('Did you get'));
  assert.ok(
    !elements(tree).some((node) => node.type === 'HistoryPages' && node.props.resource === 'attempts'),
    'no empty receipt-request pager',
  );
  assert.equal(value.payment_attempts.length, 6, 'rendering does not mutate payment history');
});
