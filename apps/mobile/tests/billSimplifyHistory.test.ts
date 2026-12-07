import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes } from './billSimplificationFixtures.ts';

test('Simplify shows the proposed payment and exact after-payment balance with history hidden behind disclosures', () => {
  const expenses = [
    {
      id: 'Dinner',
      description: 'Dinner',
      total: '1001',
      paid: { A: '1001' },
      shares: { B: '1001' },
      category: 'food',
      date: '2026-10-28',
      deleted: false,
    },
    {
      id: 'Taxi',
      description: 'Taxi',
      total: '600',
      paid: { B: '600' },
      shares: { C: '600' },
      category: 'transport',
      date: '2026-10-28',
      deleted: false,
    },
  ];
  const balances = { A: '1001', B: '-401', C: '-600' };
  const group: any = {
    id: 'group',
    version: 1,
    name: 'Trip',
    simplify_debts: true,
    participants: [
      { id: 'A', name: 'Me' },
      { id: 'B', name: 'Aditya' },
      { id: 'C', name: 'Anish' },
    ],
    expenses,
    settlements: [],
    balances,
    transfers: [
      { sender: 'C', recipient: 'A', amount: '600' },
      { sender: 'B', recipient: 'A', amount: '401' },
    ],
    activity: [],
  };
  for (const selfId of ['A', 'C']) {
    const value = explainTransfer(group, group, selfId, group.transfers[0]);
    const app = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody', { useUI: () => ({ ui: {}, palette: {} }) });
    const tree = app.render({ value, selfId, onOpenBill() {} });
    const text = nodes(tree)
      .flatMap((node) => node.children)
      .filter((child) => typeof child === 'string');
    assert.ok(text.includes(selfId === 'A' ? 'Anish should pay you' : 'You should pay Me'));
    assert.ok(
      text.includes(
        selfId === 'A' ? 'After this payment, you would still be owed ₹4.01.' : 'This payment would settle your group balance.',
      ),
    );
    assert.ok(!text.includes('Recent changes to your balance'));
    const disclosures = nodes(tree).filter((node) => node.type?.name === 'InlineDetails');
    assert.deepEqual(
      disclosures.map((row) => row.props.title),
      ['How your balance adds up', 'Bills and payments (1)', 'Group payment plan'],
    );
    const collapse = harness('src/BalanceExplanationDialog.tsx', 'InlineDetails');
    const closed = collapse.render({ ...disclosures[1].props, children: disclosures[1].children });
    assert.ok(!nodes(closed).some((node) => node.type?.name === 'HistoryRecords'));
    assert.equal(find(closed, 'accessibilityRole', 'button').props.accessibilityState.expanded, false);
  }
  // Later plan steps are suggestions, not already recorded payments.
  const later = explainTransfer(group, group, 'A', group.transfers[1]);
  const tree = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody').render({
    value: later,
    selfId: 'A',
    onOpenBill() {},
  });
  assert.ok(nodes(tree).some((node) => node.children.includes('After this payment, you would still be owed ₹6.00.')));
});

test('simplified totals keep sent, received and starting balances distinct without changing records', () => {
  const expenses: any[] = [
    {
      id: 'Dinner',
      description: 'Dinner',
      total: '1001',
      paid: { A: '1001' },
      shares: { B: '1001' },
      date: '2026-10-28',
      deleted: false,
    },
    { id: 'Taxi', description: 'Taxi', total: '600', paid: { B: '600' }, shares: { C: '600' }, date: '2026-10-28', deleted: false },
  ];
  const settlements = [
    { id: 'sent', sender: 'A', recipient: 'C', amount: '100', date: '2026-10-29' },
    { id: 'received', sender: 'C', recipient: 'A', amount: '50', date: '2026-10-30' },
  ];
  const balances = { A: '851', B: '-301', C: '-550' };
  const group: any = {
    id: 'group',
    version: 1,
    name: 'Trip',
    simplify_debts: true,
    participants: [
      { id: 'A', name: 'Me' },
      { id: 'B', name: 'Aditya' },
      { id: 'C', name: 'Anish' },
    ],
    expenses,
    settlements,
    balances,
    transfers: [
      { sender: 'C', recipient: 'A', amount: '550' },
      { sender: 'B', recipient: 'A', amount: '301' },
    ],
    opening_balance: { accepted: true, balances: { A: '-200', B: '100', C: '100' }, cutoff: '2026-10-01', source: 'Agreed' },
    activity: [],
  };
  const before = JSON.stringify(group),
    value = explainTransfer(group, group, 'A', group.transfers[0]);
  const tree = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody').render({ value, selfId: 'A', onOpenBill() {} });
  const totals = nodes(tree).find((node) => node.props.title === 'How your balance adds up')!;
  const text = nodes(totals)
    .flatMap((node) => node.children)
    .filter((child) => typeof child === 'string');
  for (const label of [
    'You paid for bills',
    'Payments you sent',
    'Payments you received',
    'Agreed starting balance',
    'You are owed',
    '₹8.51',
  ])
    assert.ok(text.includes(label));
  assert.ok(nodes(totals).some((node) => node.type === 'Text' && node.children.includes('−') && node.children.includes('₹2.00')));
  assert.ok(nodes(totals).some((node) => node.type === 'Text' && node.children.includes('−') && node.children.includes('₹0.50')));
  assert.equal(JSON.stringify(group), before);

  const partialExpenses = [expenses[0], { ...expenses[1], total: '401', paid: { B: '401' }, shares: { A: '401' } }];
  // One person owes two creditors. Paying the first does not settle their group balance.
  const partial: any = {
    ...group,
    expenses: [{ ...partialExpenses[0], shares: { C: '1001' } }, partialExpenses[1]],
    settlements: [],
    opening_balance: undefined,
    balances: { A: '600', B: '401', C: '-1001' },
    transfers: [
      { sender: 'C', recipient: 'A', amount: '600' },
      { sender: 'C', recipient: 'B', amount: '401' },
    ],
  };
  const out = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody').render({
    value: explainTransfer(partial, partial, 'C', partial.transfers[0]),
    selfId: 'C',
    onOpenBill() {},
  });
  assert.ok(nodes(out).some((node) => node.children.includes('After this payment, you would still owe ₹4.01.')));
  const full = {
    ...partial,
    expenses: [expenses[0]],
    balances: { A: '1001', B: '-1001', C: '0' },
    transfers: [{ sender: 'B', recipient: 'A', amount: '1001' }],
  };
  const incoming = harness('src/BalanceExplanationDialog.tsx', 'ExplanationBody').render({
    value: explainTransfer(full, full, 'A', full.transfers[0]),
    selfId: 'A',
    onOpenBill() {},
  });
  assert.ok(nodes(incoming).some((node) => node.children.includes('This payment would settle your group balance.')));
});

test('history appends cached records in batches and separates daily totals from individual effects', () => {
  const app = harness('src/BalanceExplanationDialog.tsx', 'HistoryRecords', { useContext: () => true });
  const rows = Array.from({ length: 45 }, (_, i) => ({
    key: String(i),
    kind: 'bill',
    date: '2026-11-01',
    effect: '100',
    balance: i === 44 ? '4500' : null,
    excluded: false,
  }));
  const props = {
    rows,
    group: { participants: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], simplify_debts: true },
    selfId: 'a',
    onOpenBill() {},
  };
  let tree = app.render(props);
  const records = (tree: any) => nodes(tree).filter((n) => n.type?.name === 'RecordRow');
  assert.equal(records(tree).length, 20);
  assert.ok(records(tree).every((n) => n.props.compact));
  assert.equal(find(tree, 'title', 'Show more records'), undefined);
  nodes(tree)
    .find((n) => n.type === 'PrefetchTrigger')!
    .props.onApproach();
  tree = app.render(props);
  assert.equal(records(tree).length, 40);
  nodes(tree)
    .find((n) => n.type === 'PrefetchTrigger')!
    .props.onApproach();
  tree = app.render(props);
  assert.equal(records(tree).length, 45);
  assert.equal(
    nodes(tree).find((n) => n.type === 'PrefetchTrigger'),
    undefined,
  );
  assert.equal(JSON.stringify(tree).match(/Your balance after this day/g)?.length, 1);
});

test('compact history keeps partial payments, bill shares and reversed effects financially distinct', () => {
 const app = harness('src/BalanceExplanationDialog.tsx', 'RecordRow');
 const props = {group:{id:'g',participants:[{id:'a',name:'Me'},{id:'b',name:'Asha'}]},selfId:'a',compact:true,onOpenBill(){}};
 const bill = {id:'bill',description:'Taxi',paid:{a:'20000',b:'40000'},shares:{a:'30000',b:'30000'},total:'60000',date:'2026-11-01',category:'travel'};
 const tree = app.render({...props,row:{kind:'bill',bill,effect:'-10000',excluded:false,date:bill.date}});
 assert.equal(tree.props.amount, '-10000'); assert.equal(tree.props.amountEffect, '-10000'); assert.equal(typeof tree.props.onOpenBill,'function');
 assert.ok(JSON.stringify(tree).includes('Your share ₹300.00'));
 const payment = app.render({...props,row:{kind:'payment',payment:{sender:'b',recipient:'a',amount:'50000'},effect:'-50000',excluded:false}});
 assert.equal(payment.props.title,'Asha paid you'); assert.equal(payment.props.amount,'-50000'); assert.equal(payment.props.onOpenBill,undefined);
 const reversed = app.render({...props,row:{kind:'bill',bill,effect:'0',excluded:true}});
 assert.equal(reversed.props.amount,'0'); assert.ok(JSON.stringify(reversed).includes('Reversed. No effect on balances.'));
});
