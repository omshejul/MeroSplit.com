import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseBalanceChange, formatMoney } from '../src/accounting.ts';
import { elements, group, production, text } from './groupRowsFixtures.ts';
import { groupParticipantDisplayName } from '../src/groupParticipants.ts';

test('group ledger uses unique first names and preserves names when a first name is shared', () => {
  const people = [
    { id: '1', name: 'Om Shejul' },
    { id: '2', name: 'om D' },
    { id: '3', name: 'Aniket Devkate' },
  ];
  assert.equal(groupParticipantDisplayName(people, '1'), 'Om Shejul');
  assert.equal(groupParticipantDisplayName(people, '2'), 'om D');
  assert.equal(groupParticipantDisplayName(people, '3'), 'Aniket');
  assert.equal(groupParticipantDisplayName(people, 'missing'), 'Former member');
});

test('one balance heading keeps canonical transfers grouped and preserves each settlement target', () => {
  const transfers = [
    { sender: 'other', recipient: 'self', amount: '82834' },
    { sender: 'self', recipient: 'other', amount: '41666' },
    { sender: 'self', recipient: 'third', amount: '109081' },
    { sender: 'third', recipient: 'self', amount: '123533' },
  ];
  const value = {
    ...group,
    name: 'Trip',
    version: 1,
    participants: [...group.participants, { id: 'third', name: 'Asha' }],
    transfers,
    expenses: [],
    settlements: [],
    balances: { self: '55620', other: '-41168', third: '-14452' },
    activity: [],
  };
  const original = structuredClone(value);
  const nodes = elements(production('GroupScreen')({ group: value, accepted: value, selfId: 'self', pending: [], busy: false }));
  const headings = nodes.filter(node => node.type === 'SectionHeading' && text(node) === 'Your balances');
  assert.equal(headings.length, 1);
  assert.ok(!nodes.some(node => ['You owe', 'Owed to you'].includes(node.props.accessibilityLabel)));
  assert.deepEqual(
    nodes.filter(node => node.type === 'PersonalTransferRow').map(node => node.props.transfer),
    [transfers[1], transfers[2], transfers[0], transfers[3]],
  );
  assert.deepEqual(value, original);
  const incoming = { ...value, transfers: [transfers[0]] };
  const incomingNodes = elements(
    production('GroupScreen')({ group: incoming, accepted: incoming, selfId: 'self', pending: [], busy: false }),
  );
  assert.equal(incomingNodes.filter((node) => node.props.accessibilityLabel === 'You owe').length, 0);
  assert.ok(
    !incomingNodes.some((node) => node.type === 'Text' && text(node) === formatMoney('82834')),
    'a single balance does not repeat its amount in the section heading',
  );
});

test('group balances start collapsed and list only debts between other members', () => {
  const others = { sender: 'other', recipient: 'third', amount: '125000' };
  const transfers = [others];
  const value = {
    ...group,
    name: 'Trip',
    version: 1,
    transfers,
    expenses: [],
    settlements: [],
    balances: { self: '0' },
    participants: [...group.participants, { id: 'third', name: 'Dev' }],
    activity: [],
  };
  const props = { group: value, accepted: value, pending: [], selfId: 'self' };
  const screen = production('GroupScreen')(props);
  const settled = elements(screen).find(node => node.type === 'Text' && text(node) === '🎉 You’re settled up');
  assert.ok(settled);
  assert.equal(settled.props.style[1].fontWeight, '700');
  assert.doesNotMatch(text(production('GroupScreen')({ ...props, pending: [{ state: 'pending' }] })), /🎉/);
  assert.doesNotMatch(text(screen), /All settled/);
  assert.deepEqual(elements(screen).find((node) => node.type === 'GroupBalances')?.props.transfers, [others]);

  let expanded = false;
  const render = production('GroupBalances', {
    useState: (initial: boolean) => {
      assert.equal(initial, false);
      return [
        expanded,
        (toggle: (value: boolean) => boolean) => {
          expanded = toggle(expanded);
        },
      ];
    },
  });
  const balanceProps = { group: value, transfers: [others] };
  const closed = render(balanceProps);
  const toggle = elements(closed).find((node) => node.props.accessibilityLabel === 'Group balances')!;
  assert.equal(toggle.props.layout, 'bare');
  assert.deepEqual(toggle.props.accessibilityState, { expanded: false });
  assert.ok(!elements(closed).some((node) => node.type === 'RowGroup'));
  assert.doesNotMatch(text(closed), /Noor owes Dev/);
  toggle.props.onPress();
  const open = render(balanceProps);
  assert.equal(elements(open).filter((node) => node.type === 'RowGroup').length, 1);
  assert.ok(!elements(open).some((node) => node.type === 'Card'));
  assert.match(text(open), /Noor owes Dev/);
  assert.equal(elements(open).find((node) => node.type === 'AmountText')?.props.amount, '125000');

  const mixed = {
    ...value,
    transfers: [
      others,
      { sender: 'other', recipient: 'self', amount: '500' },
      { sender: 'self', recipient: 'third', amount: '700' },
    ],
  };
  assert.deepEqual(
    elements(production('GroupScreen')({ ...props, group: mixed, accepted: mixed })).find((node) => node.type === 'GroupBalances')
      ?.props.transfers,
    [others],
    'debts involving you stay under Your balances only',
  );
  for (const hidden of [[], [{ sender: 'other', recipient: 'self', amount: '500' }]]) {
    const only = { ...value, transfers: hidden };
    assert.ok(
      !elements(production('GroupScreen')({ ...props, group: only, accepted: only })).some((node) => node.type === 'GroupBalances'),
      'the section is hidden when no one else owes anyone',
    );
  }
});
