import test from 'node:test';
import assert from 'node:assert/strict';
import * as routes from '../src/routes.ts';
import { StackRouter, StackActions, nodes, module, navigationHarness, sceneHarness } from './nativeNavigationTestHelpers.ts';

test('successful reauthentication replaces the login stack with Groups in the same account', () => {
  const render = (scope: string) => module().AppStack({ render() {}, blocked: false, initialScreen: 'home', scope });
  const before = render('same-account|1'), after = render('same-account|2');
  const config = (tree: any) => {
    const screens = nodes(tree).filter(node => node.type === 'Screen');
    return {
      routeNames: screens.map(node => node.props.name),
      routeParamList: Object.fromEntries(screens.map(node => [node.props.name, node.props.initialParams])),
      routeGetIdList: {},
    };
  };
  const router = StackRouter({}), oldConfig = config(before), nextConfig = config(after);
  let state = router.getInitialState(oldConfig);
  state = router.getStateForAction(state, StackActions.push('login'), oldConfig)!;
  assert.deepEqual(state.routes.map((route: routes.AppRoute) => route.name), ['home', 'login']);
  // A remounted navigator reuses its parent's state but loses the previous
  // navigationKey. A mounted navigator can observe the account scope changing.
  if (before.props.key !== after.props.key) state = router.getRehydratedState(state, nextConfig);
  else {
    const changed =
      nodes(before).find(node => node.type === 'Group').props.navigationKey !== nodes(after).find(node => node.type === 'Group').props.navigationKey;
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
  h.render();
  h.remove(action);
  let tree = h.render();
  assert.equal(h.dispatched.length, 0);
  assert.equal(h.rendered[0][0], h.rendered.at(-1)[0]);
  assert.ok(JSON.stringify(tree).includes('Do you want to discard the draft?'));
  nodes(tree).find(node => node.type === 'CancelDialogActions').props.onCancel();
  tree = h.render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog').props.visible, false);
  assert.equal(h.dispatched.length, 0);
  h.remove(action);
  tree = h.render();
  const discard = nodes(tree).find(node => node.type === 'Button');
  assert.equal(discard.props.kind, 'destructive');
  assert.equal(discard.props.icon, 'remove');
  discard.props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.dispatched[0], action);
});

test('busy/local payment and attachment work block user removal; committed save can return without discard', () => {
  const h = sceneHarness();
  h.blocked(true);
  h.render();
  h.remove({ type: 'GO_BACK' });
  assert.equal(h.dispatched.length, 0);
  let tree = h.render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog').props.visible, false);
  h.blocked(false);
  tree = h.render();
  nodes(tree).find(node => node.type === 'Lock').props.value(true);
  h.render();
  h.remove({ type: 'GO_BACK' });
  assert.equal(h.dispatched.length, 0);
  h.rendered.at(-1)[2]();
  h.render();
  const saved = { ...StackActions.popTo('group'), appNavigation: true };
  h.remove(saved);
  h.render();
  h.flush();
  assert.equal(h.dispatched.length, 0);
  nodes(h.render()).find(node => node.type === 'Lock').props.value(false);
  h.render();
  h.flush();
  assert.equal(h.dispatched[0], saved);
  const payment = sceneHarness('settle');
  tree = payment.render();
  nodes(tree).find(node => node.type === 'Lock').props.value(true);
  payment.render();
  payment.remove({ type: 'GO_BACK' });
  assert.equal(payment.dispatched.length, 0);
});

test('retained scenes preserve their route through focus changes; native gesture smoke remains separate', () => {
  const h = navigationHarness(); h.navigation().go('group', { groupId: 'g' }); h.navigation().go('expenseDetail', { expenseId: 'b' });
  const state = h.state(), scene = sceneHarness('expenseDetail'); scene.render(); scene.focus(false); scene.render(); scene.focus(true); scene.render();
  assert.equal(h.state(), state); assert.equal(scene.rendered.at(-1)[1], true); assert.equal(scene.prevented(), false);
  // Actual edge gesture/cancellation still requires the normal native package.
});

test('opening Saved changes or editing a bill keeps the exact previous page for Back', () => {
  const h = navigationHarness();
  h.navigation().go('group', { groupId: 'g' });
  h.navigation().go('expenseDetail', { expenseId: 'bill' });
  const detail = h.navigation().route.key;
  h.navigation().go('expense', { expenseId: 'bill' });
  h.navigation().back(true);
  assert.equal(h.navigation().route.key, detail);
  h.navigation().go('savedChanges');
  const saved = h.navigation().route.key;
  h.navigation().go('review', { groupId: 'other' });
  h.navigation().back(true);
  assert.equal(h.navigation().route.key, saved);
  h.navigation().back(true);
  assert.equal(h.navigation().route.key, detail);
});
