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
    const code = babel.transformSync(readFileSync(filename, 'utf8'), {
      filename,
      babelrc: false,
      configFile: false,
      plugins: [
        nativeRequire.resolve('babel-plugin-syntax-hermes-parser'),
        nativeRequire.resolve('@babel/plugin-transform-flow-strip-types'),
        nativeRequire.resolve('@babel/plugin-transform-modules-commonjs'),
      ],
    }).code;
    const module = { exports: {} as any };
    new Function('require', 'module', 'exports', code)(
      (name: string) => {
        assert.equal(name, './TouchHistoryMath');
        return load('TouchHistoryMath');
      },
      module,
      module.exports,
    );
    return module.exports;
  };
  return load('PanResponder').default;
}

function swipeHarness(real = false) {
  const state = { selected: 'Groups', busy: false, focused: false, rtl: false, os: 'ios', motion: true };
  const selected: string[] = [],
    refs: any[] = [],
    slides: number[] = [],
    offsetsOnSelect: number[] = [];
  let cursor = 0,
    handlers: any,
    nativeHandlers: any,
    layout: any;
  class Value {
    current = 0;
    setValue(value: number) {
      this.current = value;
    }
    stopAnimation() {}
  }
  const file = ts.createSourceFile(
    'swipe.ts',
    readFileSync(new URL('../src/useHomeTabSwipe.ts', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getText(file).replace(/^export /, ''))
    .join('\n');
  const useSwipe = new Function(
    'env',
    `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022 })};return useHomeTabSwipe;}`,
  )({
    useRef: (initial: unknown) => (refs[cursor++] ??= { current: initial }),
    useLayoutEffect: (effect: () => void) => effect(),
    Animated: { Value, timing: (value: Value) => ({ start: () => slides.push(value.current) }) },
    useUI: () => ({ motion: { enabled: state.motion } }),
    useMemo: (fn: () => unknown) => fn(),
    useWindowDimensions: () => ({ width: 390 }),
    Platform: {
      get OS() {
        return state.os;
      },
    },
    I18nManager: {
      get isRTL() {
        return state.rtl;
      },
    },
    hasFocusedInput: () => state.focused,
    PanResponder: {
      create: (value: unknown) => {
        handlers = value;
        if (!real) {
          const start = handlers.onStartShouldSetPanResponderCapture;
          handlers.onStartShouldSetPanResponderCapture = (event = { nativeEvent: { pageX: 200, touches: [{ pageX: 200 }] } }) =>
            start(event);
        }
        const result = real ? actualPanResponder().create(value) : { panHandlers: value };
        nativeHandlers = result.panHandlers;
        return result;
      },
    },
  });
  const render = () => {
    cursor = 0;
    layout = useSwipe(state.selected, state.busy, (tab: string) => {
      selected.push(tab);
      offsetsOnSelect.push(layout.content.style.transform[0].translateX.current);
    });
  };
  render();
  return {
    state,
    selected,
    slides,
    offsetsOnSelect,
    render,
    layout: () => layout,
    handlers: () => handlers,
    nativeHandlers: () => nativeHandlers,
    gesture: (changes = {}) => ({ dx: -120, dy: 3, vx: -0.7, x0: 0, numberActiveTouches: 1, ...changes }),
  };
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
    const app = swipeHarness();
    app
      .handlers()
      .onStartShouldSetPanResponderCapture({ nativeEvent: { pageX: change.x0 ?? 200, touches: [{ pageX: change.x0 ?? 200 }] } });
    assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture(change)), false);
  }
  const app = swipeHarness();
  app.state.focused = true;
  app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
  app.state.focused = false;
  app.state.busy = true;
  app.render();
  assert.equal(app.handlers().onMoveShouldSetPanResponderCapture(null, app.gesture()), false);
  app.state.busy = false;
  app.render();
  app.handlers().onStartShouldSetPanResponderCapture();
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
