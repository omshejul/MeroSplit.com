import { componentSource } from './sourceHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { nodes, text, fixture } from './sharedComponentsTestHelpers.ts';

function fields(extra: Record<string, any> = {}) {
  const f = fixture({
    TextInput: 'TextInput', KeyboardInput: 'TextInput', useState: (value: boolean) => [value, () => {}],
    FieldLabel: 'FieldLabel', useId: () => 'field-id', StyleSheet: { create: (v: any) => v }, ...extra,
  });
  const body = componentSource('src/fieldSpacing.ts', 'src/TextField.tsx', 'src/FormFields.tsx');
  return {
    ...f,
    actual: new Function(
      'env',
      `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return {TextField, UPIAddressField, PersonDetailsFields};}`,
    )(f.env),
  };
}

test('TextField keeps input identity/ref and can hide only its visible label inside a titled dialog', () => {
  const f = fields(), ref = { current: null };
  const normal = f.actual.TextField({ label: 'Name', ref });
  const input = f.find(normal, n => n.type === 'TextInput');
  assert.equal(input.props.nativeID, 'field-id');
  assert.equal(input.props.accessibilityLabel, 'Name');
  assert.equal(input.props.ref, ref);
  assert.equal(nodes(normal).some(n => n.type === 'FieldLabel'), true);
  const hidden = f.actual.TextField({ label: 'Name', hideLabel: true, value: 'Draft' });
  assert.equal(nodes(hidden).some(n => n.type === 'FieldLabel'), false);
  assert.equal(f.find(hidden, n => n.type === 'TextInput').props.value, 'Draft');
});

test('web TextFields with accessories draw focus on the frame and keep the error border', () => {
  const css = readFileSync(new URL('../src/webFocus.css', import.meta.url), 'utf8');
  assert.match(css, /\[data-focus-on-frame\] > :is\(input, textarea\):focus-visible\s*{\s*outline: none !important;/);

  const useUI = () => ({ ui: { field: { borderWidth: 2 } }, palette: { accent: 'accent', negative: 'negative' } });
  const web = fields({ Platform: { OS: 'web' }, useUI, useState: () => [true, () => {}] });
  const native = fields({ useUI });
  const label = 'Search bills';
  for (const accessory of [{ left: 'Search icon' }, { right: 'Clear button' }]) {
    const tree = web.actual.TextField({ label, ...accessory });
    const frame = web.find(tree, node => node.props.dataSet?.focusOnFrame === '');
    assert.equal(frame.children[1].type, 'TextInput');
    assert.deepEqual(frame.props.style[0][2], { borderColor: 'accent' });
    const invalid = web.actual.TextField({ label, ...accessory, error: 'Invalid search' });
    assert.deepEqual(web.find(invalid, node => node.props.dataSet?.focusOnFrame === '').props.style[0][2], { borderColor: 'negative' });
    assert.ok(!nodes(native.actual.TextField({ label, ...accessory })).some(node => node.props.dataSet));
  }
  assert.ok(!nodes(web.actual.TextField({ label })).some(node => node.props.dataSet));
});

test('Description uses a centered visual placeholder on iOS and preserves its native placeholder label', () => {
  const f = fields({ Platform: { OS: 'ios' }, useUI: () => ({
    ui: { field: { paddingHorizontal: 20, borderWidth: 2 } }, palette: { muted: 'muted' },
  }) });
  const props = { label: 'Description', placeholder: 'What was it for?', centerPlaceholder: true };
  let tree = f.actual.TextField({ ...props, value: '' });
  const field = f.find(tree, node => node.type === 'TextInput');
  const overlay = f.find(tree, node => node.props['aria-hidden']);
  assert.equal(field.props.placeholder, props.placeholder);
  assert.equal(field.props.placeholderTextColor, 'transparent');
  assert.equal(overlay.props.pointerEvents, 'none');
  assert.equal(overlay.props.style[1].justifyContent, 'center');
  assert.equal(overlay.props.style[2].paddingHorizontal, 22);
  assert.equal(text(overlay), props.placeholder);
  tree = f.actual.TextField({ ...props, value: 'Lunch' });
  assert.ok(!nodes(tree).some(node => node.props['aria-hidden']));
});

test('UPIAddressField centralizes keyboard/capitalization/length while preserving controlled input callbacks', () => {
  const f = fields();
  const change = () => {};
  const tree = f.actual.UPIAddressField({ label: 'UPI ID', value: 'asha@bank', onChangeText: change, editable: false });
  assert.equal(tree.props.keyboardType, 'email-address');
  assert.equal(tree.props.autoCapitalize, 'none');
  assert.equal(tree.props.maxLength, 254);
  assert.equal(tree.props.onChangeText, change);
  assert.equal(tree.props.editable, false);
});

test('PersonDetailsFields preserve separate name and email values, labels, locks and callbacks', () => {
  const f = fields(), nameChanged = () => {}, emailChanged = () => {};
  const tree = f.actual.PersonDetailsFields({
    name: { label: 'Their name', value: 'Asha', onChangeText: nameChanged, autoFocus: true },
    email: { label: 'Optional email', value: 'asha@example.invalid', onChangeText: emailChanged, editable: false },
  });
  const children = nodes(tree);
  assert.equal(children.find(n => n.props.label === 'Their name')!.props.onChangeText, nameChanged);
  assert.equal(children.find(n => n.props.label === 'Optional email')!.props.onChangeText, emailChanged);
  assert.equal(children.find(n => n.props.label === 'Optional email')!.props.editable, false);
});
