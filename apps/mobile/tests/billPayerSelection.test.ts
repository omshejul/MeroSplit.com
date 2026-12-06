import test from 'node:test';
import assert from 'node:assert/strict';
import { React, find, group, harness, nodes, payerContent, tick } from './billSimplificationFixtures.ts';

test('new bills replace the sole payer and expose multiple people only as an explicit option', async () => {
  const saves: any[] = [], app = harness('src/BillForm.tsx', 'BillForm');
  const props = { group, selfId: 'self', busy: false, onSave: async (value: any) => saves.push(value) };
  let fields = payerContent(app.render(props)); fields.props.onChange({ amount: '100', description: 'Lunch' });
  fields = payerContent(app.render(props));
  let closed = 0;
  let tree = harness('src/BillForm.tsx', 'PayerFields').render({ ...fields.props, onDone: () => closed++ });
  assert.equal(nodes(tree).filter(node => node.props.accessibilityRole === 'radio').length, 2);
  assert.equal(nodes(tree).filter(node => node.type === 'TextField').length, 0);
  assert.ok(find(tree, 'accessibilityLabel', 'Multiple people'));
  find(tree, 'accessibilityLabel', 'Jordan').props.onPress();
  fields = payerContent(app.render(props)); assert.deepEqual(fields.props.draft.payerIds, ['other']); assert.equal(closed, 1);
  find(app.render(props), 'title', 'Save bill').props.onPress(); await tick();
  assert.equal(saves.length, 1); assert.equal(saves[0].paid.other, '10000'); assert.equal(saves[0].paid.self ?? '0', '0');
});

test('multiple payer mode preserves entered amounts even with one selected and validates their sum', async () => {
  const saves: any[] = [], app = harness('src/BillForm.tsx', 'BillForm');
  const props = { group, selfId: 'self', busy: false, onSave: async (value: any) => saves.push(value) };
  payerContent(app.render(props)).props.onChange({ amount: '100', description: 'Lunch' });
  const renderFields = () => harness('src/BillForm.tsx', 'PayerFields').render(payerContent(app.render(props)).props);
  find(renderFields(), 'accessibilityLabel', 'Multiple people').props.onPress();
  assert.equal(payerContent(app.render(props)).props.draft.payerAmounts.self, '100');
  assert.equal(nodes(renderFields()).filter(node => node.type === 'TextField' && node.props.editable).length, 1);
  payerContent(app.render(props)).props.onChange({ payerAmounts: { self: '60' } });
  find(app.render(props), 'title', 'Save bill').props.onPress(); await tick(); assert.equal(saves.length, 0);
  payerContent(app.render(props)).props.onToggle('other');
  assert.equal(payerContent(app.render(props)).props.draft.payerAmounts.self, '60');
  payerContent(app.render(props)).props.onChange({ payerAmounts: { self: '60', other: '40' } });
  find(app.render(props), 'title', 'Save bill').props.onPress(); await tick();
  assert.equal(saves.length, 1); assert.deepEqual(saves[0].paid, { self: '6000', other: '4000' });
});

test('single payer selection closes its actual shared people sheet', () => {
  let choose!: () => void;
  const app = harness('src/BillPeople.tsx', 'BillPeople');
  const props = {
    title: 'Who paid?',
    sheetTitle: 'Choose payer',
    icon: 'pay',
    summary: 'Jordan',
    inline: false,
    disabled: false,
    children: (close: () => void) => {
      choose = close;
      return React.createElement('Input', {});
    },
  };
  let tree = app.render(props);
  find(tree, 'accessibilityLabel', 'Who paid?. Jordan').props.onPress();
  tree = app.render(props);
  assert.equal(nodes(tree).find((node) => node.type === 'PeopleSheet')!.props.visible, true);
  choose();
  tree = app.render(props);
  assert.equal(nodes(tree).find((node) => node.type === 'PeopleSheet')!.props.visible, false);
});
