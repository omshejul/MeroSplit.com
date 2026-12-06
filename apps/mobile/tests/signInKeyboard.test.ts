import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { signInTopPadding } from '../src/authLayoutMetrics.ts';
import { React, nodes, one, keyboardBoundary, layout, density, top, fullHeight, keyboardY, event, flat, avoid } from './signInKeyboardTestHelpers.ts';

function chatViewport(os: string, top: number) {
  const host = keyboardBoundary(os);
  const source = ts.createSourceFile(
    'BillChatScreen.tsx',
    readFileSync(new URL('../src/BillChatScreen.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const screen = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'BillChatScreen') as ts.FunctionDeclaration;
  const expression = screen.body!.statements.find(ts.isReturnStatement)!.expression!;
  const returned = (ts.isParenthesizedExpression(expression) ? expression.expression : expression) as ts.JsxElement;
  const root = ts.factory.createJsxSelfClosingElement(returned.openingElement.tagName, undefined, returned.openingElement.attributes);
  const viewport = screen.body!.statements.find(
    n => ts.isVariableStatement(n) && n.declarationList.declarations.some(d => d.name.getText(source) === 'Viewport'),
  );
  const code = `${viewport?.getText(source) ?? ''}\nconst tree=${ts.createPrinter().printNode(ts.EmitHint.Unspecified, root, source)};return tree;`;
  const tree = new Function('env', `with(env){${ts.transpile(code, {target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React})}}`)(
    withSharedUI({ React, Platform: {OS:os}, KeyboardAvoidingView:host.KAV, View:'View', insets:{top} }),
  );
  return {...host,tree};
}

test('chat composer stays above Android IME, restores on hide and avoids double shrink', async () => {
  const top=35, bottom=24, header=56, window=800, keyboardTop=470, original=window-top-bottom-header;
  const host=chatViewport('android',top), node=host.tree;
  let instance:any, available=original;
  if(node.type===host.KAV){
    instance=new host.KAV({...node.props,children:'chat list and composer'});instance.componentDidMount();
    await instance._onLayout({persist(){},nativeEvent:{layout:{x:0,y:header,width:390,height:original}}});
    instance._onKeyboardChange({duration:0,endCoordinates:{screenY:keyboardTop}});await instance._updateBottomIfNecessary();
    const style=flat(instance.render().props.style);available=(style.height??original)-(style.paddingBottom??0);
  }
  const composerBottom=top+header+available;
  assert.ok(composerBottom<=keyboardTop,`Chat composer bottom ${composerBottom} is hidden behind keyboard starting at ${keyboardTop}`);
  assert.equal(composerBottom,keyboardTop,'No extra bottom gap');
  const resized=keyboardTop-top-header;
  await instance._onLayout({persist(){},nativeEvent:{layout:{x:0,y:header,width:390,height:resized}}});
  await instance._updateBottomIfNecessary();
  const resizedStyle=flat(instance.render().props.style);
  assert.equal((resizedStyle.height??resized)-(resizedStyle.paddingBottom??0),resized,'OS-resized windows must not shrink twice');
  instance._onKeyboardChange(null);
  await instance._updateBottomIfNecessary();
  assert.equal(flat(instance.render().props.style).height,undefined);
  assert.equal(flat(instance.render().props.style).paddingBottom??0,0);
  instance.componentWillUnmount();
  assert.equal(host.listeners.size,0);
});

test('chat keeps the existing iOS/web viewport without a second keyboard boundary',()=>{
  for (const os of ['ios', 'web']) {
    const { tree } = chatViewport(os, 35);
    assert.equal(tree.type, 'View');
    assert.equal(tree.props.behavior, undefined);
    assert.equal(flat(tree.props.style).flex, 1);
  }
});

test('actual sign-in viewport is constrained above the observed Android IME by installed RN geometry', async (t) => {
  const host = layout('android', top), child = { type: 'EmailForm', props: {}, children: [] };
  let tree = host.render({ children: child, busy: false });
  const before = one(tree, 'signin-viewport');
  before.props.onLayout(event(fullHeight));
  tree = host.render({ children: child, busy: false });
  const { available, instance } = await avoid(host, tree, fullHeight, keyboardY);
  t.diagnostic(
    JSON.stringify({
      scenario: 'observed-short-Android-frame',
      beforeBottomPx: 1857,
      predictedViewportBottomPx: (top + available) * density,
      IMETopPx: 1048,
      topSafeAreaPx: 109,
    }),
  );
  assert.ok(top + available <= keyboardY + 0.001, `Viewport bottom${(top + available) * density}px overlaps IME1048px`);
  assert.ok(available > 0);
  before.props.onLayout(event(available));
  tree = host.render({ children: child, busy: false });
  assert.ok(nodes(tree).includes(child), 'Keep the same input/form child mounted');
  assert.equal(nodes(tree).find(n => n.type === 'ScrollView')!.props.keyboardShouldPersistTaps, 'handled');
  assert.deepEqual([...host.listeners.keys()], ['keyboardDidHide', 'keyboardDidShow']);
  instance.componentWillUnmount();
  assert.equal(host.listeners.size, 0);
});

test('Android keyboard viewport remeasures centering, scrolls enlarged content, restores and avoids double shrink', async () => {
  const host = layout('android', top), props = { children: 'form', busy: false };
  let tree = host.render(props);
  one(tree, 'signin-viewport').props.onLayout(event(fullHeight));
  tree = host.render(props);
  const { available, instance } = await avoid(host, tree, fullHeight, keyboardY);
  assert.ok(instance, 'Android needs an active keyboard boundary');
  for (const contentHeight of [240, 520, 960]) {
    one(tree, 'signin-group').props.onLayout(event(contentHeight));
    one(tree, 'signin-viewport').props.onLayout(event(available));
    tree = host.render(props);
    const scroll = nodes(tree).find(n => n.type === 'ScrollView')!;
    assert.equal(scroll.props.contentContainerStyle.paddingTop, signInTopPadding(available, contentHeight));
    assert.equal(scroll.props.contentContainerStyle.flexGrow, 1);
    assert.equal(scroll.props.keyboardDismissMode, 'none');
    const scrollRange = Math.max(
      0,
      scroll.props.contentContainerStyle.paddingTop + contentHeight + scroll.props.contentContainerStyle.paddingBottom - available,
    );
    assert.ok(
      scrollRange + available >= scroll.props.contentContainerStyle.paddingTop + contentHeight,
      'The final action remains reachable by scrolling at larger font sizes',
    );
  }
  // If native resize later arrives, let real RN recompute its avoidance instead
  // of subtracting the IME height a second time.
  await instance._onLayout(event(keyboardY - top));
  const resized = flat(instance.render().props.style);
  assert.equal((resized.height ?? (keyboardY - top)) - (resized.paddingBottom ?? 0), keyboardY - top);
  instance._onKeyboardHide(null);
  await instance._updateBottomIfNecessary();
  const restored = flat(instance.render().props.style);
  assert.equal(restored.paddingBottom ?? 0, 0);
  one(tree, 'signin-viewport').props.onLayout(event(fullHeight));
  tree = host.render(props);
  const scroll = nodes(tree).find(n => n.type === 'ScrollView')!;
  assert.equal(scroll.props.contentContainerStyle.paddingTop, signInTopPadding(fullHeight, 960));
  instance.componentWillUnmount();
});

test('iOS and web keep their existing viewport, safe insets, back action and visualViewport lifecycle', () => {
  for (const os of ['ios', 'web']) {
    const handlers = new Map<string, Function>();
    let backs = 0;
    const vv = {
      height: 500,
      addEventListener: (name: string, fn: Function) => handlers.set(name, fn),
      removeEventListener: (name: string) => handlers.delete(name),
    };
    const host = layout(os, 20, vv), props = { children: 'original form', busy: true, onBack: () => backs++ };
    let tree = host.render(props);
    tree = host.render(props);
    assert.equal(nodes(tree).some(n => n.type === host.KAV), false, 'Do not add another keyboard boundary on iOS or web');
    const viewport = one(tree, 'signin-viewport');
    assert.equal(viewport.type, 'View');
    assert.equal(viewport.props.style.flex, 1);
    assert.equal(viewport.props.style.maxHeight, os === 'web' ? 456 : undefined);
    assert.equal(nodes(tree).find(n => n.type === 'ScrollView')!.props.keyboardDismissMode, 'on-drag');
    const back = nodes(tree).find(n => n.type === 'IconAction')!;
    assert.equal(back.props.disabled, true);
    back.props.onPress();
    assert.equal(backs, 1);
    assert.equal(handlers.size, os === 'web' ? 1 : 0);
    host.cleanup();
    assert.equal(handlers.size, 0);
  }
});
