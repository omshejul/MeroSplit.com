import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { concentricRadius } from '../src/theme.ts';
import { currencySymbol } from '../src/currency.ts';
import { withSharedUI } from './componentHarness.ts';

type Element = { type: string; props: any; children: any[] };
const React = { createElement: (type: string, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }) };
const env = withSharedUI({
  React, currencySymbol, PersonRow: 'PersonRow', View: 'View', Text: 'Text', Button: 'Button', IconButton: 'IconButton',
  concentricRadius, TextField: 'TextField',
  useUI: () => ({ ui: {}, palette: {} }),
});

function component(name: string, file = name) {
  const source = ts.createSourceFile(name, readFileSync(new URL(`../src/${file}.tsx`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = source.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
    .map(node => node.getText(source).replace(/^export (?:default )?/, '')).join('\n');
  return new Function('env', `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return ${name};}`)(env);
}

const SplitPersonRow = component('SplitPersonRow');
const stepShare = component('stepShare', 'SplitPersonRow');
const PayerAmountRow = component('PayerAmountRow');
const nodes = (value: any): Element[] =>
  Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'children' in value ? [value, ...value.children.flatMap(nodes)] : [];
const field = (tree: Element) => nodes(tree).find(node => node.type === 'TextField')!;
const props = {
  person: { id: 'a', name: 'Anishk' }, title: 'Anishk (you)', selected: true, disabled: false, editable: true, mode: 'shares', value: '1',
  onToggle() {}, onChange(_value: string) {},
};

function render(extra: Record<string, unknown> = {}, width = 328, fontScale = 1, nameHeight = 23) {
  let call = 0;
  env.useState = () => [call++ === 0 ? width : nameHeight, () => {}];
  env.useWindowDimensions = () => ({ width: width + 32, height: 844, fontScale });
  return SplitPersonRow({ ...props, ...extra });
}

test('editable modes use one compact 112pt input on the first line at 360pt', () => {
  for (const mode of ['exact', 'percent', 'adjustment']) {
    const tree = render({ mode });
    const row = nodes(tree).find(node => node.type === 'PersonRow')!;
    assert.deepEqual(row.props.selection, { role: 'checkbox', checked: true });
    assert.equal(nodes(row).some(node => node.type === 'TextField'), false);
    const [name] = nodes(row.props.titleContent).filter(node => node.type === 'Text');
    assert.equal(name.props.numberOfLines, 1);
    assert.equal(name.props.ellipsizeMode, 'tail');
    const input = field(tree).props;
    const frame = env.StyleSheet.flatten(input.containerStyle);
    assert.deepEqual([frame.position, frame.top, frame.right, frame.width], ['absolute', 10, 35, 112]);
    assert.equal(input.size, 'compact');
    assert.equal(input.keyboardType, 'decimal-pad');
    assert.equal(input.style.textAlign, 'right');
    assert.deepEqual(input.style.fontVariant, ['tabular-nums']);
    assert.equal(tree.children.at(-1).props.style[0].left, 52);
  }
});

test('the field stays aligned to the name in the measured narrow and large-text layouts', () => {
  for (const [width, scale, height] of [[289, 1, 23], [358, 2.4, 55]]) {
    const tree = render({ mode: 'exact' }, width, scale, height);
    const frame = env.StyleSheet.flatten(field(tree).props.containerStyle);
    assert.equal(frame.width, 112);
    assert.equal(frame.position, undefined);
    assert.equal(frame.marginLeft, 52);
    assert.equal(frame.marginTop, 8 - (64 - height) / 2);
    assert.equal(nodes(tree).find(node => node.type === 'PersonRow')!.props.bodyStyle, undefined);
  }
});

test('selection preserves the field slot and disables and clears the unselected input', () => {
  let toggles = 0;
  let changes = 0;
  const tree = render({ selected: false, onToggle: () => toggles++, onChange: () => changes++ });
  const input = field(tree).props;
  assert.equal(input.value, '');
  assert.equal(input.editable, false);
  assert.equal(env.StyleSheet.flatten(input.containerStyle).opacity, 0.4);
  input.onChangeText('5');
  assert.equal(changes, 0);
  nodes(tree).find(node => node.type === 'PersonRow')!.props.onPress();
  assert.equal(toggles, 1);
  assert.equal(field(render({ disabled: true })).props.editable, false);
  assert.equal(field(render({ editable: false })).props.editable, false);
});

test('amount and percent use opposite affixes', () => {
  assert.equal(field(render({ mode: 'exact' })).props.left.children[0], currencySymbol());
  assert.equal(field(render({ mode: 'percent' })).props.right.children[0], '%');
});

test('adjustment signs can be changed without toggling the row, even with the decimal keyboard', () => {
  let value = '20';
  const input = () => field(render({ mode: 'adjustment', value, onChange: (next: string) => value = next })).props;
  input().left.props.onPress();
  assert.equal(value, '-20');
  assert.equal(input().value, '20');
  assert.deepEqual(input().left.children[0].children, ['−', currencySymbol()]);
  input().onChangeText('25.50');
  assert.equal(value, '-25.50');
  input().left.props.onPress();
  assert.equal(value, '25.50');
});

test('paid amounts still keep their own input label and optional remainder action', () => {
  const right = React.createElement('Button', { title: 'Add remainder' });
  const tree = PayerAmountRow({ ...props, right });
  assert.equal(field(tree).props.label, `Paid by Anishk (you) (${currencySymbol()})`);
  assert.ok(nodes(tree).includes(right));
});

test('payer amounts reserve room for eight characters at the current text scale', () => {
  for (const [fontScale, width] of [[1, 144], [1.25, 180]]) {
    env.useWindowDimensions = () => ({ fontScale });
    const input = field(PayerAmountRow({ ...props, value: '99999.99' })).props;
    assert.equal(input.containerStyle.width, width);
    assert.equal(input.value, '99999.99');
    assert.equal(input.left.children[0], currencySymbol());
  }
});

test('shares reserve one tail-ellipsized line for the full self label at 390pt', () => {
  const tree = render({ title: 'Ana QA (you)' }, 358);
  const row = nodes(tree).find(node => node.type === 'PersonRow')!;
  const texts = nodes(row.props.titleContent).filter(node => node.type === 'Text');
  assert.equal(texts.length, 1);
  assert.deepEqual(texts[0].children, ['Ana QA (you)']);
  assert.equal(texts[0].props.numberOfLines, 1);
  assert.equal(texts[0].props.ellipsizeMode, 'tail');
  assert.equal(row.props.bodyStyle.marginRight, 140);
});

test('shares stay inline at 360pt and use accessible 32pt steppers without toggling the person', () => {
  let value = '1.25';
  const input = () => field(render({ value, onChange: (next: string) => value = next, onToggle: () => assert.fail('unexpected toggle') })).props;
  const first = input();
  assert.equal(first.left.props.accessibilityLabel, 'Decrease shares for Anishk (you)');
  assert.equal(first.right.props.accessibilityLabel, 'Increase shares for Anishk (you)');
  assert.equal(first.left.props.diameter, 32);
  assert.equal(first.left.props.style.borderRadius, 16);
  assert.deepEqual(first.frameStyle, { paddingHorizontal: 4, gap: 4 });
  const frame = env.StyleSheet.flatten(first.containerStyle);
  assert.deepEqual([frame.position, frame.width, frame.right], ['absolute', 132, 35]);
  first.right.props.onPress();
  assert.equal(value, '2.25');
  input().left.props.onPress();
  assert.equal(value, '1.25');
  assert.equal(field(render({ value: '0' })).props.left.props.disabled, true);
  assert.equal(field(render({ selected: false })).props.right.props.disabled, true);
  assert.equal(env.StyleSheet.flatten(field(render({}, 305)).props.containerStyle).marginLeft, 52);
});

test('share steppers preserve up to four decimals and reject invalid data', () => {
  assert.equal(stepShare('1.2345', 1), '2.2345');
  assert.equal(stepShare('2.2345', -1), '1.2345');
  assert.equal(stepShare('0.2', -1), '0');
  assert.equal(stepShare('', 1), '1');
  assert.equal(stepShare('0.00001', 1), null);
  assert.equal(stepShare('-1', 1), null);
  assert.equal(stepShare('9'.repeat(40), 1), null);
});
