import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as routes from '../src/routes.ts';
import { StackActions, CommonActions, nodes, navigationHarness, sceneHarness } from './nativeNavigationTestHelpers.ts';

for (const lock of ['global', 'local'] as const) for (const destination of ['group', 'cross-group'] as const) {
  test(`app ${destination} navigation respects ${lock} payment lock and returns only after release`, () => {
    const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('settle');
    const key = h.navigation().route.key!, original = h.state();
    const scene = sceneHarness('settle', h.apply, key, () => h.navigation().route.key === key);
    let tree = scene.render();
    if (lock === 'global') scene.blocked(true); else nodes(tree).find(node => node.type === 'Lock').props.value(true);
    scene.render(); h.intercept(scene.remove);
    h.navigation().go('group', destination === 'cross-group' ? { groupId: 'other' } : undefined);
    scene.render(); scene.flush();
    assert.equal(h.state(), original, 'generic go/popTo/reset must not remove a locked payment scene');
    if (lock === 'global') scene.blocked(false); else nodes(scene.render()).find(node => node.type === 'Lock').props.value(false);
    scene.render(); scene.flush();
    assert.equal(h.navigation().route.name, 'group');
    assert.equal(h.navigation().route.params.groupId, destination === 'cross-group' ? 'other' : 'g');
  });
}

test('a deferred save completion cannot remove another screen after focus or account changes', () => {
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('settle');
  const key = h.navigation().route.key!;
  const scene = sceneHarness('settle', h.apply, key, () => h.navigation().route.key === key);
  scene.blocked(true); scene.render(); h.intercept(scene.remove); h.navigation().go('group'); scene.render(); scene.flush();
  h.apply(CommonActions.reset({ index: 0, routes: [{ name: 'home', params: { tab: 'Groups' } }] }));
  const other = h.state(); scene.blocked(false); scene.focus(false); scene.render(); scene.flush();
  scene.focus(true); scene.render(); scene.flush();
  assert.equal(h.state(), other); assert.equal(scene.dispatched.length, 0, 'a stale completion has no current scene to remove');
});

test('committed bill completion waits for both locks and retains the real parent route', () => {
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); const groupKey = h.navigation().route.key;
  h.navigation().go('expense', { expenseId: null }); const key = h.navigation().route.key!;
  const scene = sceneHarness('expense', h.apply, key, () => h.navigation().route.key === key);
  scene.blocked(true); nodes(scene.render()).find(node => node.type === 'Lock').props.value(true); scene.render();
  scene.rendered.at(-1)[2](); scene.render(); h.intercept(scene.remove); h.navigation().go('group'); scene.render(); scene.flush();
  assert.equal(h.navigation().route.name, 'expense');
  scene.blocked(false); scene.render(); scene.flush(); assert.equal(h.navigation().route.name, 'expense');
  nodes(scene.render()).find(node => node.type === 'Lock').props.value(false); scene.render(); scene.flush();
  assert.equal(h.navigation().route.key, groupKey); assert.equal(scene.dispatched.length, 1);
});

test('a deferred generic action still asks to discard an uncommitted bill after locks release', () => {
  const scene = sceneHarness(); scene.blocked(true); scene.render(); scene.remove({ ...StackActions.popTo('group'), appNavigation: true });
  scene.render(); scene.flush(); assert.equal(scene.dispatched.length, 0);
  scene.blocked(false); scene.render(); scene.flush(); const tree = scene.render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog').props.visible, true); assert.equal(scene.dispatched.length, 0);
});

test('actual payment Save commits before returning and waits for app and form locks', async () => {
  const h = navigationHarness();
  h.navigation().go('group', { groupId: 'g' });
  h.navigation().go('settle');
  const key = h.navigation().route.key!, scene = sceneHarness('settle', h.apply, key, () => h.navigation().route.key === key);
  nodes(scene.render()).find(node => node.type === 'Lock').props.value(true);
  scene.render();
  h.intercept(scene.remove);
  const source = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'savePayment') declaration = node; ts.forEachChild(node, visit); }
  visit(source);
  let committed = false;
  const completion = h.navigation();
  const save = new Function(
    'env',
    `with(env){ const radii = env.radii ?? { sheet: 24 };` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${ts.transpile(declaration!.getText(source), {
      target: ts.ScriptTarget.ES2022,
    })};return savePayment;}`,
  )({
    selected: { group: { archived: false } },
    selfId: 'self',
    pending: [],
    session: null,
    uuid: () => 'payment-id',
    groupId: 'g',
    command: (_method: string, path: string, body: any) => ({ path, body }),
    queue: async (command: any, _replacing: unknown, _attachment: unknown, onQueued: () => void) => {
      assert.equal(command.path, '/groups/g/settlements');
      assert.equal(command.body.id, 'payment-id');
      committed = true;
      onQueued();
    },
    navigation: { complete: (name: routes.Screen) => { assert.equal(committed, true); completion.complete(name); } },
    perform: async (work: () => Promise<void>) => {
      scene.blocked(true);
      scene.render();
      try { await work(); } finally { scene.blocked(false); scene.render(); scene.flush(); }
    },
  });
  await save({ sender: 'self', recipient: 'other', amount: '100' });
  assert.equal(h.navigation().route.key, key, 'form saving remains a removal boundary after App.perform finishes');
  nodes(scene.render()).find(node => node.type === 'Lock').props.value(false);
  scene.render();
  scene.flush();
  assert.deepEqual(h.names(), ['home', 'group']);
});

test('an old completion cannot navigate a different current route or a later account', () => {
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('settle');
  const old = h.navigation();
  h.navigation().go('group', { groupId: 'other' }); const other = h.state();
  old.complete('group'); assert.equal(h.state(), other);
  h.reset({ name: 'home', params: { tab: 'Groups' } }); const account = h.state();
  old.complete('group', { groupId: 'g' }); assert.equal(h.state(), account);
});

test('pending draft discard accepts one action and never redispatches after losing focus', async () => {
  for (const loseFocus of [false, true]) {
    const h = sceneHarness();
    h.render();
    h.remove({ type: 'GO_BACK' });
    let tree = h.render();
    let clears = 0, finish!: (value: boolean) => void;
    nodes(tree).find(node => node.type === 'DraftDiscard').props.value.current = () => { clears++; return new Promise(resolve => { finish = resolve; }); };
    const button = nodes(tree).find(node => node.type === 'Button');
    button.props.onPress();
    button.props.onPress();
    assert.equal(clears, 1, 'only one persistence operation may own a removal');
    const busy = h.render();
    assert.equal(nodes(busy).find(node => node.type === 'KeyboardDialog').props.dismissable,false);
    nodes(busy).find(node => node.type === 'CancelDialogActions').props.onCancel();
    assert.equal(nodes(h.render()).find(node => node.type === 'KeyboardDialog').props.visible,true);
    if (loseFocus) { h.focus(false); h.render(); }
    finish(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.dispatched.length, loseFocus ? 0 : 1);
    assert.equal(nodes(h.render()).find(node => node.type === 'KeyboardDialog').props.visible,false);
  }
});

test('one completed discard cannot navigate a scene that lost focus while storage was pending', async () => {
  const h = sceneHarness(); h.render(); h.remove({ type:'GO_BACK' }); const tree = h.render();
  let finish!: (value:boolean)=>void;
  nodes(tree).find(node => node.type === 'DraftDiscard').props.value.current = () => new Promise(resolve => { finish = resolve; });
  nodes(tree).find(node => node.type === 'Button').props.onPress(); h.focus(false); h.render(); finish(true);
  await new Promise(resolve => setImmediate(resolve)); assert.equal(h.dispatched.length,0);
});
