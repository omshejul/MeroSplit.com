import { directTransfers } from '../src/accounting.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Animated, find, harness, nodes } from './billSimplificationFixtures.ts';

test('breakdown links open the matching bill, while amount colors follow the viewer in both directions', () => {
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
    settlements: [],
    balances: { A: '300', B: '-300' },
    transfers: directTransfers(expenses as any, []),
    activity: [],
  };
  const palette = { positive: 'green', negative: 'red' },
    opened: any[] = [];
  for (const selfId of ['A', 'B']) {
    const value = explainTransfer(group, group, selfId, group.transfers[0]);
    const app = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', { useUI: () => ({ ui: {}, palette }) });
    const rows = nodes(app.render({ value, selfId, onOpenBill: (bill: any) => opened.push(bill.id) })).filter(
      (node) => node.type?.name === 'InlineDetails',
    );
    assert.deepEqual(
      rows.map((row) => row.props.amountEffect),
      selfId === 'A' ? ['500', '-200'] : ['-500', '200'],
    );
    for (const [index, row] of rows.entries()) {
      const disclosure = harness('src/BalanceExplanationDialog.tsx', 'InlineDetails', { useUI: () => ({ ui: {}, palette }) });
      let tree = disclosure.render(row.props);
      const amount = nodes(tree).find((node) => node.type === 'Text' && node.children.includes(index === 0 ? '+' : '−'))!;
      assert.equal(amount.props.style[1].color, selfId === 'A' ? (index === 0 ? 'green' : 'red') : index === 0 ? 'red' : 'green');
      assert.match(find(tree, 'accessibilityRole', 'button').props.accessibilityLabel, /adds to what you (are owed|owe)/);
      assert.equal(find(tree, 'title', 'Open bill'), undefined);
      find(tree, 'accessibilityRole', 'button').props.onPress();
      tree = disclosure.render(row.props);
      find(tree, 'title', 'Open bill').props.onPress();
    }
  }
  assert.deepEqual(opened, ['lunch', 'taxi', 'lunch', 'taxi']);
});

test('disclosure animates both ways, survives interrupted closing, and skips animation for reduced motion', () => {
  let enabled = true;
  const animations: any[] = [];
  const animationEnv = {
    ...Animated,
    timing(value: any, options: any) {
      const entry: any = {
        options,
        stopped: false,
        start(done: any) {
          this.done = done;
        },
        stop() {
          this.stopped = true;
          this.done?.({ finished: false });
        },
        finish() {
          value.setValue(options.toValue);
          this.done?.({ finished: true });
        },
      };
      animations.push(entry);
      return entry;
    },
  };
  const app = harness('src/BalanceExplanationDialog.tsx', 'InlineDetails', {
    Animated: animationEnv,
    Easing: { cubic: 'cubic', out: (value: any) => value },
    useUI: () => ({ ui: {}, palette: {}, motion: { enabled } }),
  });
  const props = { title: 'Lunch', children: 'Bill details', onOpenBill() {} };
  let tree = app.render(props);
  app.commit();
  find(tree, 'accessibilityRole', 'button').props.onPress();
  tree = app.render(props);
  app.commit();
  nodes(tree)
    .find((node) => node.props.onLayout)!
    .props.onLayout({ nativeEvent: { layout: { height: 96 } } });
  tree = app.render(props);
  app.commit();
  assert.equal(animations.at(-1).options.toValue, 1);
  assert.equal(animations.at(-1).options.duration, 180);
  animations.at(-1).finish();
  find(tree, 'accessibilityRole', 'button').props.onPress();
  tree = app.render(props);
  app.commit();
  const closing = animations.at(-1);
  assert.equal(closing.options.toValue, 0);
  assert.equal(find(tree, 'title', 'Open bill').props.disabled, true);
  find(tree, 'accessibilityRole', 'button').props.onPress();
  tree = app.render(props);
  app.commit();
  assert.equal(closing.stopped, true);
  animations.at(-1).finish();
  assert.ok(nodes(app.render(props)).some((node) => node.children.includes('Bill details')));
  find(tree, 'accessibilityRole', 'button').props.onPress();
  app.render(props);
  app.commit();
  animations.at(-1).finish();
  assert.ok(!nodes(app.render(props)).some((node) => node.children.includes('Bill details')));
  enabled = false;
  const count = animations.length;
  tree = app.render(props);
  app.commit();
  find(tree, 'accessibilityRole', 'button').props.onPress();
  tree = app.render(props);
  app.commit();
  assert.ok(nodes(tree).some((node) => node.children.includes('Bill details')));
  assert.equal(animations.length, count);
  find(tree, 'accessibilityRole', 'button').props.onPress();
  app.render(props);
  app.commit();
  assert.equal(find(app.render(props), 'title', 'Open bill'), undefined);
  app.unmount();
});
