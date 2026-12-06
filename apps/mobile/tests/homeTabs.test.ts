import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const nativeRequire = createRequire(require.resolve('react-native/package.json'));
const babel = nativeRequire('@babel/core');
function actualPanResponder() {
  const load = (name: string): any => {
    const filename = nativeRequire.resolve(`./Libraries/Interaction/${name}.js`);
    const code = babel.transformSync(readFileSync(filename, 'utf8'), { filename, babelrc: false, configFile: false, plugins: [nativeRequire.resolve('babel-plugin-syntax-hermes-parser'), nativeRequire.resolve('@babel/plugin-transform-flow-strip-types'), nativeRequire.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
    const module = { exports: {} as any };
    new Function('require', 'module', 'exports', code)((name: string) => { assert.equal(name, './TouchHistoryMath'); return load('TouchHistoryMath'); }, module, module.exports);
    return module.exports;
  };
  return load('PanResponder').default;
}

function swipeHarness(real = false) {
  const state = { selected: 'Groups', busy: false, focused: false, rtl: false, os: 'ios', motion: true };
  const selected: string[] = [], refs: any[] = [], slides: number[] = [], offsetsOnSelect: number[] = [];
  let cursor = 0, handlers: any, nativeHandlers: any, layout: any;
  class Value {
    current = 0;
    setValue(value: number) { this.current = value; }
    stopAnimation() {}
  }
  const file = ts.createSourceFile('swipe.ts', readFileSync(new URL('../src/useHomeTabSwipe.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(file).replace(/^export /, '')).join('\n');
  const useSwipe = new Function('env', `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022 })};return useHomeTabSwipe;}`)({
    useRef: (initial: unknown) => refs[cursor++] ??= { current: initial }, useLayoutEffect: (effect: () => void) => effect(),
    Animated: { Value, timing: (value: Value) => ({ start: () => slides.push(value.current) }) },
    useUI: () => ({ motion: { enabled: state.motion } }),
    useMemo: (fn: () => unknown) => fn(), useWindowDimensions: () => ({ width: 390 }),
    Platform: { get OS() { return state.os; } }, I18nManager: { get isRTL() { return state.rtl; } },
    TextInput: { State: { currentlyFocusedInput: () => { assert.equal(state.os, 'ios'); return state.focused ? {} : null; }, currentlyFocusedField: () => { assert.equal(state.os, 'web'); return state.focused ? {} : null; } } },
    PanResponder: { create: (value: unknown) => { handlers = value; if (!real) { const start = handlers.onStartShouldSetPanResponderCapture; handlers.onStartShouldSetPanResponderCapture = (event = { nativeEvent: { pageX: 200, touches: [{ pageX: 200 }] } }) => start(event); } const result = real ? actualPanResponder().create(value) : { panHandlers: value }; nativeHandlers = result.panHandlers; return result; } },
  });
  const render = () => { cursor = 0; layout = useSwipe(state.selected, state.busy, (tab: string) => { selected.push(tab); offsetsOnSelect.push(layout.content.style.transform[0].translateX.current); }); };
  render();
  return { state, selected, slides, offsetsOnSelect, render, layout: () => layout, handlers: () => handlers, nativeHandlers: () => nativeHandlers, gesture: (changes = {}) => ({ dx: -120, dy: 3, vx: -0.7, x0: 0, numberActiveTouches: 1, ...changes }) };
}

test('home swipes move to adjacent tabs without wrapping; taps remain an equivalent action', () => {
  const app = swipeHarness(), h = app.handlers(); h.onStartShouldSetPanResponderCapture();
  assert.equal(h.onMoveShouldSetPanResponderCapture(null, app.gesture()), true);
  h.onPanResponderRelease(null, app.gesture()); assert.deepEqual(app.selected, ['Friends']);
  app.state.selected = 'Account'; app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
  app.state.selected = 'Groups'; app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture({ dx: 120 })), false);
});

test('vertical/diagonal scrolling, editing, multiple fingers and native edge-back gestures are not claimed', () => {
  for (const change of [{ dy: 120, dx: 3 }, { dy: 90 }, { numberActiveTouches: 2 }, { x0: 10 }, { x0: 385 }]) {
    const app = swipeHarness(); app.handlers().onStartShouldSetPanResponderCapture({ nativeEvent: { pageX: change.x0 ?? 200, touches: [{ pageX: change.x0 ?? 200 }] } });
    assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture(change)), false);
  }
  const app = swipeHarness(); app.state.focused = true; app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
  app.state.focused = false; app.state.busy = true; app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
  app.state.busy = false; app.render(); app.handlers().onStartShouldSetPanResponderCapture();
  app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture({ dx: 2, dy: 25 }));
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
});

test('short swipes stay put; a route change or busy work cancels the navigation', () => {
  const app = swipeHarness(), h = app.handlers(); h.onStartShouldSetPanResponderCapture();
  h.onPanResponderRelease(null, app.gesture({ dx: -25, vx: 0 }));
  assert.deepEqual(app.selected, []);
  app.state.selected = 'Activity'; app.render();
  app.handlers().onPanResponderRelease(null, app.gesture()); assert.deepEqual(app.selected, []);
  app.handlers().onStartShouldSetPanResponderCapture(); app.state.busy = true; app.render();
  app.handlers().onPanResponderRelease(null, app.gesture()); assert.deepEqual(app.selected, []);
});

test('RTL swipes follow reading direction', () => {
  const app = swipeHarness(); app.state.rtl = true; app.render();
  const h = app.handlers(), gesture = app.gesture({ dx: 120, vx: 0.8 }); h.onStartShouldSetPanResponderCapture();
  assert.equal(h.onMoveShouldSetPanResponderCapture(null, gesture), true);
  h.onPanResponderRelease(null, gesture); assert.deepEqual(app.selected, ['Friends']);
});

test('native tab taps select immediately without waiting for React, including unvisited screens', () => {
  const React = { createElement: (type: unknown, props: any, ...children: any[]) => ({ type, props, children }) };
  const file = ts.createSourceFile('HomeTabs.ios.tsx', readFileSync(new URL('../src/HomeTabs.ios.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(file).replace(/^export (?:default )?/, '')).join('\n');
  const refs = { current: 0 }, visited = { current: new Set<string>() }, selected: string[] = [], rendered: string[] = [];
  const render = new Function('env', `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return HomeTabs;}`)({
    React, require: (path: string) => path, SafeAreaProvider:'SafeAreaProvider', SafeAreaView:'SafeAreaView', Platform: { Version: '27' }, Tabs: { Host: 'NativeTabs', Screen: 'NativeTab' }, Animated: { View: 'AnimatedView' },
    useRef: (initial:any) => initial instanceof Set ? visited : refs, useUI: () => ({ palette: { accent: 'accent', background: 'background' }, dark: true }), useHomeTabSwipe: (_selected: string, _busy: boolean, selectTab: Function) => ({ content: {}, selectTab }),
  });
  const props = { selected: 'Groups', busy: false, onSelect: (value: string) => selected.push(value), render: (value: string) => { rendered.push(value); return value; } };
  const tree = render(props); assert.equal(tree.type, 'NativeTabs'); assert.deepEqual(rendered, ['Groups']);
  for(const screen of tree.children[0]){const provider=screen.children[0];assert.equal(provider?.type,'SafeAreaProvider','native tab owns its safe-area context from first mount');assert.equal(provider.children[0]?.type,screen.props.screenKey==='Groups'?'AnimatedView':undefined,'viewport stays full height inside the local provider');assert.equal(screen.props.ios.overrideScrollViewContentInsetAdjustmentBehavior,false,'manual clearance must not be doubled by automatic insets');}
  assert.deepEqual(tree.children[0].map((screen: any) => screen.props.preventNativeSelection), [false, false, false, false], 'UIKit must be able to select before a JS event or destination render');
  tree.props.onTabSelected({ nativeEvent: { provenance: 4, selectedScreenKey: 'Friends', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends']); assert.equal(refs.current, 4);
  tree.props.onTabSelected({ nativeEvent: { provenance: 5, selectedScreenKey: 'Activity', actionOrigin: 'programmatic-js' } });
  assert.deepEqual(selected, ['Friends']);
  tree.props.onTabSelected({ nativeEvent: { provenance: 6, selectedScreenKey: 'Account', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Account'], 'another native tap is acknowledged before React commits the previous route');
  assert.equal(refs.current, 6);
  const people = render({ ...props, selected: 'Friends' });
  const [groups, friends] = people.children[0];
  assert.equal(groups.props.preventNativeSelection, false);
  assert.deepEqual(groups.children[0].children[0].props.style, { flex: 1 });
  assert.equal(friends.props.preventNativeSelection, false);
  people.props.onTabSelected({ nativeEvent: { provenance: 7, selectedScreenKey: 'Groups', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Account', 'Groups']);
  const busy = render({ ...props, busy: true }); assert.ok(busy.children[0].every((node: any) => node.props.preventNativeSelection));
  busy.props.onTabSelectionPrevented({ nativeEvent: { provenance: 7, selectedScreenKey: 'Groups', preventedScreenKey: 'Account' } });
  assert.deepEqual(selected, ['Friends', 'Account', 'Groups']);
  busy.props.onTabSelected({ nativeEvent: { provenance: 8, selectedScreenKey: 'Account', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Account', 'Groups'], 'account isolation remains a navigation boundary');
  assert.ok(render(props).children[0].every((node: any) => node.props.preventNativeSelection === false));
});

test('home tab navigation stays synchronous while activity data is missing on both platforms', () => {
  const file = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler = '', busy = '';
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(file) === 'HomeTabs') {
      for (const prop of node.attributes.properties) if (ts.isJsxAttribute(prop) && prop.initializer && ts.isJsxExpression(prop.initializer)) {
        if (prop.name.getText(file) === 'onSelect') handler = prop.initializer.expression!.getText(file);
        if (prop.name.getText(file) === 'busy') busy = prop.initializer.expression!.getText(file);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file); assert.ok(handler); assert.equal(busy, 'authHeld', 'background loading must not lock tabs');
  for (const platform of ['ios', 'android']) {
    const actions: string[] = [], owner = { current: 'old' };
    const select = new Function('env', `with(env){${ts.transpile(`const select = ${handler};`, { target: ts.ScriptTarget.ES2022 })}; return select;}`)({
      setShowArchived() {}, setShowHidden() {}, activityOwner: owner, setActivityError() {},
      session: {}, readScope: () => 'scope', readPrefetch: { fresh: () => false },
      navigate: (_screen: string, params: { tab: string }) => actions.push(params.tab),
      fetch: () => { throw new Error('Tab navigation must not await HTTP'); },
    });
    for (const tab of ['Friends', 'Activity', 'Account', 'Groups']) {
      select(tab); assert.equal(actions.at(-1), tab, platform + ' selects in the same call');
    }
    assert.equal(owner.current, '', 'uncached activity can load after selection');
  }
});

test('web uses its supported input focus API so text editing never changes tabs', () => {
  const app = swipeHarness(); app.state.os = 'web'; app.render();
  app.handlers().onStartShouldSetPanResponderCapture();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), true);
  app.state.focused = true; app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
});

// Exercise the installed RN lifecycle, including x0 remaining zero until grant.
test('real React Native responder claims a root swipe before x0 is initialized', () => {
  const app = swipeHarness(true), h = app.nativeHandlers();
  const touch: any = { touchActive: true, startPageX: 200, startPageY: 200, startTimeStamp: 1, previousPageX: 200, previousPageY: 200, previousTimeStamp: 1, currentPageX: 200, currentPageY: 200, currentTimeStamp: 1 };
  const history = { touchBank: [touch], numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: 1 };
  const event = () => ({ nativeEvent: { pageX: touch.currentPageX, pageY: touch.currentPageY, touches: history.numberActiveTouches ? [{ pageX: touch.currentPageX, pageY: touch.currentPageY }] : [] }, touchHistory: history });
  assert.equal(h.onStartShouldSetResponderCapture(event()), false);
  touch.currentPageX = 170; touch.currentTimeStamp = 2; history.mostRecentTimeStamp = 2;
  assert.equal(h.onMoveShouldSetResponderCapture(event()), true, 'the native responder still has x0=0 here');
  h.onResponderGrant(event());
  touch.previousPageX = 170; touch.previousTimeStamp = 2; touch.currentPageX = 70; touch.currentTimeStamp = 3; history.mostRecentTimeStamp = 3;
  h.onResponderMove(event()); touch.touchActive = false; history.numberActiveTouches = 0; h.onResponderEnd(event()); h.onResponderRelease(event());
  assert.deepEqual(app.selected, ['Friends']);
});


test('swipes slide either way on release, while taps and reduced motion stay instant', () => {
  const app = swipeHarness();
  app.state.selected = 'Friends'; app.render();
  const h = app.handlers(), right = app.gesture({ dx: 120, vx: 0.7 });
  h.onStartShouldSetPanResponderCapture();
  h.onPanResponderMove(null, right);
  assert.equal(app.layout().content.style.transform[0].translateX.current, 0);
  h.onPanResponderRelease(null, right);
  assert.deepEqual(app.selected, ['Groups']);
  app.state.selected = 'Groups'; app.render();
  assert.deepEqual(app.slides, [-64]);

  app.layout().selectTab('Account');
  assert.equal(app.offsetsOnSelect.at(-1), 0, 'tap clears the running slide before requesting the destination');
  app.state.selected = 'Account'; app.render();
  assert.equal(app.layout().content.style.transform[0].translateX.current, 0);
  app.state.selected = 'Groups'; app.render();
  app.handlers().onStartShouldSetPanResponderCapture();
  app.handlers().onPanResponderRelease(null, app.gesture());
  app.state.selected = 'Friends'; app.render();
  assert.deepEqual(app.slides, [-64, 64]);
  app.state.motion = false; app.render();
  app.handlers().onStartShouldSetPanResponderCapture();
  app.handlers().onPanResponderRelease(null, right);
  app.state.selected = 'Groups'; app.render();
  assert.deepEqual(app.selected, ['Groups', 'Account', 'Friends', 'Groups']);
  assert.deepEqual(app.slides, [-64, 64]);
});
