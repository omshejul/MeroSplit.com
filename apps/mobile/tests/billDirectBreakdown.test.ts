import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { directTransfers } from '../src/accounting.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, nodes, tick } from './billSimplificationFixtures.ts';

test('direct bill breakdown shows the actual debtor share in both directions and keeps net debt separate', () => {
  const expenses: any[] = [
    {
      id: 'wine',
      description: 'Wine',
      total: '221500',
      paid: { A: '221500' },
      shares: { A: '73833', B: '73834', C: '73833' },
      split: { mode: 'equal', values: { A: '1', B: '1', C: '1' } },
      date: '2026-11-02',
      deleted: false,
    },
    {
      id: 'offset',
      description: 'Offset',
      total: '10000',
      paid: { B: '10000' },
      shares: { A: '10000' },
      split: { mode: 'exact', values: { A: '10000' } },
      date: '2026-11-02',
      deleted: false,
    },
  ];
  const group: any = {
    id: 'pair',
    version: 1,
    name: 'Trip',
    simplify_debts: false,
    participants: [
      { id: 'A', name: 'Om' },
      { id: 'B', name: 'Anishk' },
      { id: 'C', name: 'Dev' },
    ],
    expenses,
    settlements: [],
    balances: { A: '137667', B: '-63834', C: '-73833' },
    transfers: directTransfers(expenses, []),
    activity: [],
  };
  for (const selfId of ['A', 'B']) {
    const value = explainTransfer(
      group,
      group,
      selfId,
      group.transfers.find((t: any) => t.sender === 'B'),
    );
    const tree = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', {
      categoryIcon,
      expenseCategory,
      useUI: () => ({ ui: {}, palette: {} }),
    }).render({ value, selfId });
    const rows = nodes(tree).filter((n) => typeof n.type === 'function' && n.type.name === 'InlineDetails');
    assert.ok(
      nodes(rows[0]).some(
        (n) => n.children.includes(selfId === 'A' ? "Anishk's share" : 'Your share') && n.children.includes('₹738.34'),
      ),
    );
    assert.ok(
      !nodes(rows[0]).some((n) => n.children.some((value) => typeof value === 'string' && value.includes('for this bill'))),
    );
    assert.ok(
      nodes(rows[1]).some(
        (n) => n.children.includes(selfId === 'A' ? 'Your share' : "Om's share") && n.children.includes('₹100.00'),
      ),
    );
    assert.ok(
      !nodes(rows[1]).some((n) => n.children.some((value) => typeof value === 'string' && value.includes('for this bill'))),
    );
  }
  const partial = { ...expenses[0], total: '20000', paid: { A: '10000', B: '10000' }, shares: { A: '5000', B: '15000' } };
  const mixed: any = {
    ...group,
    expenses: [partial],
    balances: { A: '5000', B: '-5000', C: '0' },
    transfers: directTransfers([partial], []),
  };
  const tree = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', {
    categoryIcon,
    expenseCategory,
    useUI: () => ({ ui: {}, palette: {} }),
  }).render({ value: explainTransfer(mixed, mixed, 'A', mixed.transfers[0]), selfId: 'A' });
  assert.ok(nodes(tree).some((n) => n.children.includes("Anishk's share") && n.children.includes('₹150.00')));
  assert.ok(nodes(tree).some((n) => n.children.includes('Anishk owes you ₹50.00 for this bill')));
});

test('balance breakdown uses the same resolved automatic icons and manual choices as bill rows', () => {
  const bills: any[] = [
    {
      id: 'a',
      description: 'Lunch',
      total: '1000',
      paid: { A: '1000' },
      shares: { B: '1000' },
      date: '2026-11-03',
      deleted: false,
      category: 'general',
      category_auto: true,
    },
    {
      id: 'b',
      description: 'Coffee',
      total: '500',
      paid: { A: '500' },
      shares: { B: '500' },
      date: '2026-11-03',
      deleted: false,
      category: 'coffee',
      category_auto: false,
    },
  ];
  const group: any = {
    id: 'icons',
    version: 1,
    name: 'Trip',
    simplify_debts: false,
    participants: [
      { id: 'A', name: 'Me' },
      { id: 'B', name: 'Aditya' },
    ],
    expenses: bills,
    settlements: [],
    balances: { A: '1500', B: '-1500' },
    transfers: directTransfers(bills, []),
    activity: [],
  };
  const value = explainTransfer(group, group, 'A', group.transfers[0]);
  const icons = { [categoryKey('icons', 'a', 'Lunch')]: 'food', [categoryKey('icons', 'b', 'Coffee')]: 'transport' };
  const app = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', {
    categoryIcon,
    expenseCategory,
    useUI: () => ({ ui: {}, palette: {} }),
  });
  const tree = app.render({ value, selfId: 'A', categoryIcons: icons });
  const rows = nodes(tree).filter((n) => typeof n.type === 'function' && n.type.name === 'InlineDetails');
  assert.deepEqual(
    rows.map((row) => row.props.icon),
    ['food', 'coffee'],
  );
});

test('balance sheet loads category hints for its own full bill set and stops on stale selection', async () => {
  const bill: any = {
    id: 'older',
    description: 'Older lunch',
    total: '100',
    paid: { A: '100' },
    shares: { B: '100' },
    date: '2026-11-03',
    deleted: false,
    category: 'general',
    category_auto: true,
  };
  const group: any = {
    id: 'g',
    version: 1,
    name: 'Trip',
    simplify_debts: false,
    participants: [
      { id: 'A', name: 'Me' },
      { id: 'B', name: 'Aditya' },
    ],
    expenses: [bill],
    settlements: [],
    balances: { A: '100', B: '-100' },
    transfers: directTransfers([bill], []),
    activity: [],
  };
  const session = { userId: 'one', token: 'synthetic' };
  const calls: any[] = [];
  const app = harness('src/BalanceExplanationDialog.tsx', 'BalanceExplanation', {
    explainTransfer,
    balanceKey,
    useExpenseIcons: (...args: any[]) => {
      calls.push(args);
      return {};
    },
    useUI: () => ({ ui: {}, palette: {} }),
  });
  const props = {
    selection: { group, accepted: group, commands: [], selfId: 'A', transfer: group.transfers[0], restoreFocus() {} },
    currentKey: balanceKey(group, []),
    onClose() {},
    session,
    online: true,
    active: true,
  };
  app.render(props);
  app.commit();
  await tick();
  app.render(props);
  const last = calls.at(-1)!;
  assert.equal(last[0], session);
  assert.equal(last[1][0].id, 'older');
  assert.equal(last[2], true);
  assert.equal(last[4], true);
  app.render({ ...props, currentKey: 'stale' });
  assert.deepEqual(calls.at(-1)![1], []);
  assert.equal(calls.at(-1)![2], false);
  app.unmount();
});
