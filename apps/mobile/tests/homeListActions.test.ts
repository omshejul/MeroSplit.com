import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { componentSource } from './sourceHarness.ts';

const source = ts.transpile(componentSource('src/HomeListActions.tsx'), {
  target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
});

function fixture(motionEnabled: boolean) {
  const refs: { current: any }[] = [];
  const effects: (() => void)[] = [];
  const animations: { duration: number; toValue: number }[] = [];
  let index = 0;
  const env = {
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props, children }) },
    Card: 'Card', SettingsRow: 'SettingsRow', Platform: { OS: 'ios' }, useUI: () => ({ motion: { enabled: motionEnabled } }),
    useRef: (current: unknown) => refs[index++] ??= { current },
    useLayoutEffect: (effect: () => void) => effects.push(effect),
    useEffect: (effect: () => void) => effects.push(effect),
    Animated: {
      View: 'Animated.View',
      Value: class {
        value: number;
        constructor(value: number) { this.value = value; }
        setValue(value: number) { this.value = value; }
      },
      timing: (_value: unknown, options: { duration: number; toValue: number }) => {
        animations.push(options);
        return { start() {}, stop() {} };
      },
    },
  };
  const { HomeListActions, FooterRow } = new Function('env', `with (env) { ${source}; return { HomeListActions, FooterRow }; }`)(env);
  const render = (component: any, props: object) => {
    index = 0;
    const tree = component(props);
    effects.splice(0).forEach(effect => effect());
    return tree;
  };
  return { render, HomeListActions, FooterRow, animations };
}

test('the home footer omits empty spacing and appends available actions after retained rows', () => {
  const { render, HomeListActions } = fixture(true);
  const review = () => {}, archived = () => {}, hidden = () => {};
  assert.equal(render(HomeListActions, { disabled: false }), null);
  const initial = render(HomeListActions, { disabled: false, review });
  assert.equal(initial.type, 'Card');
  assert.equal(initial.props.style.marginTop, 24);
  const updated = render(HomeListActions, { disabled: false, review, archived, hidden });
  const rows = updated.children.flat().map((child: any) => child.props);
  assert.deepEqual(rows.map((row: any) => row.icon), ['history', 'archive', 'hidden']);
  assert.deepEqual(rows.map((row: any) => row.onPress), [review, archived, hidden]);
  assert.deepEqual(rows.map((row: any) => row.animate), [false, true, true]);
  assert.equal(render(HomeListActions, { disabled: false }), null);
});

test('an arriving action fades for 150ms only when motion is enabled', () => {
  for (const motion of [true, false]) {
    const { render, FooterRow, animations } = fixture(motion);
    const tree = render(FooterRow, { icon: 'archive', label: 'Archived groups', animate: true });
    assert.equal(tree.children[0].props.iconTile, true);
    assert.equal(animations.length, motion ? 1 : 0);
    if (motion) assert.equal(animations[0].duration, 150);
    else assert.equal(tree.props.style.opacity, 1);
  }
});
