import { componentSource, billSelectionSources } from './sourceHarness.ts';
import { withSharedUI } from './componentHarness.ts';
import { currencySymbol } from '../src/currency.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as accounting from '../src/accounting.ts';

const body = componentSource(...billSelectionSources);
const env: any = {
  animateLayout() {},
  Icon: 'Icon',
  currencySymbol,
  ...accounting,
  React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) },
  StyleSheet: { create: (value: any) => value, hairlineWidth: 1 },
  View: 'View',
  Text: 'Text',
  Button: 'Button',
  SettingsRow: 'SettingsRow',
  Avatar: 'Avatar',
  TextField: 'TextField',
  useUI: () => ({ ui: {}, palette: { line: '#ddd', accent: '#639', outline: '#888' }, dark: false }),
};
const code = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
const { PersonRow, SplitFields, PayerFields } = new Function(
  'env', `with(env){${code};return {PersonRow, SplitFields, PayerFields};}`,
)(withSharedUI(env));
const importCode = ts.transpile(componentSource('src/SplitwiseReview.tsx'), {
  target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
});
const { ImportChoice, ImportIdentity, ImportPayer } = new Function(
  'env', `with(env){${importCode};return {ImportChoice,ImportIdentity,ImportPayer};}`,
)(env);
function nodes(tree: any, type: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(n => nodes(n, type));
  if (!tree) return [];
  return [
    ...(tree.type === type && (type !== 'Button' || tree.props.accessibilityRole === 'checkbox') ? [tree] : []),
    ...(tree.children ?? []).flatMap((n: any) => nodes(n, type)),
  ];
}
const participants = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Dev' }, { id: 'c', name: 'Removed', removed: true }];
const draft = { amount: '10.01', mode: 'equal', participantIds: ['a', 'b'], payerIds: ['a'], payerAmounts: {}, splitValues: {} };
const props = { participants, draft, disabled: false, preserveRemoved: false, label: (id: string) => id, onChange: () => {}, status: '' };

test('split rows preserve rounding and selection when the whole row is tapped', () => {
  let change: any;
  const rows = nodes(SplitFields({ ...props, onChange: (patch: any) => change = patch }), 'Button');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.props.accessibilityLabel), ['a, ₹5.01', 'b, ₹5.00']);
  rows[0].props.onPress();
  assert.deepEqual(change, { participantIds: ['b'] });
  const unselected = nodes(SplitFields({ ...props, draft: { ...draft, participantIds: ['b'] } }), 'Button')[0];
  assert.match(unselected.props.accessibilityLabel, /Not included/);
});

test('payer rows keep multiple payer fields and removed participant protection', () => {
  let toggled: string | undefined;
  const tree = PayerFields({
    ...props,
    preserveRemoved: true,
    draft: { ...draft, payerIds: ['a', 'c'], payerAmounts: { a: '5', c: '5.01' } },
    onToggle: (id: string) => toggled = id,
    onAdjust: () => {},
  });
  const rows = nodes(tree, 'Button');
  assert.equal(rows.find(row => row.props.accessibilityLabel === 'c').props.disabled, true);
  rows[0].props.onPress();
  assert.equal(toggled, 'a');
  assert.equal(nodes(tree, 'TextField').length, 3);
  assert.equal(nodes(tree, 'TextField').filter(field => field.props.editable).length, 1);
});

test('person row exposes checkbox semantics and respects disabled state', () => {
  const row = PersonRow({
    name: 'Asha', accessibilityLabel: 'Asha, ₹5.01', selection: { role: 'checkbox', checked: true }, disabled: true, onPress() {},
  });
  assert.equal(row.props.accessibilityRole, 'checkbox');
  assert.deepEqual(row.props.accessibilityState, { checked: true, disabled: true });
  assert.equal(row.props.disabled, true);
  assert.match(row.props.accessibilityLabel, /Asha.*₹5.01/);
});

test('exact split previews retain zero shares and hide incomplete allocations', () => {
  const exact = { ...draft, mode: 'exact', splitValues: { a: '0', b: '10.01' } };
  assert.deepEqual(nodes(SplitFields({ ...props, draft: exact }), 'Button').map(row => row.props.accessibilityLabel), ['a, ₹0.00', 'b, ₹10.01']);
  assert.ok(
    nodes(SplitFields({ ...props, draft: { ...exact, splitValues: { a: '', b: '10.01' } } }), 'Button').every(
      row => !row.props.accessibilityLabel.includes('₹'),
    ),
  );
});

test('only split methods opt into wrapping single-line chips with an 8px gap', () => {
  assert.equal(env.ChipRow({ children: null }).props.horizontal, true);
  const tree = SplitFields(props);
  assert.equal(nodes(tree, 'ScrollView').length, 0);
  const row = nodes(tree, 'View').find(node => node.props.style?.[0]?.flexWrap === 'wrap');
  assert.deepEqual(row.props.style[0], { flexDirection: 'row', flexWrap: 'wrap', gap: 8 });
  const labels = nodes(row, 'Text');
  assert.deepEqual(labels.map(label => label.children.join('')), ['Equally', 'Amounts', 'Percent', 'Shares', 'Adjust']);
  assert.ok(labels.every(label => label.props.numberOfLines === 1));
});

test('Splitwise identity and unresolved payer choices expose single-selection radios', () => {
  const onSelect = () => {};
  const pick = { members: ['Asha', 'Dev'], selected: 1, disabled: false, onSelect };
  const identity = ImportIdentity({ ...pick, balances: ['0', '0'] });
  const payer = ImportPayer({ ...pick, row: { amount: '100', description: 'Lunch', date: '2026-12-06', row: 2 } });
  for (const group of [identity, payer]) {
    const choices = nodes(group, ImportChoice).map(choice => ImportChoice(choice.props));
    assert.deepEqual(choices.map(choice => choice.props.accessibilityRole), ['radio', 'radio']);
    assert.deepEqual(choices.map(choice => choice.props.accessibilityState.checked), [false, true]);
  }
});
