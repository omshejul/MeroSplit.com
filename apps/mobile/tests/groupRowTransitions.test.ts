import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow, elements, group, production, text } from './groupRowsFixtures.ts';

test('transaction entrance follows visible batches beyond row eight and never re-registers a row', () => {
  const bills = Array.from({ length: 60 }, (_, i) => billRow({ id: String(i) }));
  const value = {
    ...group,
    expenses: bills,
    settlements: [],
    transfers: [],
    transactions: bills.map((bill) => ({ kind: 'bill', bill })),
  };
  const noticed: string[][] = [];
  const list = elements(
    production('GroupScreen')({
      group: value,
      accepted: value,
      pending: [],
      selfId: 'self',
      busy: false,
      onVisibleBills: (ids: string[]) => noticed.push(ids),
    }),
  ).find((node) => node.type === 'FlatList')!;
  const entry = (i: number) => list.props.renderItem({ item: value.transactions[i], index: i }).children[0].props.entry;
  assert.equal(entry(0), undefined);
  assert.equal(entry(59), undefined);
  const show = (ids: number[]) =>
    list.props.onViewableItemsChanged({
      viewableItems: ids.map((index) => ({ index, isViewable: true, item: value.transactions[index] })),
    });
  show(Array.from({ length: 12 }, (_, i) => i));
  assert.equal(entry(0).delay, 0);
  assert.equal(entry(10).delay, 210, 'every visible row is included with a bounded delay');
  assert.equal(entry(0).played, true, 'initial rows do not animate as live arrivals');
  const first = entry(0);
  first.played = true;
  show([40, 41, 42]);
  assert.equal(entry(40).delay, 0);
  assert.equal(entry(42).delay, 70);
  show([0, 1]);
  assert.equal(entry(0), first);
  assert.equal(entry(0).played, true, 'scrolling back cannot replay');
  assert.deepEqual(noticed.at(-2), ['40', '41', '42'], 'bill visibility notifications remain intact');
});

test('a bill for one person omits the shared split method caption', () => {
  const render = production('BillDetail');
  const expense = {
    id: 'single',
    version: 1,
    description: 'Lunch',
    total: '1000',
    paid: { self: '1000' },
    shares: { other: '1000' },
    split: { mode: 'equal', values: { other: '1' } },
    date: '2026-11-03',
    deleted: false,
  };
  const props = {
    expense,
    group: { ...group, expenses: [expense] },
    selfId: 'self',
    busy: false,
    canEdit: true,
    onEdit() {},
    onReverse() {},
  };
  assert.ok(!text(render(props)).includes('Shared equally'));
  assert.ok(
    text(
      render({
        ...props,
        expense: { ...expense, shares: { self: '500', other: '500' }, split: { mode: 'equal', values: { self: '1', other: '1' } } },
      }),
    ).includes('Shared equally'),
  );
});

test('the settled reveal styles only its bill or payment without changing row dimensions', () => {
  const bill = billRow();
  const payment = { id: 'payment', sender: 'self', recipient: 'other', amount: '500', date: bill.date };
  const value = { ...group, expenses: [bill], settlements: [payment], transfers: [] };
  const renderLogRow = production('LogRow');
  for (const [target, rowType] of [['bill:bill', 'BillTimelineRow'], ['payment:payment', 'PaymentRow']] as const) {
    const render = production('GroupScreen', { useTransactionReveal: () => ({ highlight: target, visible: { current: [] } }) });
    const tree = elements(render({ group: value, accepted: value, pending: [], selfId: 'self', busy: false }));
    const rows = tree.filter(node => node.type === 'BillTimelineRow' || node.type === 'PaymentRow');
    assert.equal(rows.length, 2);
    for (const row of rows) {
      const highlighted = row.type === rowType;
      assert.equal(row.props.highlighted, highlighted);
      const log = elements(production(String(row.type))(row.props)).find(node => node.type === 'LogRow')!;
      const normal = renderLogRow({ ...log.props, highlighted: false });
      const shown = renderLogRow({ ...log.props, highlighted });
      const styles = (tree: any) => Object.assign({}, ...elements(tree)
        .find(node => node.props.testID === 'transaction-row')!.props.style({ pressed: false }).flat(Infinity).filter(Boolean));
      const { backgroundColor, boxShadow, ...geometry } = styles(shown);
      const { backgroundColor: _resting, ...normalGeometry } = styles(normal);
      assert.deepEqual(geometry, normalGeometry);
      assert.equal(Boolean(boxShadow), highlighted);
      const resting = styles(normal).backgroundColor;
      assert.equal(backgroundColor, highlighted ? 'accent tint' : resting);
      assert.equal(Boolean(resting), row.type === 'PaymentRow', 'only payments carry a resting tint');
    }
  }
});
