import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { hooks, production } from './motionFixtures.ts';

function component(file: string, name: string, env: Record<string, unknown>) {
  const source = ts.createSourceFile(
    file,
    readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let code = '';
  function find(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name)
      code = node.getText(source).replace(/^export (?:default )?/, '');
    ts.forEachChild(node, find);
  }
  find(source);
  assert.ok(code);
  return new Function(
    'env',
    `with(env) { ${ts.transpile(code, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })}; return ${name}; }`,
  )(withSharedUI(env));
}

const React = { createElement: (type: unknown, props: any, ...children: unknown[]) => ({ type, props, children }) };

test('Details open a dialog without expanding or shifting the surrounding row', () => {
  const h = hooks();
  const DetailDialog = component('DetailDialog.tsx', 'DetailDialog', {
    React: { ...React, Fragment: 'Fragment' },
    ...h.React,
    View: 'View',
    SettingsRow: 'SettingsRow',
    KeyboardDialog: 'KeyboardDialog',
    Dialog: { Title: 'Title', Actions: 'Actions' },
    DialogScrollBody: 'Body',
    Button: 'Button',
  });
  const child = { retainedIdentity: true },
    render = (busy = false) => h.render(() => DetailDialog({ title: 'Details', children: child, busy }));
  let tree = render().flat(Infinity);
  assert.equal(tree[1].props.visible, false);
  assert.equal(tree[0].props.accessibilityState, undefined);
  tree[0].props.onPress();
  tree = render().flat(Infinity);
  assert.equal(tree[1].props.visible, true);
  assert.equal(tree[1].children.flat(Infinity)[1].children[0].children[0], child);
  render(true).flat(Infinity)[1].props.onDismiss();
  assert.equal(render(true).flat(Infinity)[1].props.visible, true);
  render().flat(Infinity)[1].props.onDismiss();
  assert.equal(render().flat(Infinity)[1].props.visible, false);
});

test('tab actions, selected semantics and the highlight update immediately, until account actions are locked', () => {
  const calls: string[] = [];
  const TabButton = component('AppNavigation.tsx', 'TabButton', {
    React,
    Button: 'Button',
    Platform: { OS: 'native' },
    View: 'View',
    Text: 'Text',
    Icon: 'Icon',
    styles: {},
    StyleSheet: { absoluteFill: {} },
    radii: {},
    useUI: () => ({ palette: {} }),
  });
  const tree = TabButton({
    item: { value: 'Activity', label: 'Activity', icon: 'history' },
    selected: true,
    busy: false,
    onSelect: (value: string) => calls.push(value),
  });
  tree.props.onPress();
  assert.deepEqual(calls, ['Activity']);
  assert.deepEqual(tree.props.accessibilityState, { selected: true });
  assert.ok(!tree.props.disabled);
  assert.equal(tree.children[0].type, 'View');
  const busy = TabButton({
    item: { value: 'Groups' },
    selected: false,
    busy: true,
    onSelect: (value: string) => calls.push(value),
  });
  assert.ok(busy.props.disabled);
  assert.deepEqual(busy.props.accessibilityState, { selected: false });
  assert.equal(busy.children[0], false);
  assert.deepEqual(calls, ['Activity']);
});

test('web Framer transitions retarget current progress and settle immediately for reduced motion', () => {
  const h = hooks(), animations: any[] = [];
  class Value { current: number; constructor(value: number) { this.current = value; } setValue(value: number) { this.current = value; } }
  const api = production({
    React: h.React, Animated: { Value }, motionDuration: { feedback: 180 },
    Framer: { animate(from: number, target: number, options: any) {
      const animation = { from, target, options, stopped: false, stop() { this.stopped = true; } };
      animations.push(animation);
      return animation;
    } },
  }, 'motion.web.ts');
  const render = (target: number, enabled = true) => h.render(() => api.useMotionValue(target, enabled)) as Value;
  const value = render(0); assert.equal(animations.length, 0);
  render(1); animations[0].options.onUpdate(0.4); assert.equal(value.current, 0.4);
  render(0); assert.equal(animations[0].stopped, true); assert.equal(animations[1].from, 0.4);
  render(0, false); assert.equal(value.current, 0); assert.equal(animations[1].stopped, true);
  render(0, true); assert.equal(animations.length, 2);
  render(1); h.unmount(); assert.equal(animations[2].stopped, true);
});
