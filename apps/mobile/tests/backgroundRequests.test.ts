import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { React, deferred, fixture, nodes, production } from './backgroundRequestsFixtures.ts';

const header = ts.createSourceFile(
  'ScreenHeader.tsx',
  readFileSync(new URL('../src/ScreenHeader.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

const nav = ts.createSourceFile(
  'AppNavigation.tsx',
  readFileSync(new URL('../src/AppNavigation.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

test('slow production bill read leaves unrelated controls editable and releases no duplicate write protection', async () => {
  const f = fixture(), opening = production('openBill', f.env)({ id: 'bill' });
  assert.equal(f.state.busy, false, 'a detail GET must not set the global form busy flag');
  assert.equal(f.env.lock.current, false, 'a detail GET must not own the mutation lock');
  f.response.resolve(f.group); await opening;
});

test('a late production detail read cannot navigate after leaving its route or changing account', async () => {
  for (const change of ['route', 'account']) {
    const f = fixture(), opening = production('openBill', f.env)({ id: 'bill' });
    if (change === 'route') { f.env.browseCurrent.current = 'route-two'; f.state.route = { key: 'route-two' }; }
    else f.env.activeSessionRef.current = { token: 'B' };
    f.response.resolve(f.group); await opening;
    assert.deepEqual(f.state.navigations, [], change);
  }
});

test('the header keeps Back, Feedback and Profile available during background work', () => {
  const actions: string[] = [];
  const env = {
    React: { ...React, useRef: () => ({ current: null }), useCallback: (fn: () => void) => fn, useEffect: () => {} },
    useUI: () => ({ palette: {} }),
    styles: {},
    View: 'View',
    Text: 'Text',
    IconAction: 'IconAction',
    Button: 'Button',
    ActivityIndicator: 'ActivityIndicator',
  };
  const tree = production(
    'ScreenHeader',
    { ...env, IconButton: 'IconButton' },
    header,
  )({
    title: 'Groups',
    busy: true,
    onBack: () => actions.push('back'),
    onFeedback: () => actions.push('feedback'),
    onProfile: () => actions.push('profile'),
  });
  const buttons = nodes(tree).filter((n) => n.type === 'IconAction');
  assert.deepEqual(
    buttons.map((n) => n.props.label),
    ['Back', 'Feedback'],
  );
  assert.ok(buttons.every((n) => !n.props.disabled));
  buttons.forEach((n) => n.props.onPress());
  const profile = nodes(tree).find((n) => n.type === 'IconButton' && n.props.accessibilityLabel === 'Profile');
  assert.equal(profile.props.icon, 'me');
  profile.props.onPress();
  assert.deepEqual(actions, ['back', 'feedback', 'profile']);
  assert.ok(!nodes(tree).some((n) => n.type === 'ActivityIndicator'));
});

test('fallback tabs remain selectable while a request is loading', () => {
  const selected: string[] = [];
  const env = {
    React,
    useUI: () => ({ palette: {}, motion: { enabled: false } }),
    useMotionValue: () => 1,
    Platform: { OS: 'ios' },
    styles: {},
    Button: 'Button',
    Animated: { View: 'View' },
    View: 'View',
    Text: 'Text',
    Icon: 'Icon',
    StyleSheet: { absoluteFill: {} },
    radii: {},
  };
  const tree = production(
    'TabButton',
    env,
    nav,
  )({ item: { value: 'Activity', label: 'Activity' }, selected: false, busy: false, onSelect: (v: string) => selected.push(v) });
  assert.ok(!tree.props.disabled);
  assert.ok(!tree.props.accessibilityState.disabled);
  tree.props.onPress();
  assert.deepEqual(selected, ['Activity']);
});

test('The icon-only New bill circle follows the tab bar height and fades without changing the tab bar or exposing the action on Activity', () => {
  const tabs = ['Groups', 'Friends', 'Activity'].map(label => ({ label, value: label }));
  const motionChanges: any[] = [];
  const styles = { navigation: 'stable row', tabs: 'stable tabs', actionCircle: 'circle' };
  let measuredHeight = 65;
  const render = production('AppTabs', {
    React, tabs, TabButton: 'TabButton', TabBarSurface: 'TabBarSurface', BottomSafeArea: 'BottomSafeArea',
    Animated: { View: 'AnimatedView' }, pageWidthStyle: {}, styles, View: 'View', Button: 'Button', Text: 'Text',
    initialTabBarHeight: 65, newBillGlyphSize: 28, useState: () => [measuredHeight, (value: number) => measuredHeight = value],
    useUI: () => ({ palette: { accent: 'accent', onAccent: 'onAccent' }, motion: { enabled: true } }),
    useMotionValue: (...args: any[]) => { motionChanges.push(args); return 'fade'; },
  }, nav);
  const calls: string[] = [];
  const props = { onSelect: (value: string) => calls.push(value), onAddBill: () => calls.push('Add bill') };
  const app = (selected: string, busy = false) => render({ ...props, selected, busy }).children[0];
  const actions = (selected: string, busy = false) => app(selected, busy).children;
  app('Groups').props.onLayout({ nativeEvent: { layout: { height: 74 } } });
  for (const selected of ['Groups', 'Friends', 'Activity']) {
    const [bar, slot] = actions(selected);
    const addBill = slot.children[0];
    const glyph = addBill.props.icon();
    assert.equal(bar.type, 'TabBarSurface');
    assert.deepEqual(bar.props.style, [styles.tabs, { borderRadius: 37 }]);
    assert.equal(bar.children[0].length, 3);
    assert.ok(bar.children[0].every((item: { props: { radius: number } }) => item.props.radius === 33));
    assert.equal(slot.props.style.width, 74);
    assert.equal(slot.props['aria-hidden'], selected === 'Activity');
    assert.deepEqual(motionChanges.at(-1), [selected === 'Activity' ? 0 : 1, true, 150]);
    assert.equal(addBill.props.accessibilityLabel, 'New bill');
    assert.equal(addBill.props.accessibilityRole, 'button');
    assert.equal(addBill.props.style[1].backgroundColor, 'accent');
    assert.equal(addBill.props.iconOnly, true);
    assert.equal(addBill.props.title, undefined);
    assert.equal(glyph.props.icon, 'NoteEditIcon');
    assert.equal(glyph.props.size, 28);
    assert.equal(glyph.props.color, 'onAccent');
    addBill.props.onPress?.();
  }
  assert.deepEqual(calls, ['Add bill', 'Add bill']);
  assert.equal(actions('Groups', true)[1].children[0].props.disabled, true);
});

test('real repeated taps coalesce, while input or Feedback interaction cancels only late navigation', async () => {
  const f = fixture(); let reads = 0, engagements = 0;
  f.env.withBill = () => { reads++; return f.response.promise; };
  const engage = production('engage', { ...f.env, notices: { engage: () => engagements++ } });
  const open = production('openBill', f.env);
  const first = open({ id: 'bill' }); engage(); const second = open({ id: 'bill' });
  assert.equal(reads, 1, 'the second touch rejoins the existing request');
  const draft = { value: 'still editing', feedbackOpen: true }; engage();
  f.response.resolve(f.group); await Promise.all([first, second]);
  assert.deepEqual(f.state.navigations, []); assert.equal(f.state.reading, 0);
  assert.deepEqual(draft, { value: 'still editing', feedbackOpen: true }); assert.equal(engagements, 2);
});

test('latest chosen bill wins even if an older response finishes after it', async () => {
  const f = fixture(), old = deferred<any>(), latest = deferred<any>();
  f.env.withBill = (_active: any, _group: any, id: string) => id === 'old' ? old.promise : latest.promise;
  const open = production('openBill', f.env), first = open({ id: 'old' }), second = open({ id: 'latest' });
  latest.resolve(f.group); await second; old.resolve(f.group); await first;
  assert.deepEqual(f.state.navigations, [['expenseDetail', { expenseId: 'latest' }]]);
});

test('a stale account callback cannot start another account read', async () => {
  const f = fixture(); f.env.activeSessionRef.current = { token: 'B' }; let reads = 0;
  f.env.withBill = () => { reads++; return Promise.resolve(f.group); };
  await assert.rejects(production('openBill', f.env)({ id: 'old-account' }), /account changed/i);
  assert.equal(reads, 0); assert.deepEqual(f.state.navigations, []);
});
