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
    hasFocusedInput: () => state.focused,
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
  app.state.selected = 'Activity'; app.render();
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

test('the default home tab component uses the custom layout and forwards its navigation actions', () => {
  const React = { createElement: (type: unknown, props: any, ...children: any[]) => ({ type, props, children }) };
  const url = new URL('../src/HomeTabs.tsx', import.meta.url);
  const source = readFileSync(url, 'utf8').replace(/^import .*$/gm, '').replace(/^export (?:default )?/gm, '');
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const load = new Function('React', 'FallbackTabLayout', code + ';return HomeTabs;');
  const onAddBill = () => {}, onSelect = () => {}, render = () => null;
  const props = { selected: 'Activity', busy: false, onAddBill, onSelect, render };
  assert.deepEqual(load(React, 'SharedTabs')(props).props, props);
});


test('native tab taps select immediately without waiting for React, including unvisited screens', () => {
  const React = { createElement: (type: unknown, props: any, ...children: any[]) => ({ type, props, children }) };
  const file = ts.createSourceFile('HomeTabs.ios.tsx', readFileSync(new URL('../src/HomeTabs.ios.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = file.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(file).replace(/^export (?:default )?/, '')).join('\n');
  const refs = { current: 0 }, visited = { current: new Set<string>() }, selected: string[] = [], rendered: string[] = [], actions: string[] = [];
  const platform = { Version: '27.0' };
  const appearance = { dark: true, colorFamily: 'orchid' };
  const context = {
    React, require: (path: string) => path, SafeAreaProvider:'SafeAreaProvider', SafeAreaView:'SafeAreaView', Platform: platform, FallbackTabLayout: 'FallbackTabs', Tabs: { Host: 'NativeTabs', Screen: 'NativeTab' }, Animated: { View: 'AnimatedView' },
    useRef: (initial:any) => initial instanceof Set ? visited : refs, useUI: () => ({ palette: { accent: 'accent', background: 'background' }, ...appearance }), useHomeTabSwipe: (_selected: string, _busy: boolean, selectTab: Function) => ({ content: {}, selectTab }),
  };
  const loadTabs = new Function('env', `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return HomeTabs;}`);
  const render = loadTabs(context);
  const props = { selected: 'Groups', busy: false, onAddBill: () => actions.push('Add bill'), onSelect: (value: string) => selected.push(value), render: (value: string) => { rendered.push(value); return value; } };
  const tree = render(props); assert.equal(tree.type, 'NativeTabs'); assert.deepEqual(rendered, ['Groups']);
  assert.equal(tree.props.ios.prominentScreenKey, 'AddBill');
  assert.equal(tree.children[1].props.preventNativeSelection, true);
  const newBill = tree.children[1].props;
  assert.equal(newBill.ios.role, undefined);
  assert.equal(newBill.title, '');
  assert.equal(newBill.tabBarItemTestID, 'add-bill');
  assert.equal(newBill.tabBarItemAccessibilityLabel, 'New bill');
  assert.deepEqual(newBill.ios.icon, {
    type: 'imageSource', imageSource: '../assets/tab-icons/new-bill-orchid-dark.png', renderingMode: 'original',
  });
  assert.deepEqual(render({ ...props, selected: 'Friends' }).children[1].props, newBill);
  const activity = render({ ...props, selected: 'Activity' });
  assert.equal(activity.children[1], false);
  assert.equal(activity.props.ios.prominentScreenKey, undefined);
  activity.props.onTabSelectionPrevented({ nativeEvent: { provenance: 1, preventedScreenKey: 'AddBill' } });
  assert.deepEqual(actions, []);
  appearance.dark = false;
  appearance.colorFamily = 'cove';
  assert.equal(render(props).children[1].props.ios.icon.imageSource, '../assets/tab-icons/new-bill-cove-light.png');
  appearance.dark = true;
  appearance.colorFamily = 'obsidian';
  assert.equal(render(props).children[1].props.ios.icon.imageSource, '../assets/tab-icons/new-bill-basic-dark.png');
  for(const screen of tree.children[0]){const provider=screen.children[0];assert.equal(provider?.type,'SafeAreaProvider','native tab owns its safe-area context from first mount');assert.equal(provider.children[0]?.type,screen.props.screenKey==='Groups'?'AnimatedView':undefined,'viewport stays full height inside the local provider');assert.equal(screen.props.ios.overrideScrollViewContentInsetAdjustmentBehavior,false,'manual clearance must not be doubled by automatic insets');}
  assert.deepEqual(tree.children[0].map((screen: any) => screen.props.preventNativeSelection), [false, false, false], 'UIKit must be able to select before a JS event or destination render');
  tree.props.onTabSelected({ nativeEvent: { provenance: 4, selectedScreenKey: 'Friends', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends']); assert.equal(refs.current, 4);
  tree.props.onTabSelected({ nativeEvent: { provenance: 5, selectedScreenKey: 'Activity', actionOrigin: 'programmatic-js' } });
  assert.deepEqual(selected, ['Friends']);
  tree.props.onTabSelected({ nativeEvent: { provenance: 6, selectedScreenKey: 'Activity', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Activity'], 'another native tap is acknowledged before React commits the previous route');
  assert.equal(refs.current, 6);
  const people = render({ ...props, selected: 'Friends' });
  const [groups, friends] = people.children[0];
  assert.equal(groups.props.preventNativeSelection, false);
  assert.deepEqual(groups.children[0].children[0].props.style, { flex: 1 });
  assert.equal(friends.props.preventNativeSelection, false);
  people.props.onTabSelected({ nativeEvent: { provenance: 7, selectedScreenKey: 'Groups', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups']);
  const busy = render({ ...props, busy: true }); assert.ok(busy.children[0].every((node: any) => node.props.preventNativeSelection));
  busy.props.onTabSelectionPrevented({ nativeEvent: { provenance: 7, selectedScreenKey: 'Groups', preventedScreenKey: 'AddBill' } });
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups']);
  busy.props.onTabSelected({ nativeEvent: { provenance: 8, selectedScreenKey: 'Activity', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups'], 'account isolation remains a navigation boundary');
  assert.deepEqual(actions, []);
  const unlocked = render(props);
  unlocked.props.onTabSelectionPrevented({ nativeEvent: { provenance: 8, selectedScreenKey: 'Groups', preventedScreenKey: 'AddBill' } });
  assert.deepEqual(actions, ['Add bill']);
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups'], 'Add bill must leave the selected tab unchanged');

  // Reload the platform module because the native tab role is fixed at mount.
  for (const version of ['26.0', '26.1', '18.7']) {
    platform.Version = version;
    const fallback = loadTabs(context)(props);
    if (version === '18.7') {
      assert.equal(fallback.type, 'FallbackTabs');
      assert.equal(fallback.props.onAddBill, props.onAddBill);
    } else {
      assert.equal(fallback.props.ios.prominentScreenKey, undefined);
      assert.equal(fallback.children[1].props.ios.role, version === '26.1' ? 'search' : undefined);
      assert.equal(fallback.children[1].props.ios.systemItem, version === '26.0' ? 'search' : undefined);
    }
  }
});
