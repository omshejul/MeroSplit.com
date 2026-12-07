import { readAppSource } from './appSource.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const React = {
  createElement: (type: any, props: any, ...children: any[]) =>
    typeof type === 'function' ? type(props) : { type, props: props ?? {}, children },
};
const source = readFileSync(new URL('../src/HomeCreateButton.tsx', import.meta.url), 'utf8')
  .replace(/^import .*$/mg, '').replace('export default ', '');
const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });

test('The inline create action delegates sizing and feedback to the shared Button', () => {
  const render = new Function('env', `with(env){${code};return HomeCreateButton;}`)({
    React, Button: 'Button', Icon: 'Icon', Text: 'Text', View: 'View', StyleSheet: { create: (value: unknown) => value },
    radii: { control: 12, button: 8 }, useUI: () => ({ palette: { accent: 'accent', soft: 'soft' }, ui: {} }),
  });
  for (const direct of [false, true]) {
    let clicks = 0;
    const onPress = () => clicks++;
    const normal = render({ direct, disabled: false, onPress });
    const disabled = render({ direct, disabled: true, onPress });
    const label = direct ? 'Add person' : 'New group';
    assert.equal(normal.type, 'Button');
    assert.equal(normal.props.title, label);
    assert.equal(normal.props.kind, 'tonal');
    assert.equal(normal.props.icon, 'add');
    assert.equal(normal.props.style, undefined);
    assert.equal(disabled.props.style, undefined);
    assert.equal(disabled.props.disabled, true);
    normal.props.onPress();
    assert.equal(clicks, 1);
  }
});

const app = ts.createSourceFile('App.tsx', readAppSource(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(predicate: (node: ts.Node) => boolean) {
  let found: ts.Node | undefined;
  function visit(node: ts.Node) { if (!found && predicate(node)) found = node; if (!found) ts.forEachChild(node, visit); }
  visit(app); assert.ok(found); return found!;
}

test('Create footer keeps the existing route, appears on Groups/People only, and removes obsolete overlay padding', () => {
  const declaration = find(
    (node) => ts.isVariableDeclaration(node) && node.name.getText(app) === 'showCreate',
  ) as ts.VariableDeclaration;
  const show = new Function(
    'screen',
    'tab',
    'direct',
    'showArchived',
    'showHidden',
    `return ${declaration.initializer!.getText(app)}`,
  );
  for (const screen of ['home', 'group', 'create', 'members', 'billChat', 'login'])
    for (const tab of ['Groups', 'Friends', 'Activity', 'Account'])
      for (const archived of [false, true])
        for (const hidden of [false, true]) {
          assert.equal(
            show(screen, tab, tab === 'Friends', archived, hidden),
            screen === 'home' && (tab === 'Friends' || (tab === 'Groups' && !archived && !hidden)),
          );
        }
  const createRow = find(
    (node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'HomeCreateButton',
  ) as ts.JsxSelfClosingElement;
  const scrollView = find(
    (node) =>
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(app) === 'ScrollView' &&
      node.getText(app).includes(createRow.getText(app)),
  );
  assert.ok(createRow.pos < scrollView.getEnd());
  const groupList = find((node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'GroupList');
  const archiveLink = find((node) => ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'HomeListActions');
  assert.ok(groupList.end < createRow.pos && createRow.end < archiveLink.pos);
  assert.ok(createRow.parent.parent.parent === archiveLink.parent, 'the footer card follows New group inside the scroll view');
  assert.match((scrollView as ts.JsxElement).openingElement.getText(app), /maintainVisibleContentPosition/);
  assert.doesNotMatch((scrollView as ts.JsxElement).openingElement.getText(app), /bottomClearance=/);
  const press = createRow.attributes.properties.find(
    (p) => ts.isJsxAttribute(p) && p.name.getText(app) === 'onPress',
  ) as ts.JsxAttribute;
  const calls: string[] = [];
  new Function('navigate', `return ${(press.initializer as ts.JsxExpression).expression!.getText(app)}`)((name: string) =>
    calls.push(name),
  )();
  assert.deepEqual(calls, ['create']);
  const padding = find(
    (node) =>
      ts.isJsxAttribute(node) && node.name.getText(app) === 'contentContainerStyle' && node.getText(app).includes('showAddBill'),
  ) as ts.JsxAttribute;
  const clearance = find(
    (node) => ts.isVariableDeclaration(node) && node.name.getText(app) === 'addBillScrollClearance',
  ) as ts.VariableDeclaration;
  const styles = new Function(
    'showAddBill',
    'pageContentStyle',
    'screen',
    'homeBottomPadding',
    `const ${clearance.getText(app)}; return ${(padding.initializer as ts.JsxExpression).expression!.getText(app)}`,
  );
  assert.equal(styles(false, {}, 'home', 98)[2].paddingBottom, 98);
  assert.equal(styles(true, {}, 'group')[1].paddingBottom, 120);
});

test('stack floating actions report their entire overlay including bottom safe area', () => {
  const source = readFileSync(new URL('../src/FloatingActionContainer.tsx', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '')
    .replace('export default ', '');
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const render = new Function('env', `with(env){${code};return FloatingActionContainer;}`)({
    React,
    Platform: { OS: 'ios', Version: 27 },
    BottomSafeArea: 'BottomSafeArea',
    View: 'View',
    pageWidthStyle: {},
  });
  let height = 0;
  const tree = render({
    home: false,
    children: 'Add expense',
    onHeight: (value: number) => {
      height = value;
    },
  });
  assert.equal(tree.type, 'BottomSafeArea');
  assert.equal(tree.children[0].props.onLayout, undefined);
  tree.props.onLayout({ nativeEvent: { layout: { height: 196 } } });
  assert.equal(height, 196);
});
