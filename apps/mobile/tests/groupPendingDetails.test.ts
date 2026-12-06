import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryIcon, categoryMeaning, expenseCategory } from '../src/categoryIcons.ts';
import { billRow, elements, group, production, text } from './groupRowsFixtures.ts';

test('category slot announces accepted meaning once, honors manual General and preserves reversal icon', () => {
  const render = production('BillTimelineRow');
  const icons = { [JSON.stringify(['g', 'bill', 'Lunch'])]: 'food' };
  const base = { group, selfId: 'self', busy: false, categoryIcons: icons };
  const row = (expense: any) => elements(render({ ...base, expense })).find((node) => node.type === 'LogRow')!;
  let value = row(billRow({ category: 'general', category_auto: true }));
  assert.equal(value.props.leading.props.name, 'food');
  assert.equal(value.props.label.match(/Food category/g)?.length, 1);
  value = row(billRow({ category: 'general', category_auto: false }));
  assert.equal(value.props.leading.props.name, 'bill');
  assert.ok(!value.props.label.includes('Food category'));
  value = row(billRow({ category: 'water', category_auto: true }));
  assert.equal(value.props.leading.props.name, 'water');
  value = row(billRow({ category: 'water', deleted: true }));
  assert.equal(value.props.leading.props.name, 'refresh');
  assert.ok(!value.props.label.includes('category'));
  const summary = production('RecordSummary');
  const shown = elements(summary({ title: 'Lunch', amount: '100', category: 'food' })).find(
    (node) => node.type === 'SectionHeading',
  )!;
  assert.equal(shown.props.accessibilityLabel, 'Lunch, Food category');
  const named = elements(summary({ title: 'Lunch', amount: '100', category: 'food', categoryText: true })).find(
    (node) => node.type === 'SectionHeading',
  )!;
  assert.equal(named.props.accessibilityLabel, 'Lunch');
});

test('pending and offline detail retain the receipt in the same slot as a ready category', () => {
  const detail = production('BillDetail'),
    summary = production('RecordSummary');
  const expense = billRow({ category: 'general', category_auto: true, split: { mode: 'equal', values: { self: '1' } }, notes: '' });
  const base = { expense, group: { ...group, expenses: [expense] }, selfId: 'self', busy: false, canEdit: false };
  const pending = elements(detail(base)).find((node) => node.type === 'RecordSummary')!;
  const ready = elements(detail({ ...base, categoryIcons: { [JSON.stringify(['g', 'bill', 'Lunch'])]: 'food' } })).find(
    (node) => node.type === 'RecordSummary',
  )!;
  const manual = elements(
    detail({
      ...base,
      expense: { ...expense, category_auto: false },
      categoryIcons: { [JSON.stringify(['g', 'bill', 'Lunch'])]: 'food' },
    }),
  ).find((node) => node.type === 'RecordSummary')!;
  for (const [value, name] of [
    [pending, 'bill'],
    [ready, 'food'],
    [manual, 'bill'],
  ] as const) {
    const header = elements(summary({ ...value.props, children: value.children })).find((node) => node.type === 'BillIconButton');
    assert.ok(header, 'every expense detail reserves its icon control');
    assert.equal(categoryIcon(header.props.category), name);
  }
});

test('saved local payment is readable with an explicit pending label, never a server confirmation', () => {
 const payment={id:'queued',sender:'other',recipient:'self',amount:'334',date:'2026-10-24',provenance:'pending_manual'};
 const opened:unknown[]=[];
 const tree=production('PaymentRow')({group,selfId:'self',busy:false,payment,accepted:{settlements:[]},onPayment:(value:unknown)=>opened.push(value)});
 assert.equal(tree.type,'LogRow');assert.match(tree.props.label,/Pending sync/);assert.match(text(tree),/Pending sync/);
 tree.props.onPress();assert.deepEqual(opened,[payment]);assert.ok(!/confirmed/i.test(tree.props.label));
});

test('pending bill stays editable but cannot request server history or reversal before confirmation', () => {
 const expense=billRow({split:{mode:'equal',values:{self:'1',other:'1'}}});
 const tree=production('BillDetail')({expense,group:{...group,expenses:[expense]},selfId:'self',busy:false,canEdit:true,pending:true,onHistory(){}});
 const buttons=elements(tree).filter(node=>node.type==='Button');
 assert.equal(buttons.find(node=>node.props.title==='Edit bill')?.props.disabled,false);
 assert.equal(buttons.find(node=>node.props.title==='Reverse bill')?.props.disabled,true);
 assert.equal(elements(tree).find(node=>node.type==='BillHistoryButton')?.props.disabled,true);
 assert.ok(!elements(tree).some(node=>node.type==='RecordAttribution'&&node.props.action==='Added'));
});
