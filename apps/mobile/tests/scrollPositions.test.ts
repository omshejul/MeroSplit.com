import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { navigationHarness, StackActions, module } from './nativeNavigationTestHelpers.ts';

for (const [name, path] of [['archivedGroups', 'archived-groups'], ['removedGroups', 'removed-groups']] as const) {
  test(name + ' preserves the mounted list and home scroll views through a swipe and Back', () => {
    const h = navigationHarness();
    const home = h.navigation().route.key;
    h.navigation().go(name);
    const list = h.navigation().route.key;
    assert.deepEqual(h.names(), ['home', name]);
    h.navigation().go('group', { groupId: 'g' });
    h.navigation().go('members');
    h.navigation().back(true);
    h.apply(StackActions.pop(1));
    assert.equal(h.navigation().route.key, list);
    h.apply(StackActions.pop(1));
    assert.deepEqual(h.names(), ['home']);
    assert.equal(h.navigation().route.key, home);
    h.navigation().go(name);
    h.navigation().back(true);
    assert.equal(h.navigation().route.key, home);
  });
  test(name + ' has Groups as its parent on direct web entry', () => {
    const { webLinking } = module();
    const state = webLinking.getStateFromPath('/app/' + path, webLinking.config);
    assert.deepEqual(state.routes.map((route: any) => route.name), ['home', name]);
    assert.equal(state.routes[0].params.tab, 'Groups');
  });
}
test('shared home tabs keep previously visited content mounted', () => {
 const source = readFileSync(new URL('../src/FallbackTabLayout.tsx', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export default /gm, '');
 const slots: any[] = [], calls: string[] = [];
 const paddings: number[] = [];
 let cursor = 0;
 const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props, children }) };
 const env = {
  React, View: 'View', Animated: { View: 'Animated' }, AppTabs: 'AppTabs',
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } },
  pageGutter: 16, useSafeAreaInsets: () => ({ bottom: 34 }), useState: (height: number) => [height || 56, () => {}],
  useHomeTabSwipe: () => ({ content: { style: { flex: 1 } } }),
  useRef: (value: any) => slots[cursor++] ??= { current: value },
 };
 const code = ts.transpile(source, { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 });
 const component = new Function('env', 'with(env){' + code + ';return FallbackTabLayout;}')(env);
 const render = (selected: string) => {
  cursor = 0;
  calls.length = 0;
  return component({ selected, busy: false, onSelect() {},
   render: (tab: string, padding: number) => { calls.push(tab); paddings.push(padding); return tab; } });
 };
 render('Groups');
 assert.deepEqual(calls, ['Groups']);
 assert.equal(paddings[0], 56 + 34 + 16);
 render('Activity');
 assert.deepEqual(new Set(calls), new Set(['Groups', 'Activity']));
 const tree = render('Groups');
 assert.deepEqual(new Set(calls), new Set(['Groups', 'Activity']));
 const nodes = (value: any): any[] => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.children)] : [];
 const hidden = nodes(tree).find(value => value.type === 'Animated' && value.props?.['aria-hidden']);
 assert.ok(hidden);
 assert.equal(hidden.props.style.position, 'absolute');
 assert.equal(hidden.props.style.opacity, 0);
 assert.equal(hidden.props.pointerEvents, 'none');
 assert.equal(hidden.props.importantForAccessibility, 'no-hide-descendants');
});
