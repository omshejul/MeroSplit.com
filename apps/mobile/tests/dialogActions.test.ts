import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { dialogLayout } from '../src/theme.ts';
import { componentSource } from './sourceHarness.ts';

type Element = { type: string; props: Record<string, any>; children: any[] };

test('dialog actions use one trailing row when they fit and stack primary first when labels grow', () => {
  const React = {
    Children: { toArray: (children: unknown[]) => children },
    isValidElement: (element: unknown) => !!element,
    createElement: (type: string, props: Record<string, any>, ...children: any[]): Element => ({ type, props, children }),
    cloneElement: (element: Element, props: Record<string, any>): Element => ({ ...element, props: { ...element.props, ...props } }),
  };
  const states: any[] = [];
  let cursor = 0, clipped = false;
  const code = ts.transpile(componentSource('src/DialogActions.tsx'), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const render = new Function('env', `with (env) {${code}; return DialogActions;}`)({
    React, View: 'View', pageGutter: 16, dialogLayout,
    useDialogScrollEdge: () => ({ clipped }),
    useUI: () => ({ palette: { outline: '#808080', line: '#3A3A3A' } }),
    StyleSheet: { create: (style: unknown) => style, flatten: (style: unknown) => style },
    useState(initial: unknown) {
      const index = cursor++;
      states[index] ??= initial;
      return [states[index], (update: any) => { states[index] = typeof update === 'function' ? update(states[index]) : update; }];
    },
  });
  const children = ['Done', 'Try again', 'Open'].map(title => React.createElement('Button', {
    title, numberOfLines: 1, kind: title === 'Done' ? 'text' : 'tonal',
  }));
  function layout() {
    cursor = 0;
    const tree = render({ children });
    const [divider, content] = tree.children;
    const [measurement, visible] = content.children;
    return { divider, content, measured: measurement.children[0].children[0], visible };
  }
  const event = (width: number) => ({ nativeEvent: { layout: { width } } });
  assert.equal(layout().divider, false);
  clipped = true;
  assert.deepEqual(layout().divider.props.style[1], { backgroundColor: '#3A3A3A' });
  clipped = false;
  const { content, measured } = layout();
  content.props.onLayout(event(296));
  measured.forEach((entry: Element, index: number) => entry.props.onLayout(event([80, 96, 80][index])));
  const horizontal = layout().visible;
  assert.equal(horizontal.props.style.flexDirection, 'row');
  assert.equal(horizontal.props.style.justifyContent, 'flex-end');
  assert.equal(horizontal.children[0][0].props.style({})[1].paddingHorizontal, 12);
  assert.equal(horizontal.children[0][0].props.style({}).at(-1).minWidth, 0);
  assert.deepEqual(horizontal.children[0].map((entry: Element) => entry.props.title), ['Done', 'Try again', 'Open']);

  measured[1].props.onLayout(event(140));
  const stacked = layout().visible;
  assert.equal(stacked.props.style.flexDirection, 'column');
  assert.equal(stacked.props.style.gap, 12);
  assert.deepEqual(stacked.children[0].map((entry: Element) => entry.props.title), ['Open', 'Try again', 'Done']);
  for (const entry of stacked.children[0]) {
    assert.equal(entry.props.numberOfLines, undefined);
    assert.equal(entry.props.style({}).at(-1).width, '100%');
  }
});


test('the action edge responds to clipped content, scrolling to the end, and a list that fits', () => {
  const code = ts.transpile(componentSource('src/dialogScrollEdge.tsx'), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  let clipped = false;
  const hook = new Function('env', `with(env) {${code}; return useDialogScrollMetrics;}`)({
    createContext: (initial: unknown) => initial,
    useContext: () => ({ setClipped: (value: boolean) => { clipped = value; } }),
    useRef: (current: unknown) => ({ current }),
    useEffect: () => {},
    dialogLayout,
  });
  const metrics = hook();
  metrics.onLayout({ nativeEvent: { layout: { height: 100 } } });
  metrics.onContentSizeChange(250, 160);
  assert.equal(clipped, true);
  metrics.onScroll({ nativeEvent: { contentOffset: { y: 60 }, contentSize: { height: 160 }, layoutMeasurement: { height: 100 } } });
  assert.equal(clipped, false);
  metrics.onScroll({ nativeEvent: { contentOffset: { y: 30 }, contentSize: { height: 160 }, layoutMeasurement: { height: 100 } } });
  assert.equal(clipped, true);
  metrics.onContentSizeChange(250, 80);
  assert.equal(clipped, false);
});
