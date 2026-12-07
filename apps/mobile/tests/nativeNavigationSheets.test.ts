import { readAppSource } from './appSource.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as routes from '../src/routes.ts';
import { StackRouter, StackActions, nodes, module, navigationHarness } from './nativeNavigationTestHelpers.ts';

test('the native icon sheet pushes over the bill and dismissal keeps the same bill scene', () => {
  const h=navigationHarness();
  h.navigation().go('group',{groupId:'g'});
  h.navigation().go('expenseDetail',{expenseId:'bill'});
  const billKey=h.state().routes.at(-1).key;
  h.navigation().go('expenseIcon' as routes.Screen);
  assert.deepEqual(h.names(),['home','group','expenseDetail','expenseIcon']);
  assert.deepEqual(h.state().routes.at(-1).params,{tab:'Groups',groupId:'g',expenseId:'bill'});
  h.navigation().back(true);
  assert.equal(h.state().routes.at(-1).key,billKey);
  assert.deepEqual(h.names(),['home','group','expenseDetail']);
});

test('native person sheets and the icon picker fit their content', () => {
  for (const OS of ['ios','android','web']) {
    const tree=module({Platform:{OS}}).AppStack({render(){},blocked:false,initialScreen:'home',scope:'one'});
    const screens=nodes(tree).filter(node=>node.type==='Screen'),picker=screens.find(node=>node.props.name==='expenseIcon');
    assert.ok(picker);
    assert.equal(picker.props.options.presentation,OS==='web'?'transparentModal':'formSheet');
    assert.equal(picker.props.options.sheetAllowedDetents,'fitToContents');
    assert.equal(picker.props.options.sheetGrabberVisible,true);
    const people=screens.find(node=>node.props.name==='sheet');
    assert.deepEqual(people.props.options, picker.props.options);
    assert.ok(screens.filter(node=>node!==picker&&node!==people).every(node=>node.props.options===undefined));
  }
  const iconPicker = readFileSync(new URL('../src/BillIconPicker.tsx', import.meta.url), 'utf8');
  assert.match(iconPicker, /sheetMaxFraction = 0\.65/);
  assert.match(iconPicker, /maxHeight = Math.min\(height \* sheetMaxFraction/);
  const cold=module().webLinking.getStateFromPath('/app/groups/g/bills/b/icon',{screens:routes.routePaths});
  assert.deepEqual(cold.routes.map((route:any)=>route.name),['home','group','expenseDetail','expenseIcon']);
  const h=navigationHarness();
  h.navigation().go('expenseDetail',{groupId:'g',expenseId:'b'});
  h.navigation().go('expenseIcon');
  h.navigation().complete('expenseDetail');
  assert.deepEqual(h.names(),['home','group','expenseDetail']);
});

test('person sheet preserves the exact expense route and Back removes only the overlay',()=>{
 const h=navigationHarness();h.navigation().go('expense',{groupId:'g',expenseId:null});const form=h.state().routes.at(-1);
 h.apply(StackActions.push('sheet',{...form.params,sheetId:'payer',ownerKey:form.key}));
 assert.equal(h.navigation().route.key,form.key);assert.equal(h.navigation().route.name,'expense');
 h.navigation().back(true);assert.deepEqual(h.names(),['home','group','expense']);assert.equal(h.state().routes.at(-1).key,form.key);
});

test('app navigation dismisses the person sheet before asking to discard its parent draft', () => {
  const h=navigationHarness();
  h.navigation().go('expense',{groupId:'g'});
  const form=h.state().routes.at(-1);
  h.apply(StackActions.push('sheet',{sheetId:'split',ownerKey:form.key}));
  h.navigation().go('group');
  assert.deepEqual(h.names(),['home','group','expense'],'first action removes only the overlay');
  let requested:any;
  h.intercept(action=>{requested=action;});
  h.navigation();
  assert.equal(requested.type,'POP_TO');
  assert.equal(requested.payload.name,'group');
  assert.equal(h.state().routes.at(-1).key,form.key,'draft remains until its guard accepts');
});

test('a sheet navigation completion cannot replay after account replacement or another current screen', () => {
  for (const replacement of [{name:'profile'},{name:'expense',params:{groupId:'other'}}] as routes.AppRoute[]) {
    const h=navigationHarness();
    h.navigation().go('expense',{groupId:'g'});
    const form=h.state().routes.at(-1);
    h.apply(StackActions.push('sheet',{sheetId:'split',ownerKey:form.key}));
    h.navigation().go('group');
    h.reset(replacement);
    const before=h.state();
    h.navigation();
    assert.equal(h.state(),before);
  }
});

test('late sheet cleanup targets the removed overlay and cannot pop its parent draft', () => {
  const h=navigationHarness();
  h.navigation().go('expense',{groupId:'g'});
  const form=h.state().routes.at(-1);
  h.apply(StackActions.push('sheet',{sheetId:'id',ownerKey:form.key}));
  const sheet=h.state().routes.at(-1),close={...StackActions.pop(1),source:sheet.key,target:h.state().key};
  h.apply(close);
  const before=h.state();
  h.apply(close);
  assert.equal(h.state(),before);
  assert.equal(h.state().routes.at(-1).key,form.key);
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

test('changing home tabs updates the same route without replacing its mounted lists', () => {
  const h=navigationHarness(),home=h.state().routes[0];
  h.navigation().go('home',{tab:'Activity'});
  assert.equal(h.state().routes.length,1);
  assert.equal(h.state().routes[0].key,home.key);
  h.navigation().go('home',{tab:'Groups'});
  assert.equal(h.state().routes[0].key,home.key);
});

for (const tab of ['Groups', 'Activity']) {
  test(`Show in group reuses the group on repeated jumps and Back returns to ${tab}`, () => {
    const h = navigationHarness();
    h.navigation().go('home', { tab });
    const homeKey = h.state().routes[0].key;
    if (tab === 'Groups') h.navigation().go('group', { groupId: 'g' });
    let groupKey = tab === 'Groups' ? h.navigation().route.key : undefined;
    const revealRequests = new Set<string>();
    for (const [screen, record] of [
      ['expenseDetail', 'bill:b'],
      ['paymentDetail', 'payment:p'],
      ['expenseDetail', 'bill:b'],
      ['expenseDetail', 'bill:b'],
    ] as const) {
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
  const app = ts.createSourceFile('App.tsx', readAppSource(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let stack: ts.JsxSelfClosingElement | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(app) === 'AppStack') stack = node;
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(stack);
  const props = Object.fromEntries(
    stack.attributes.properties.filter(ts.isJsxAttribute).map(attribute => [attribute.name.getText(app), attribute.initializer?.getText(app).slice(1, -1)]),
  );
  const stackProps = new Function(
    'expired',
    'owner',
    'navigationScope',
    'initialScreen',
    `return {scope: ${props.scope}, initialScreen: ${props.initialScreen}};`,
  );
  const render = (expired: boolean, scope: number) =>
    module().AppStack({ render() {}, blocked: false, ...stackProps(expired, 'same-account', scope, { current: 'home' }) });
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
