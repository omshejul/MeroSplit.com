import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { cardLayout, switchThumb } from '../src/theme.ts';
function control(initial: boolean, os = 'native') {
  const values: any[] = [], effects: (() => void)[] = [], dependencies: any[][] = [];
  let cursor = 0;
  const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) };
  const reactElement = React.createElement;
  const parse = (name: string) => ts.createSourceFile(name, readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const shared = parse('SwitchRow.tsx');
  assert.ok(shared.statements.some(node => ts.isImportDeclaration(node) && node.moduleSpecifier.getText(shared) === "'react-native'"
    && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)
    && node.importClause.namedBindings.elements.some(item => item.name.text === 'Switch')), 'use the core native Switch');
  const sources = [shared, parse('NotificationSwitch.tsx')];
  const body = sources.flatMap(source => source.statements.filter(node => !ts.isImportDeclaration(node))
    .map(node => node.getText(source).replace(/^export (?:default )?/, ''))).join('\n');
  React.createElement = (type, props, ...children) => (typeof type === 'function' ? type(props) : reactElement(type, props, ...children));
  const component = new Function('env', `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};
    return NotificationSwitch;}`)({
    React,
    Platform: { OS: os },
    View: 'View',
    Text: 'Text',
    Switch: 'Switch',
    switchThumb, cardLayout, disabledOpacity: 0.4, useCardRow: () => undefined,
    ListRow: 'ListRow',
    Icon: 'Icon',
    Button: 'Button',
    useUI: () => ({ ui: { caption: { color: '#BDB2C8' } }, palette: { outline: '#888', accent: '#08f' } }),
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in values)) values[i] = initial;
      return [values[i], (value: any) => { values[i] = typeof value === 'function' ? value(values[i]) : value; }];
    },
    useRef: (initial: any) => { const i = cursor++; return values[i] ??= { current: initial }; },
    useEffect: (effect: () => void, deps: any[]) => {
      const i = cursor++;
      if (!dependencies[i] || deps.some((v, j) => v !== dependencies[i][j])) { dependencies[i] = deps; effects.push(effect); }
    },
  });
  const calls: boolean[] = [];
  const props = { checked: initial, disabled: false, label: 'Email notifications', icon: 'mail', onChange: (value: boolean) => calls.push(value) };
  const render = () => { cursor = 0; const tree = component(props); effects.splice(0).forEach(fn => fn()); return tree; };
  return { render, calls, props };
}
function nodes(tree: any): any[] {
  return Array.isArray(tree)
    ? tree.flatMap(nodes)
    : tree && typeof tree === 'object' ? [tree, ...(tree.children ?? []).flatMap(nodes), ...nodes(tree.props?.trailing), ...nodes(tree.props?.children)] : [];
}
function switchValue(tree: any) {
  const row = nodes(tree).find(n => n.props?.accessibilityRole === 'switch');
  return row?.props.accessibilityState.checked ?? nodes(tree).find(n => n.type === 'Switch')?.props.value;
}
for (const initial of [true, false]) test(`the entire notification row toggles ${initial ? 'off' : 'on'} immediately while its parent is unchanged`, () => {
  const app = control(initial); let tree = app.render();
  const row = nodes(tree).find(n => n.props?.onPress);
  assert.ok(row, 'tapping the notification row must invoke its toggle');
  row.props.onPress(); tree = app.render();
  assert.equal(switchValue(tree), !initial, 'visible value must change before the parent/save returns');
  assert.deepEqual(app.calls, [!initial]);
  nodes(tree).find(n => n.props?.onPress).props.onPress();
  assert.equal(switchValue(app.render()), initial);
  assert.deepEqual(app.calls, [!initial, initial]);
});

test('switch descriptions can wrap independently of the label and keep the switch centered', () => {
  const app = control(false);
  const description = 'Link sign-ins with the same verified email.';
  Object.assign(app.props, { description });
  const tree = nodes(app.render());
  const helper = tree.find(node => node.children.includes(description));
  assert.equal(helper.props.numberOfLines, undefined);
  assert.equal(tree.find(node => node.type === 'Switch').props.style[0].alignSelf, 'center');
  assert.equal(tree.find(node => node.children.includes(app.props.label)).props.numberOfLines, 1);
});

test('disabled notification helpers keep their muted color at full opacity', () => {
  const app = control(false);
  const description = 'Use the app to get push notifications.';
  Object.assign(app.props, { disabled: true, description });
  const tree = nodes(app.render());
  assert.deepEqual(tree.find(node => node.children.includes(description)).props.style, { color: '#BDB2C8' });
  assert.equal(tree.find(node => node.children.includes(app.props.label)).props.style.at(-1).opacity, 0.4);
  assert.equal(tree.find(node => node.type === 'Button').props.style.at(-1).opacity, 1);
  assert.equal(tree.find(node => node.type === 'Switch').props.disabled, true);
});
test('disabled rows never change and later authoritative values reconcile the control', () => {
  const app = control(false); app.render(); app.props.disabled = true;
  const tree = app.render(); const row = nodes(tree).find(n => n.props?.onPress); row?.props.onPress();
  assert.deepEqual(app.calls, []); assert.equal(switchValue(app.render()), false);
  app.props.checked = true; app.render(); assert.equal(switchValue(app.render()), true);
});

test('native switch is interactive, named and independent of the label hit target', () => {
  const app=control(false);
  let tree=app.render();
  assert.equal(tree.props.onPress,undefined,'native switch must not sit inside another press handler');
  let native=nodes(tree).find(n=>n.type==='Switch');
  assert.ok(native);
  assert.equal(native.props.accessibilityLabel,'Email notifications');
  assert.equal(native.props.disabled,false);
  native.props.onValueChange(true);
  tree=app.render();
  assert.equal(switchValue(tree),true);
  assert.deepEqual(app.calls,[true]);
  nodes(tree).find(n=>n.type==='Switch').props.onValueChange(true);
  assert.deepEqual(app.calls,[true],'duplicate native events must not write twice');
  nodes(tree).find(n=>n.type==='Switch').props.onValueChange(false);
  assert.equal(switchValue(app.render()),false);
  assert.deepEqual(app.calls,[true,false]);
  app.props.disabled=true;
  nodes(app.render()).find(n=>n.type==='Switch').props.onValueChange(true);
  assert.deepEqual(app.calls,[true,false]);
  const label=nodes(tree).find(n=>n.type==='Button');
  assert.equal(label.props.accessible,false);
  assert.equal(label.props.tabIndex,-1);
});
test('controlled security settings wait for their owner for native and label changes', () => {
  const controlled=control(false);
  Object.assign(controlled.props,{immediate:false});
  let tree=controlled.render();
  nodes(tree).find(n=>n.type==='Switch').props.onValueChange(true);
  assert.equal(switchValue(controlled.render()),false);
  assert.deepEqual(controlled.calls,[true]);
  nodes(tree).find(n=>n.props?.onPress).props.onPress();
  assert.equal(switchValue(controlled.render()),false);
  assert.deepEqual(controlled.calls,[true,true]);
});

test('the web switch uses the white thumb on both accent and neutral tracks', () => {
  for (const isOn of [true, false]) {
    const { props } = nodes(control(isOn, 'web').render()).find(node => node.type === 'Switch');
    assert.equal(props.value, isOn);
    assert.equal(props.thumbColor, switchThumb);
    assert.equal(props.activeThumbColor, switchThumb);
    assert.deepEqual(props.trackColor, { true: '#08f', false: '#888' });
  }
});
