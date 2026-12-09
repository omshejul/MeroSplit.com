import test from 'node:test';
import assert from 'node:assert/strict';
import { elements, group, production } from './groupRowsFixtures.ts';

test('search opens from the heading line, stays open for an active query, and partial pages still offer it', () => {
  const render = production('GroupScreen', { IconButton: 'IconButton' });
  const bills = Array.from({ length: 5 }, (_, index) => ({
    id: `b${index}`,
    description: `Bill ${index}`,
    total: '100',
    paid: { self: '100' },
    shares: { self: '100' },
    date: '2026-10-18',
  }));
  const base = {
    ...group,
    expenses: bills,
    settlements: [],
    transfers: [],
    read_mode: 'summary',
    transactions: bills.map((bill) => ({ kind: 'bill', date: bill.date, bill })),
  };
  const notice = { notices: [] };
  const view = (value: Record<string, any>, accepted: Record<string, any> = value) =>
    elements(render({ group: value, accepted, selfId: 'self', pending: [], busy: false, noticeVisibility: notice }));
  const closed = view(base);
  const toggle = (node: (typeof closed)[number]) => node.type === 'IconButton' && node.props.accessibilityLabel === 'Search bills';
  const collapsed = closed.find(toggle)!;
  assert.ok(!closed.some((node) => node.type === 'BillSearch'));
  assert.ok(
    closed
      .filter((node) => node.type === 'BillTimelineRow')
      .every((node) => node.props.noticeVisibility?.notices === notice.notices),
    'notice hooks stay on the displayed accepted bills',
  );
  assert.ok(
    view(base, { ...base })
      .filter((node) => node.type === 'BillTimelineRow')
      .every((node) => node.props.noticeVisibility === undefined),
    'previews never mark bills seen',
  );
  const queried = view({ ...base, history: { transactions: { query: 'rent', next_cursor: null } } });
  const field = queried.find((node) => node.type === 'BillSearch')!;
  assert.equal(field.props.value, 'rent');
  assert.equal(field.props.showSubmit, true);
  assert.equal(field.props.autoFocus, false);
  assert.equal(queried.find(toggle)!.props.accessibilityState.expanded, true);
  assert.equal(collapsed.props.accessibilityState.expanded, false);
  const partial = view({
    ...base,
    expenses: bills.slice(0, 1),
    transactions: base.transactions.slice(0, 1),
    history: { transactions: { next_cursor: 'older' } },
  });
  assert.ok(partial.some(toggle));
  assert.ok(!partial.some((node) => node.props.title === 'Load older'));
  const list = partial.find((node) => node.type === 'FlatList')!;
  assert.equal(typeof list.props.onEndReached, 'function');
  assert.equal(list.props.onEndReachedThreshold, 1);
  assert.ok(!partial.some((node) => node.type === 'HistoryPages'));
  const few = view({ ...base, expenses: bills.slice(0, 2), transactions: base.transactions.slice(0, 2) });
  assert.ok(!few.some((node) => node.type === 'BillSearch' || toggle(node)));
});
