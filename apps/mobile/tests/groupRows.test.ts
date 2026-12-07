import test from 'node:test';
import assert from 'node:assert/strict';
import { expenseBalanceChange, formatMoney } from '../src/accounting.ts';
import { billRow, elements, group, production, text, type Element } from './groupRowsFixtures.ts';

const effectOf = (tree: unknown) => elements(tree).find(node => node.type === 'BillEffect')!;
const grossOf = (tree: unknown) => elements(tree).find(node => node.type === 'AmountText')!;

test('compact bill row: gross total and balance effect use dedicated amount columns', () => {
  const bill = billRow(),
    opened: unknown[] = [],
    render = production('BillTimelineRow');
  const tree = render({ expense: bill, group, selfId: 'self', busy: false, onExpense: (value: unknown) => opened.push(value) });
  assert.equal(tree.type, 'VisibleExpense');
  assert.equal(tree.props.expense, bill);
  assert.equal(tree.props.groupId, 'g');
  const row = elements(tree).find((node) => node.type === 'LogRow')!;
  assert.equal(row.props.date, '2026-10-18');
  assert.equal(row.props.busy, false);
  const lines = row.children.flat().filter(Boolean) as Element[];
  const labels = [lines[0].children[0], lines[1].children[1]] as Element[];
  assert.deepEqual(
    labels.map(text),
    ['Lunch', 'You and Noor paid'],
    'the two text fields omit numeric amounts',
  );
  for (const label of labels) {
    assert.equal(label.props.numberOfLines, 1);
    assert.equal(label.props.ellipsizeMode, 'tail');
  }
  const gross = lines[0].children[1] as Element;
  assert.equal(gross.props.amount, '1001');
  assert.equal(gross.props.style.textAlign, 'right');
  assert.equal(gross.props.style.flexShrink, 0);
  assert.equal(lines[1].props.style.flexWrap, 'wrap');
  assert.equal(labels[1].props.style[1].flexBasis, '50%');
  assert.deepEqual(effectOf(tree).props, { change: '-266', involved: true, reversed: false });
  for (const fact of [
    `total ${formatMoney('1001')}`,
    `Balance −${formatMoney('266')}`,
    `You paid ${formatMoney('401')}, Noor paid ${formatMoney('600')}`,
    `Your share ${formatMoney('667')}`,
    '18 Oct 2026',
  ])
    assert.ok(row.props.label.includes(fact), fact);
  row.props.onPress();
  assert.equal(opened[0], bill);
  assert.equal(
    elements(render({ expense: bill, group, selfId: 'self', busy: true })).find((node) => node.type === 'LogRow')!.props.busy,
    true,
  );
});

test('bill effect stays truthful for lent, borrowed, zero, uninvolved, payer-only and reversed bills', () => {
  const render = production('BillTimelineRow');
  const cases: [Record<string, unknown>, Record<string, unknown>, string][] = [
    [
      { paid: { self: '1001' }, shares: { self: '501', other: '500' } },
      { change: '500', involved: true, reversed: false },
      'You paid',
    ],
    [
      { paid: { other: '1001' }, shares: { self: '501', other: '500' } },
      { change: '-501', involved: true, reversed: false },
      'Noor paid',
    ],
    [
      { paid: { self: '500', other: '501' }, shares: { self: '500', other: '501' } },
      { change: '0', involved: true, reversed: false },
      'You and Noor paid',
    ],
    [{ paid: { other: '1001' }, shares: { other: '1001' } }, { change: '0', involved: false, reversed: false }, 'Noor paid'],
    [{ paid: { self: '1001' }, shares: { other: '1001' } }, { change: '1001', involved: true, reversed: false }, 'You paid'],
    [{ deleted: true }, { change: '0', involved: true, reversed: true }, 'You and Noor paid'],
  ];
  for (const [overrides, effect, sub] of cases) {
    const tree = render({ expense: billRow(overrides), group, selfId: 'self', busy: false });
    assert.deepEqual(effectOf(tree).props, effect);
    assert.ok(text(tree).includes(sub));
    assert.equal(grossOf(tree).props.amount, '1001');
  }
  const reversed = elements(render({ expense: billRow({ deleted: true }), group, selfId: 'self', busy: false })).find(
    (node) => node.type === 'LogRow',
  )!;
  assert.ok(reversed.props.label.includes('reversed, no balance impact'));
  const three = render({
    expense: billRow({ paid: { self: '1', other: '1', third: '999' } }),
    group: { ...group, participants: [...group.participants, { id: 'third', name: 'Kai' }] },
    selfId: 'self',
    busy: false,
  });
  assert.ok(text(three).includes('3 people paid'));
  assert.equal(grossOf(three).props.amount, '1001');
  const big = '1234567890123456789012345678901234567890';
  const large = elements(
    render({ expense: billRow({ total: big, paid: { other: big }, shares: { self: big } }), group, selfId: 'self', busy: false }),
  ).find((node) => node.type === 'LogRow')!;
  assert.ok(large.props.label.includes(formatMoney(big)));
  assert.equal(effectOf(large).props.change, `-${big}`);
  assert.equal(grossOf(large).props.amount, big);
});

test('BillEffect labels direction in words and shows the exact unsigned amount in balance color', () => {
  const render = production('BillEffect');
  const view = (props: Record<string, unknown>) => {
    const tree = render(props);
    return {
      label: text(tree.children[0]),
      amount: (tree.children.flat().find((node: any) => node?.type === 'AmountText') as Element | undefined)?.props.amount,
    };
  };
  assert.deepEqual(view({ change: '266', involved: true, reversed: false }), { label: 'You lent', amount: '266' });
  assert.deepEqual(view({ change: '-266', involved: true, reversed: false }), { label: 'You borrowed', amount: '266' });
  assert.deepEqual(view({ change: '0', involved: true, reversed: false }), { label: 'No balance change', amount: undefined });
  assert.deepEqual(view({ change: '0', involved: false, reversed: false }), { label: 'Not involved', amount: undefined });
  assert.deepEqual(view({ change: '0', involved: true, reversed: true }), { label: 'Reversed', amount: undefined });
  const amount = elements(render({ change: '1', involved: true, reversed: false })).find(node => node.type === 'AmountText')!;
  assert.equal(amount.props.style[0].flexShrink, 0);
});

test('responsive bill rows retain one exact balance effect, spoken facts and details action across text sizes', () => {
  const bill = billRow(),
    opened: unknown[] = [];
  let label: string | undefined;
  for (const dimensions of [
    { width: 390, fontScale: 1 },
    { width: 390, fontScale: 1.5 },
    { width: 780, fontScale: 1.5 },
  ]) {
    const tree = production('BillTimelineRow', { useWindowDimensions: () => dimensions })({
      expense: bill,
      group,
      selfId: 'self',
      busy: false,
      onExpense: (value: unknown) => opened.push(value),
    });
    const row = elements(tree).find((node) => node.type === 'LogRow')!;
    const effects = elements(row.children).filter((node) => node.type === 'BillEffect');
    assert.equal(effects.length, 1, 'moving the balance into the content must not duplicate or omit it');
    assert.equal(effects[0].props.change, '-266');
    assert.equal(effects[0].props.involved, true);
    label ??= row.props.label;
    assert.equal(row.props.label, label);
    assert.ok(text(row.children).includes('You and Noor paid'));
    assert.equal(grossOf(row).props.amount, '1001');
    row.props.onPress();
  }
  assert.deepEqual(opened, [bill, bill, bill]);
});

test('flat log rows use the page gutters, show only interior dividers and keep the spoken label', () => {
  const render = production('LogRow');
  for (const last of [true, false]) {
    const row = render({ flat: true, last, date: '2026-10-18', label: 'Bill, Lunch', busy: false, onPress() {} });
    assert.equal(row.type, 'Button');
    assert.equal(row.props.accessibilityLabel, 'Bill, Lunch');
    const styles = (pressed: boolean) => Object.assign({}, ...row.props.style({ pressed }).flat(Infinity).filter(Boolean));
    assert.equal(styles(false).minHeight, 64);
    assert.equal(styles(false).paddingHorizontal, 16);
    assert.equal(styles(false).marginHorizontal, -16);
    assert.equal(styles(false).backgroundColor, undefined);
    assert.equal(styles(true).backgroundColor, 'pressed');
    const divider = elements(row).find(node => node.props.style?.backgroundColor === 'outline');
    assert.equal(Boolean(divider), !last);
    if (divider) assert.deepEqual(divider.props.style, {
      position: 'absolute', bottom: 0, left: 68, right: 16, height: 1, backgroundColor: 'outline',
    });
  }
});

test('log row keeps a 44px+ button target with a date column and the full spoken label', () => {
  const card = production('LogRow')({
    date: '2026-10-18',
    label: 'Bill, Lunch',
    busy: false,
    onPress() {},
    children: 'Body',
  });
  const tree = elements(card).find((node) => node.props.testID === 'transaction-row')!;
  assert.equal(tree.type, 'Button');
  assert.equal(tree.props.testID, 'transaction-row');
  assert.equal(tree.props.accessibilityRole, 'button');
  assert.equal(tree.props.accessibilityLabel, 'Bill, Lunch');
  const styles = Object.assign({}, ...tree.props.style({ pressed: false }).filter(Boolean));
  assert.ok(styles.minHeight >= 44);
  assert.deepEqual(
    tree.children
      .flat()
      .filter((node: any) => node != null)
      .map((node: any) => node?.type ?? node),
    ['LogDate', 'View'],
  );
  const date = production('LogDate');
  const current = date({ date: `${new Date().getFullYear()}-10-18` });
  assert.equal(current.props['aria-hidden'], true);
  assert.equal(current.props.importantForAccessibility, 'no-hide-descendants');
  assert.deepEqual(
    elements(current)
      .filter((node) => node.type === 'Text')
      .map(text),
    ['Oct', '18'],
  );
  assert.deepEqual(
    elements(date({ date: '2019-03-05' }))
      .filter((node) => node.type === 'Text')
      .map(text),
    ['Mar', '5', '2019'],
    'other years show the year',
  );
  assert.deepEqual(
    elements(date({ date: null }))
      .filter((node) => node.type === 'Text')
      .map(text),
    ['–'],
  );
});
