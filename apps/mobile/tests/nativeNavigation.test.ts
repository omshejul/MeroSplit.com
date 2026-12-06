import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import * as routes from '../src/routes.ts';

// Real router/state and URL codec, with only the native rendering boundary supplied.
const native = createRequire(import.meta.url).resolve('@react-navigation/native/package.json');
const core = createRequire(native).resolve('@react-navigation/core/package.json');
const { StackRouter, StackActions, CommonActions } = await import(pathToFileURL(createRequire(core).resolve('@react-navigation/routers')).href);
const { getStateFromPath } = await import(pathToFileURL(join(dirname(core), 'lib/module/getStateFromPath.js')).href);
const { getPathFromState } = await import(pathToFileURL(join(dirname(core), 'lib/module/getPathFromState.js')).href);
const source = ts.createSourceFile('AppStack.tsx', readFileSync(new URL('../src/AppStack.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const code = ts.transpile(source.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)).map(node => node.getText(source).replace(/^export (?:default )?/, '')).join('\n'), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }), Fragment: 'Fragment' };
const nodes = (tree: any): any[] => Array.isArray(tree) ? tree.flatMap(nodes) : tree?.children ? [tree, ...tree.children.flatMap(nodes)] : [];
function module(env: Record<string, any> = {}) {
  const context = { render: () => null, blocked: false };
  const scope = { ...routes, React, StackActions, getStateFromPath, Platform: { OS: 'web' }, createContext: () => context,
    createNativeStackNavigator: () => ({ Navigator: 'Navigator', Screen: 'Screen', Group: 'Group' }), useUI: () => ({ palette: {}, motion: { enabled: true } }),
    KeyboardDialog: 'KeyboardDialog', DialogFocus: 'DialogFocus', Dialog: { Title: 'Title' }, CancelDialogActions: 'CancelDialogActions', Button: 'Button', NativeSheetProvider: 'NativeSheetProvider', NativeSheetScreen: 'NativeSheetScreen',
    ScreenDraftDiscard: { Provider: 'DraftDiscard' }, ScreenRemovalLock: { Provider: 'Lock' }, useCallback: (fn: any) => fn, ...env };
  return new Function('env', `with(env){ const radii = env.radii ?? { sheet: 24 }; const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${code};return {useAppNavigation,RouteScene,AppStack,webLinking};}`)(scope);
}
function navigationHarness() {
  const router = StackRouter({ initialRouteName: 'home' });
  const config = { routeNames: routes.screenNames, routeParamList: { home: { tab: 'Groups' } }, routeGetIdList: {} };
  let state = router.getInitialState(config), actions: any[] = [], intercept: ((action: any) => void) | undefined;
  const apply = (action: any) => { const next = router.getStateForAction(state, action, config); if (next) state = next.stale === false ? next : router.getRehydratedState(next, config); };
  const ref: any = { isReady: () => true, addListener: () => () => {}, getRootState: () => state, getCurrentRoute: () => state.routes[state.index], canGoBack: () => state.index > 0,
    goBack: () => ref.dispatch(CommonActions.goBack()), dispatch: (action: any) => { actions.push(action); if (intercept) intercept(action); else apply(action); } };
  ref.current = ref;
  let cursor=0;const slots:any[]=[],effects:(()=>void)[]=[];
  const api = module({ useNavigationContainerRef: () => ref, useSyncExternalStore: (_subscribe: any, snapshot: any) => snapshot(),useRef:(initial:any)=>slots[cursor++]??={current:initial},useEffect:(effect:()=>void)=>effects.push(effect) });
  return { apply, intercept: (handler: (action: any) => void) => { intercept = handler; }, navigation: () => {cursor=0;const value=api.useAppNavigation();effects.splice(0).forEach(effect=>effect());return value;}, state: () => state, names: () => state.routes.map((route: any) => route.name), actions,
    reset: (route: routes.AppRoute) => ref.dispatch(CommonActions.reset({ index: 0, routes: [route] })) };
}

test('successful reauthentication replaces the login stack with Groups in the same account', () => {
  const render = (scope: string) => module().AppStack({ render() {}, blocked: false, initialScreen: 'home', scope });
  const before = render('same-account|1'), after = render('same-account|2');
  const config = (tree: any) => {
    const screens = nodes(tree).filter(node => node.type === 'Screen');
    return { routeNames: screens.map(node => node.props.name), routeParamList: Object.fromEntries(screens.map(node => [node.props.name, node.props.initialParams])), routeGetIdList: {} };
  };
  const router = StackRouter({}), oldConfig = config(before), nextConfig = config(after);
  let state = router.getInitialState(oldConfig);
  state = router.getStateForAction(state, StackActions.push('login'), oldConfig)!;
  assert.deepEqual(state.routes.map((route: routes.AppRoute) => route.name), ['home', 'login']);
  // A remounted navigator reuses its parent's state but loses the previous
  // navigationKey. A mounted navigator can observe the account scope changing.
  if (before.props.key !== after.props.key) state = router.getRehydratedState(state, nextConfig);
  else {
    const changed = nodes(before).find(node => node.type === 'Group').props.navigationKey !== nodes(after).find(node => node.type === 'Group').props.navigationKey;
    state = router.getStateForRouteNamesChange(state, { ...nextConfig, routeKeyChanges: changed ? nextConfig.routeNames : [] });
  }
  assert.equal(state.routes[state.index].name, 'home', 'successful login must leave the login page without pressing Back');
  assert.deepEqual(state.routes.map((route: routes.AppRoute) => route.name), ['home'], 'Back must not reveal a stale sign-in page');
  assert.equal(state.routes[0].params?.tab, 'Groups');
});

test('native push/pop retains Groups -> group -> bill -> history/chat and Settings returns once', () => {
  const h = navigationHarness();
  h.navigation().go('group', { groupId: 'g' }); const groupKey = h.state().routes.at(-1).key;
  h.navigation().go('expenseDetail', { expenseId: 'b' });
  h.navigation().go('expenseVersions');
  assert.deepEqual(h.names(), ['home', 'group', 'expenseDetail', 'expenseVersions']);
  h.navigation().back(true); assert.deepEqual(h.names(), ['home', 'group', 'expenseDetail']);
  h.navigation().go('billChat'); h.navigation().back(true); h.navigation().back(true);
  assert.deepEqual(h.names(), ['home', 'group']); assert.equal(h.state().routes.at(-1).key, groupKey);
  h.navigation().go('members'); h.navigation().back(true); assert.deepEqual(h.names(), ['home', 'group']);
  h.navigation().go('home', { tab: 'Friends' });
  h.navigation().go('profile'); h.navigation().go('signInMethods'); h.navigation().back(true);
  assert.deepEqual(h.names(), ['home', 'profile']);
  h.navigation().back(true);
  assert.deepEqual(h.names(), ['home']); assert.equal(h.navigation().route.params.tab, 'Friends');
});

test('save returns to existing group; cross-group and cold entries have real fallback parents', () => {
  const h = navigationHarness();
  h.navigation().go('group', { groupId: 'g' }); const groupKey = h.state().routes.at(-1).key;
  h.navigation().go('expense', { expenseId: null }); h.navigation().go('group');
  assert.deepEqual(h.names(), ['home', 'group']); assert.equal(h.state().routes.at(-1).key, groupKey);
  h.navigation().go('billChat', { groupId: 'other', expenseId: 'other-bill' });
  assert.deepEqual(h.names(), ['home', 'group', 'expenseDetail', 'billChat']);
  assert.deepEqual(h.state().routes.slice(1).map((route: any) => route.params.groupId), ['other', 'other', 'other']);
  h.reset({ name: 'expenseVersions', params: { groupId: 'cold', expenseId: 'bill' } });
  h.navigation().back(true); assert.equal(h.navigation().route.name, 'expenseDetail');
  h.navigation().back(true); assert.equal(h.navigation().route.name, 'group');
  h.navigation().back(true); assert.equal(h.navigation().route.name, 'home');
});

function sceneHarness(name: routes.Screen = 'expense', accept: (action: any) => void = () => {}, key = 'exact-form-instance', current = () => true) {
  let cursor = 0, values: any[] = [], prevent = false, callback: any, focused = true, blocked = false;
  const dispatched: any[] = [], rendered: any[] = [], effects: (() => void)[] = [];
  const dispatch = (action: any) => { dispatched.push(action); accept(action); };
  const navigation = { dispatch, isFocused: () => focused && current() };
  const api = module({ useEffect: (fn: () => void) => effects.push(fn), useState: (initial: any) => { const id = cursor++; if (!(id in values)) values[id] = initial; return [values[id], (value: any) => values[id] = value]; },
    useRef: (initial: any) => values[cursor++] ??= { current: initial }, useContext: () => ({ render: (...args: any[]) => { rendered.push(args); return { type: 'Form', props: {}, children: [] }; }, blocked }),
    useIsFocused: () => focused, usePreventRemove: (enabled: boolean, fn: any) => { prevent = enabled; callback = fn; } });
  const route = { key, name, params: { groupId: 'g' } };
  return { render: () => { cursor = 0; return api.RouteScene({ route, navigation }); },
    remove: (action: any) => { if (prevent) callback({ data: { action } }); else dispatch(action); }, dispatched, rendered, flush: () => effects.splice(0).forEach(fn => fn()),
    blocked: (value: boolean) => { blocked = value; }, focus: (value: boolean) => { focused = value; }, prevented: () => prevent };
}

test('Back leaves a confirmed untouched bill without prompting but protects edited, restored and unknown drafts',()=>{
 for(const hasDraft of [false,true,undefined]){
  const h=sceneHarness(),action={type:'GO_BACK'};const tree=h.render();
  nodes(tree).find(node=>node.type==='DraftDiscard').props.value.hasDraft=hasDraft;
  h.remove(action);
  assert.equal(h.dispatched.length,hasDraft===false?1:0);
  assert.equal(nodes(h.render()).find(node=>node.type==='KeyboardDialog').props.visible,hasDraft!==false);
 }
});

test('deferred app navigation rechecks whether a bill changed while its locks were held',()=>{
 for(const hasDraft of [false,true]){
  const h=sceneHarness(),action={...StackActions.popTo('group'),appNavigation:true};
  h.blocked(true);const tree=h.render();const draft=nodes(tree).find(node=>node.type==='DraftDiscard').props.value;
  draft.hasDraft=false;h.remove(action);h.render();h.flush();assert.equal(h.dispatched.length,0);
  draft.hasDraft=hasDraft;h.blocked(false);h.render();h.flush();
  assert.equal(h.dispatched.length,hasDraft?0:1);
  assert.equal(nodes(h.render()).find(node=>node.type==='KeyboardDialog').props.visible,hasDraft);
 }
});

test('supported removal guard: Cancel retains exact route/form, Discard redispatches original action with red trash', async () => {
  const h = sceneHarness(), action = { type: 'POP', source: 'exact-form-instance', target: 'native-stack' };
  h.render(); h.remove(action); let tree = h.render();
  assert.equal(h.dispatched.length, 0); assert.equal(h.rendered[0][0], h.rendered.at(-1)[0]);
  assert.ok(JSON.stringify(tree).includes('Do you want to discard the draft?'));
  nodes(tree).find(node => node.type === 'CancelDialogActions').props.onCancel(); tree = h.render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog').props.visible, false); assert.equal(h.dispatched.length, 0);
  h.remove(action); tree = h.render(); const discard = nodes(tree).find(node => node.type === 'Button');
  assert.equal(discard.props.kind, 'destructive'); assert.equal(discard.props.icon, 'remove'); discard.props.onPress(); await new Promise(resolve => setImmediate(resolve)); assert.equal(h.dispatched[0], action);
});

test('busy/local payment and attachment work block user removal; committed save can return without discard', () => {
  const h = sceneHarness(); h.blocked(true); h.render(); h.remove({ type: 'GO_BACK' }); assert.equal(h.dispatched.length, 0);
  let tree = h.render(); assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog').props.visible, false);
  h.blocked(false); tree = h.render(); nodes(tree).find(node => node.type === 'Lock').props.value(true); h.render(); h.remove({ type: 'GO_BACK' }); assert.equal(h.dispatched.length, 0);
  h.rendered.at(-1)[2](); h.render(); const saved = { ...StackActions.popTo('group'), appNavigation: true }; h.remove(saved); h.render(); h.flush(); assert.equal(h.dispatched.length, 0);
  nodes(h.render()).find(node => node.type === 'Lock').props.value(false); h.render(); h.flush(); assert.equal(h.dispatched[0], saved);
  const payment = sceneHarness('settle'); tree = payment.render(); nodes(tree).find(node => node.type === 'Lock').props.value(true); payment.render(); payment.remove({ type: 'GO_BACK' }); assert.equal(payment.dispatched.length, 0);
});

test('retained scenes preserve their route through focus changes; native gesture smoke remains separate', () => {
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('expenseDetail', { expenseId: 'b' });
  const state = h.state(), scene = sceneHarness('expenseDetail'); scene.render(); scene.focus(false); scene.render(); scene.focus(true); scene.render();
  assert.equal(h.state(), state); assert.equal(scene.rendered.at(-1)[1], true); assert.equal(scene.prevented(), false);
  // Actual edge gesture/cancellation still requires the normal native package.
});

test('web canonical and alias links use navigator URL codec and retain cold parents', () => {
  const { webLinking } = module();
  for (const [path, name] of [['/app/groups/g', 'group'], ['/app/groups/g/bills/b', 'expenseDetail'], ['/app/groups/g/bills/b/versions', 'expenseVersions'], ['/app/chat/g/b', 'billChat'], ['/app/groups/g/bills/b/chat', 'billChat']]) {
    const state = webLinking.getStateFromPath(path, webLinking.config);
    assert.equal(state.routes.at(-1).name, name); assert.equal(state.routes[0].name, 'home');
    const roundTrip = webLinking.getStateFromPath(getPathFromState(state, webLinking.config), webLinking.config);
    assert.equal(roundTrip.routes.at(-1).name, name); assert.equal(roundTrip.routes.at(-1).params.groupId, 'g');
  }
});

test('App renders each retained route using its own group and record; account adoption clears the only stack', () => {
  const appText = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const app = ts.createSourceFile('App.tsx', appText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let render: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderScreen') render = node; ts.forEachChild(node, visit); } visit(app);
  const declarations = render!.body!.statements.slice(0, 13).map(node => node.getText(app)).join('\n');
  const compute = new Function('env', `with(env){ const radii = env.radii ?? { sheet: 24 }; const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(declarations + ';return {screen,selected,expense,noticeVisibility,splitDraft};', { target: ts.ScriptTarget.ES2022 })}}`);
  const env = { submissions: { current: new Set() }, route: { name: 'group', params: { groupId: 'behind' } }, focused: false, groups: [{ group: { id: 'behind', participants: [], expenses: [{ id: 'b' }], settlements: [] } }, { group: { id: 'front', participants: [], expenses: [], settlements: [] } }], commands: [], session: { userId: '1' },
    notices: { notices: [], acknowledgeVisible() {} }, authHeld: false, foreground: true, expired: false, alertOpen: false, viewport: null, scrollEpoch: 0, owner: 'account', online: true, groupVersions: { current: '' },
    ...routes, quickDraft: { owner: 'account', groupId: 'quick-draft', context: { group: { id: 'quick-draft' } } } };
  assert.equal(compute(env).selected.group.id, 'behind'); assert.equal(compute(env).noticeVisibility.enabled, false);
  assert.equal(compute({ ...env, route: { name: 'expenseDetail', params: { groupId: 'behind', expenseId: 'b' } } }).expense.id, 'b');
  const inDraft = { ...env, route: { name: 'expense', params: { groupId: 'quick-draft' } } };
  assert.equal(compute(inDraft).splitDraft, env.quickDraft.context);
  assert.equal(compute({ ...inDraft, owner: 'other-account' }).splitDraft, null);
  assert.equal(compute({ ...env, expired: true }).screen, 'login');
  assert.match(source.getText(), /<Stack.Group navigationKey=\{scope\}/);
  assert.match(appText, /setNavigationScope\(scope => scope \+ 1\)/);
  assert.doesNotMatch(appText, /setScreen|setGroupId|setExpenseId|MotionScreen|subscribeAppLinks|writeAppLink/);
    for (const file of ['useBillDraft.ts', 'SettleForm.tsx']) {
    assert.match(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), /useScreenRemovalLock\(/);
  }
});


test('both form commit callbacks transfer file ownership and navigation ownership', () => {
  const path = '../src/BillRoute.tsx';
  const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const callbacks: { expression: ts.Expression; quick: boolean }[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'BillForm') {
      const attrs = node.attributes.properties.filter(ts.isJsxAttribute);
      const attr = attrs.find(attr => attr.name.getText(source) === 'onSave')!;
      callbacks.push({ expression: (attr.initializer as ts.JsxExpression).expression!, quick: attrs.some(attr => attr.name.getText(source) === 'quickSplit') });
    }
    ts.forEachChild(node, visit);
  } visit(source);
  assert.deepEqual(callbacks.map(callback => callback.quick), [false, true]);
  const expense = {}, attachment = {}, splitDraft = {};
  for (const { expression, quick } of callbacks) {
    const calls: string[] = [];
    const saveExpense = (value: unknown, file: unknown, onQueued: () => void) => {
      assert.equal(value, expense); assert.equal(file, attachment); calls.push('commit'); onQueued();
    };
    const handler = new Function('env', `with(env){ const radii = env.radii ?? { sheet: 24 };${ts.transpile('const handler = ' + expression.getText(source), { target: ts.ScriptTarget.ES2022 })};return handler;}`)({
      splitDraft, saveExpense: quick ? undefined : saveExpense,
      saveQuickSplit: quick ? (draft: unknown, value: unknown, file: unknown, onQueued: () => void, startNew: boolean) => {
        assert.equal(draft, splitDraft); assert.equal(startNew, true); saveExpense(value, file, onQueued);
      } : undefined,
      billQueued: () => calls.push('navigation-ownership'),
    });
    handler(expense, attachment, () => calls.push('file-ownership'), true);
    assert.deepEqual(calls, ['commit', 'file-ownership', 'navigation-ownership']);
  }
});

test('an uncached browser route attempts resolution once and cannot auto-loop after a failed load', () => {
  const source = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback: ts.Node | undefined;
  function visit(node: ts.Node) { if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect' && node.arguments[0]?.getText(source).includes('resolvedRoute.current === scope')) callback = node.arguments[0]; ts.forEachChild(node, visit); } visit(source);
  let reads = 0;
  const env = { ready: true, session: { token: 'current' }, authHeld: false, expired: false, busy: false, appLink: null, groupId: 'g', expenseId: null, settlementId: null, selected: null, expense: null, settlement: null,
    screen: 'group', ...routes, resolvedRoute: { current: '' }, navigation: { route: { key: 'entry-one', name: 'group' } as routes.AppRoute }, setAppLink: () => reads++ };
  const run = new Function('env', `with(env){ const radii = env.radii ?? { sheet: 24 }; const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile('const handler = ' + callback!.getText(source), { target: ts.ScriptTarget.ES2022 })};return handler;}`)(env);
  run(); run(); assert.equal(reads, 1); env.navigation.route.key = 'entry-two'; run(); assert.equal(reads, 2);
  env.navigation.route = { key: 'local-draft', name: 'expense', params: { groupId: 'quick-cold' } };
  env.groupId = 'quick-cold';
  run();
  assert.equal(reads, 2, 'a temporary quick-split ID must never reach the API link loader');
});


test('account switch and logout remove all old route keys through the native router', () => {
  const router = StackRouter({});
  const h = navigationHarness(); h.navigation().go('expenseDetail', { groupId: 'old-private', expenseId: 'old-bill' });
  const old = h.state();
  for (const entry of ['home', 'login', 'signInMethods']) {
    const config = { routeNames: [entry, ...routes.screenNames.filter(name => name !== entry)], routeParamList: {}, routeGetIdList: {}, routeKeyChanges: routes.screenNames };
    const next = router.getStateForRouteNamesChange(old, config);
    assert.deepEqual(next.routes.map((route: any) => route.name), [entry]);
    assert.ok(next.routes.every((route: any) => !old.routes.some((previous: any) => previous.key === route.key)));
  }
});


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
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('settle');
  const key = h.navigation().route.key!, scene = sceneHarness('settle', h.apply, key, () => h.navigation().route.key === key);
  nodes(scene.render()).find(node => node.type === 'Lock').props.value(true); scene.render(); h.intercept(scene.remove);
  const source = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'savePayment') declaration = node; ts.forEachChild(node, visit); } visit(source);
  let committed = false; const completion = h.navigation();
  const save = new Function('env', `with(env){ const radii = env.radii ?? { sheet: 24 }; const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(declaration!.getText(source), { target: ts.ScriptTarget.ES2022 })};return savePayment;}`)({
    selected: { group: { archived: false } }, selfId: 'self', pending: [], session: null, uuid: () => 'payment-id', groupId: 'g',
    command: (_method: string, path: string, body: any) => ({ path, body }),
    queue: async (command: any, _replacing: unknown, _attachment: unknown, onQueued: () => void) => { assert.equal(command.path, '/groups/g/settlements'); assert.equal(command.body.id, 'payment-id'); committed = true; onQueued(); },
    navigation: { complete: (name: routes.Screen) => { assert.equal(committed, true); completion.complete(name); } },
    perform: async (work: () => Promise<void>) => { scene.blocked(true); scene.render(); try { await work(); } finally { scene.blocked(false); scene.render(); scene.flush(); } },
  });
  await save({ sender: 'self', recipient: 'other', amount: '100' });
  assert.equal(h.navigation().route.key, key, 'form saving remains a removal boundary after App.perform finishes');
  nodes(scene.render()).find(node => node.type === 'Lock').props.value(false); scene.render(); scene.flush();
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
    const h = sceneHarness(); h.render(); h.remove({ type: 'GO_BACK' }); let tree = h.render();
    let clears = 0, finish!: (value: boolean) => void;
    nodes(tree).find(node => node.type === 'DraftDiscard').props.value.current = () => { clears++; return new Promise(resolve => { finish = resolve; }); };
    const button = nodes(tree).find(node => node.type === 'Button'); button.props.onPress(); button.props.onPress();
    assert.equal(clears, 1, 'only one persistence operation may own a removal');
    const busy = h.render(); assert.equal(nodes(busy).find(node => node.type === 'KeyboardDialog').props.dismissable,false);
    nodes(busy).find(node => node.type === 'CancelDialogActions').props.onCancel(); assert.equal(nodes(h.render()).find(node => node.type === 'KeyboardDialog').props.visible,true);
    if (loseFocus) { h.focus(false); h.render(); }
    finish(true); await new Promise(resolve => setImmediate(resolve));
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

test('the native icon sheet pushes over the bill and dismissal keeps the same bill scene',()=>{
 const h=navigationHarness();h.navigation().go('group',{groupId:'g'});h.navigation().go('expenseDetail',{expenseId:'bill'});
 const billKey=h.state().routes.at(-1).key;h.navigation().go('expenseIcon' as routes.Screen);
 assert.deepEqual(h.names(),['home','group','expenseDetail','expenseIcon']);assert.deepEqual(h.state().routes.at(-1).params,{tab:'Groups',groupId:'g',expenseId:'bill'});
 h.navigation().back(true);assert.equal(h.state().routes.at(-1).key,billKey);assert.deepEqual(h.names(),['home','group','expenseDetail']);
});

test('native person sheets fit their content and the icon picker retains its detents',()=>{
 for(const OS of ['ios','android','web']){
  const tree=module({Platform:{OS}}).AppStack({render(){},blocked:false,initialScreen:'home',scope:'one'});
  const screens=nodes(tree).filter(node=>node.type==='Screen'),picker=screens.find(node=>node.props.name==='expenseIcon');assert.ok(picker);
  assert.equal(picker.props.options.presentation,OS==='web'?'transparentModal':'formSheet');assert.deepEqual(picker.props.options.sheetAllowedDetents,[.65,.9]);assert.equal(picker.props.options.sheetGrabberVisible,true);
  const people=screens.find(node=>node.props.name==='sheet');
  assert.deepEqual(people.props.options, { ...picker.props.options, sheetAllowedDetents: 'fitToContents' });
  assert.ok(screens.filter(node=>node!==picker&&node!==people).every(node=>node.props.options===undefined));
 }
 const cold=module().webLinking.getStateFromPath('/app/groups/g/bills/b/icon',{screens:routes.routePaths});assert.deepEqual(cold.routes.map((route:any)=>route.name),['home','group','expenseDetail','expenseIcon']);
 const h=navigationHarness();h.navigation().go('expenseDetail',{groupId:'g',expenseId:'b'});h.navigation().go('expenseIcon');h.navigation().complete('expenseDetail');assert.deepEqual(h.names(),['home','group','expenseDetail']);
});

test('person sheet preserves the exact expense route and Back removes only the overlay',()=>{
 const h=navigationHarness();h.navigation().go('expense',{groupId:'g',expenseId:null});const form=h.state().routes.at(-1);
 h.apply(StackActions.push('sheet',{...form.params,sheetId:'payer',ownerKey:form.key}));
 assert.equal(h.navigation().route.key,form.key);assert.equal(h.navigation().route.name,'expense');
 h.navigation().back(true);assert.deepEqual(h.names(),['home','group','expense']);assert.equal(h.state().routes.at(-1).key,form.key);
});

test('app navigation dismisses the person sheet before asking to discard its parent draft',()=>{
 const h=navigationHarness();h.navigation().go('expense',{groupId:'g'});const form=h.state().routes.at(-1);
 h.apply(StackActions.push('sheet',{sheetId:'split',ownerKey:form.key}));h.navigation().go('group');
 assert.deepEqual(h.names(),['home','group','expense'],'first action removes only the overlay');
 let requested:any;h.intercept(action=>{requested=action;});h.navigation();
 assert.equal(requested.type,'POP_TO');assert.equal(requested.payload.name,'group');assert.equal(h.state().routes.at(-1).key,form.key,'draft remains until its guard accepts');
});

test('a sheet navigation completion cannot replay after account replacement or another current screen',()=>{
 for(const replacement of [{name:'profile'},{name:'expense',params:{groupId:'other'}}] as routes.AppRoute[]){
  const h=navigationHarness();h.navigation().go('expense',{groupId:'g'});const form=h.state().routes.at(-1);
  h.apply(StackActions.push('sheet',{sheetId:'split',ownerKey:form.key}));h.navigation().go('group');h.reset(replacement);const before=h.state();h.navigation();assert.equal(h.state(),before);
 }
});


test('late sheet cleanup targets the removed overlay and cannot pop its parent draft',()=>{
 const h=navigationHarness();h.navigation().go('expense',{groupId:'g'});const form=h.state().routes.at(-1);h.apply(StackActions.push('sheet',{sheetId:'id',ownerKey:form.key}));
 const sheet=h.state().routes.at(-1),close={...StackActions.pop(1),source:sheet.key,target:h.state().key};h.apply(close);const before=h.state();h.apply(close);assert.equal(h.state(),before);assert.equal(h.state().routes.at(-1).key,form.key);
});

test('opening an Activity bill preserves the existing feed route for Back',()=>{
 const h=navigationHarness();h.navigation().go('home',{tab:'Activity'});const feed=h.state().routes.at(-1);
 h.navigation().go('expenseDetail',{groupId:'g',expenseId:'bill'});
 h.navigation().back(true);
 assert.equal(h.state().routes.at(-1).key,feed.key);assert.equal(h.state().routes.at(-1).params.tab,'Activity');
});

test('Activity edits hand the exact edit to history once and keep the bill and feed for Back',()=>{
 const h=navigationHarness();h.navigation().go('home',{tab:'Activity'});const feed=h.state().routes.at(-1);
 h.navigation().go('expenseDetail',{groupId:'g',expenseId:'bill',activityEditId:'12'});
 const bill=h.state().routes.at(-1);assert.equal(bill.params.activityEditId,'12');
 h.navigation().complete('expenseVersions',{activityEditId:'12'});
 assert.deepEqual(h.names(),['home','expenseDetail','expenseVersions']);
 assert.equal(h.state().routes.at(-1).params.activityEditId,'12');
 h.navigation().back(true);assert.equal(h.state().routes.at(-1).key,bill.key);
 assert.equal(h.state().routes.at(-1).params.activityEditId,undefined);
 h.navigation().back(true);assert.equal(h.state().routes.at(-1).key,feed.key);
});

test('changing home tabs updates the same route without replacing its mounted lists',()=>{
 const h=navigationHarness(),home=h.state().routes[0];h.navigation().go('home',{tab:'Activity'});assert.equal(h.state().routes.length,1);assert.equal(h.state().routes[0].key,home.key);h.navigation().go('home',{tab:'Groups'});assert.equal(h.state().routes[0].key,home.key);
});

for (const tab of ['Groups', 'Activity']) {
  test(`Show in group reuses the group on repeated jumps and Back returns to ${tab}`, () => {
    const h = navigationHarness();
    h.navigation().go('home', { tab });
    const homeKey = h.state().routes[0].key;
    if (tab === 'Groups') h.navigation().go('group', { groupId: 'g' });
    let groupKey = tab === 'Groups' ? h.navigation().route.key : undefined;
    const revealRequests = new Set<string>();
    for (const [screen, record] of [['expenseDetail', 'bill:b'], ['paymentDetail', 'payment:p'], ['expenseDetail', 'bill:b'], ['expenseDetail', 'bill:b']] as const) {
      h.navigation().go(screen, { groupId: 'g', ...(screen === 'expenseDetail' ? { expenseId: 'b' } : { settlementId: 'p' }) });
      const navigatorKey = h.state().key;
      h.navigation().go('group', { groupId: 'g', revealRecord: record });
      if (groupKey) assert.equal(h.state().key, navigatorKey, 'web linking needs the existing navigator identity to pop history');
      assert.deepEqual(h.names(), ['home', 'group']);
      const group = h.navigation().route;
      groupKey ??= group.key;
      assert.equal(group.key, groupKey);
      assert.equal(group.params.revealRecord, record);
      assert.ok(group.params.revealRequest);
      revealRequests.add(group.params.revealRequest);
    }
    assert.equal(revealRequests.size, 4);
    h.navigation().back(true);
    assert.deepEqual(h.names(), ['home']);
    assert.equal(h.navigation().route.key, homeKey);
    assert.equal(h.navigation().route.params.tab, tab);
  });
}

test('an expired session opens sign-in and clears authenticated Back routes', () => {
  const app = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let stack: ts.JsxSelfClosingElement | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'AppStack') stack = node;
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(stack);
  const props = Object.fromEntries(stack.attributes.properties.filter(ts.isJsxAttribute).map(attribute => [attribute.name.getText(app), attribute.initializer?.getText(app).slice(1, -1)]));
  const stackProps = new Function('expired', 'owner', 'navigationScope', 'initialScreen', `return {scope: ${props.scope}, initialScreen: ${props.initialScreen}};`);
  const render = (expired: boolean, scope: number) => module().AppStack({ render() {}, blocked: false, ...stackProps(expired, 'same-account', scope, { current: 'home' }) });
  const config = (tree: any) => {
    const screens = nodes(tree).filter(node => node.type === 'Screen');
    return { routeNames: screens.map(node => node.props.name), routeParamList: {}, routeGetIdList: {} };
  };
  const router = StackRouter({}), before = render(false, 1), expired = render(true, 1), signedIn = render(false, 2);
  const firstConfig = config(before);
  let state = router.getInitialState(firstConfig);
  state = router.getStateForAction(state, StackActions.push('group', { groupId: 'test' }), firstConfig)!;
  const scope = (tree: any) => nodes(tree).find(node => node.type === 'Group').props.navigationKey;
  assert.notEqual(scope(before), scope(expired));
  assert.notEqual(scope(expired), scope(signedIn));
  const expiredConfig = config(expired);
  state = router.getStateForRouteNamesChange(state, { ...expiredConfig, routeKeyChanges: expiredConfig.routeNames });
  assert.deepEqual(state.routes.map((route: routes.AppRoute) => route.name), ['login']);
  const signedInConfig = config(signedIn);
  state = router.getStateForRouteNamesChange(state, { ...signedInConfig, routeKeyChanges: signedInConfig.routeNames });
  assert.deepEqual(state.routes.map((route: routes.AppRoute) => route.name), ['home']);
});

test('Add bill preserves the selected home tab and gives the expense form a real picker parent', () => {
  const h = navigationHarness();
  h.navigation().go('home', { tab: 'Activity' });
  const homeKey = h.navigation().route.key;
  h.navigation().go('addBill');
  const pickerKey = h.navigation().route.key;
  h.navigation().go('expense', { groupId: 'trip', expenseId: null, fromAddBill: true });
  assert.deepEqual(h.names(), ['home', 'addBill', 'expense']);
  assert.equal(h.navigation().route.params.groupId, 'trip');
  h.navigation().back(true);
  assert.equal(h.navigation().route.key, pickerKey);
  h.navigation().go('expense', { groupId: 'person', expenseId: null, fromAddBill: true });
  h.navigation().complete('group');
  assert.deepEqual(h.names(), ['home', 'group']);
  assert.equal(h.navigation().route.params.groupId, 'person');
  h.navigation().back(true);
  assert.equal(h.navigation().route.key, homeKey);
  assert.equal(h.navigation().route.params.tab, 'Activity');
});

test('old Me links and new bill draft links get their correct web parents', () => {
  const linking = module().webLinking;
  const config = { screens: routes.routePaths };
  const names = (path: string) => linking.getStateFromPath(path, config).routes.map((route: routes.AppRoute) => route.name);
  assert.deepEqual(names('/app?tab=Account'), ['home', 'profile']);
  assert.equal(linking.getStateFromPath('/app/groups/trip?tab=Account', config).routes[0].params.tab, 'Groups');
  assert.deepEqual(names('/app/sign-in-methods'), ['home', 'profile', 'signInMethods']);
  assert.deepEqual(names('/app/groups/trip/draft?fromAddBill=true'), ['home', 'addBill', 'expense']);
  assert.deepEqual(names('/app/groups/trip/draft'), ['home', 'group', 'expense']);
});

test('a reloaded quick split route restores locally and goes Back to the picker', () => {
  const { webLinking } = module();
  const state = webLinking.getStateFromPath('/app/groups/quick-cold/draft', webLinking.config);
  const route = state.routes.at(-1);
  assert.equal(routes.quickSplitRouteId(route), 'quick-cold');
  assert.deepEqual(state.routes.map((entry: routes.AppRoute) => entry.name), ['home', 'addBill', 'expense']);
});
