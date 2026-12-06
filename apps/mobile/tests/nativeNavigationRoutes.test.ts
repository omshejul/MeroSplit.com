import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import * as routes from '../src/routes.ts';
import { core, StackRouter, source, module, navigationHarness } from './nativeNavigationTestHelpers.ts';

const { getPathFromState } = await import(pathToFileURL(join(dirname(core), 'lib/module/getPathFromState.js')).href);

test('web canonical and alias links use navigator URL codec and retain cold parents', () => {
  const { webLinking } = module();
  for (const [path, name] of [
    ['/app/groups/g', 'group'],
    ['/app/groups/g/bills/b', 'expenseDetail'],
    ['/app/groups/g/bills/b/versions', 'expenseVersions'],
    ['/app/chat/g/b', 'billChat'],
    ['/app/groups/g/bills/b/chat', 'billChat'],
  ]) {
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
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderScreen') render = node; ts.forEachChild(node, visit); }
  visit(app);
  const declarations = render!.body!.statements.slice(0, 13).map(node => node.getText(app)).join('\n');
  const compute = new Function(
    'env',
    `with(env){ const radii = env.radii ?? { sheet: 24 };` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${ts.transpile(declarations + ';return {screen,selected,expense,noticeVisibility,splitDraft};', {
      target: ts.ScriptTarget.ES2022,
    })}}`,
  );
  const env = {
    submissions: { current: new Set() },
    route: { name: 'group', params: { groupId: 'behind' } },
    focused: false,
    groups: [
      { group: { id: 'behind', participants: [], expenses: [{ id: 'b' }], settlements: [] } },
      { group: { id: 'front', participants: [], expenses: [], settlements: [] } },
    ],
    commands: [],
    session: { userId: '1' },
    notices: { notices: [], acknowledgeVisible() {} },
    authHeld: false,
    foreground: true,
    expired: false,
    alertOpen: false,
    viewport: null,
    scrollEpoch: 0,
    owner: 'account',
    online: true,
    groupVersions: { current: '' },
    ...routes,
    quickDraft: { owner: 'account', groupId: 'quick-draft', context: { group: { id: 'quick-draft' } } },
  };
  assert.equal(compute(env).selected.group.id, 'behind');
  assert.equal(compute(env).noticeVisibility.enabled, false);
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
  }
  visit(source);
  assert.deepEqual(callbacks.map(callback => callback.quick), [false, true]);
  const expense = {}, attachment = {}, splitDraft = {};
  for (const { expression, quick } of callbacks) {
    const calls: string[] = [];
    const saveExpense = (value: unknown, file: unknown, onQueued: () => void) => {
      assert.equal(value, expense); assert.equal(file, attachment); calls.push('commit'); onQueued();
    };
    const handler = new Function(
      'env',
      `with(env){ const radii = env.radii ?? { sheet: 24 };` +
      `${ts.transpile('const handler = ' + expression.getText(source), {
        target: ts.ScriptTarget.ES2022,
      })};return handler;}`,
    )({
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
  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect' &&
      node.arguments[0]?.getText(source).includes('resolvedRoute.current === scope')
    )
      callback = node.arguments[0];
    ts.forEachChild(node, visit);
  }
  visit(source);
  let reads = 0;
  const env = {
    ready: true,
    session: { token: 'current' },
    authHeld: false,
    expired: false,
    busy: false,
    appLink: null,
    groupId: 'g',
    expenseId: null,
    settlementId: null,
    selected: null,
    expense: null,
    settlement: null,
    screen: 'group',
    ...routes,
    resolvedRoute: { current: '' },
    navigation: { route: { key: 'entry-one', name: 'group' } as routes.AppRoute },
    setAppLink: () => reads++,
  };
  const run = new Function(
    'env',
    `with(env){ const radii = env.radii ?? { sheet: 24 };` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${ts.transpile('const handler = ' + callback!.getText(source), {
      target: ts.ScriptTarget.ES2022,
    })};return handler;}`,
  )(env);
  run();
  run();
  assert.equal(reads, 1);
  env.navigation.route.key = 'entry-two';
  run();
  assert.equal(reads, 2);
  env.navigation.route = { key: 'local-draft', name: 'expense', params: { groupId: 'quick-cold' } };
  env.groupId = 'quick-cold';
  run();
  assert.equal(reads, 2, 'a temporary quick-split ID must never reach the API link loader');
});

test('account switch and logout remove all old route keys through the native router', () => {
  const router = StackRouter({});
  const h = navigationHarness();
  h.navigation().go('expenseDetail', { groupId: 'old-private', expenseId: 'old-bill' });
  const old = h.state();
  for (const entry of ['home', 'login', 'signInMethods']) {
    const config = {
      routeNames: [entry, ...routes.screenNames.filter(name => name !== entry)],
      routeParamList: {},
      routeGetIdList: {},
      routeKeyChanges: routes.screenNames,
    };
    const next = router.getStateForRouteNamesChange(old, config);
    assert.deepEqual(next.routes.map((route: any) => route.name), [entry]);
    assert.ok(next.routes.every((route: any) => !old.routes.some((previous: any) => previous.key === route.key)));
  }
});
