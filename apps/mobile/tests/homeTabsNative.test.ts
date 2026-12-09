import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('native tab taps select immediately without waiting for React, including unvisited screens', () => {
  const React = { createElement: (type: unknown, props: any, ...children: any[]) => ({ type, props, children }) };
  const file = ts.createSourceFile(
    'HomeTabs.ios.tsx',
    readFileSync(new URL('../src/HomeTabs.ios.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getText(file).replace(/^export (?:default )?/, ''))
    .join('\n');
  const refs = { current: 0 },
    visited = { current: new Set<string>() },
    selected: string[] = [],
    rendered: string[] = [],
    actions: string[] = [];
  const platform = { Version: '27.0' };
  const appearance = { dark: true, colorFamily: 'orchid' };
  const context = {
    React,
    require: (path: string) => path,
    SafeAreaProvider: 'SafeAreaProvider',
    SafeAreaView: 'SafeAreaView',
    Platform: platform,
    FallbackTabLayout: 'FallbackTabs',
    Tabs: { Host: 'NativeTabs', Screen: 'NativeTab' },
    Animated: { View: 'AnimatedView' },
    useRef: (initial: any) => (initial instanceof Set ? visited : refs),
    useUI: () => ({ palette: { accent: 'accent', background: 'background' }, ...appearance }),
    useHomeTabSwipe: (_selected: string, _busy: boolean, selectTab: Function) => ({ content: {}, selectTab }),
  };
  const loadTabs = new Function(
    'env',
    `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return HomeTabs;}`,
  );
  const render = loadTabs(context);
  const props = {
    selected: 'Groups',
    busy: false,
    onAddBill: () => actions.push('Add bill'),
    onSelect: (value: string) => selected.push(value),
    render: (value: string) => {
      rendered.push(value);
      return value;
    },
  };
  const tree = render(props);
  assert.equal(tree.type, 'NativeTabs');
  assert.deepEqual(rendered, ['Groups']);
  assert.equal(tree.props.ios.prominentScreenKey, 'AddBill');
  assert.equal(tree.children[1].props.preventNativeSelection, true);
  const newBill = tree.children[1].props;
  assert.equal(newBill.ios.role, undefined);
  assert.equal(newBill.title, '');
  assert.equal(newBill.tabBarItemTestID, 'add-bill');
  assert.equal(newBill.tabBarItemAccessibilityLabel, 'New bill');
  assert.deepEqual(newBill.ios.icon, {
    type: 'imageSource',
    imageSource: '../assets/tab-icons/new-bill-orchid-dark.png',
    renderingMode: 'original',
  });
  assert.deepEqual(render({ ...props, selected: 'Friends' }).children[1].props, newBill);
  const activity = render({ ...props, selected: 'Activity' });
  assert.deepEqual(activity.children[1].props, newBill, 'Activity keeps New bill so the native tabs stay left-aligned');
  activity.props.onTabSelectionPrevented({ nativeEvent: { provenance: 1, preventedScreenKey: 'AddBill' } });
  assert.deepEqual(actions.splice(0), ['Add bill']);
  appearance.dark = false;
  appearance.colorFamily = 'cove';
  assert.equal(render(props).children[1].props.ios.icon.imageSource, '../assets/tab-icons/new-bill-cove-light.png');
  appearance.dark = true;
  appearance.colorFamily = 'obsidian';
  assert.equal(render(props).children[1].props.ios.icon.imageSource, '../assets/tab-icons/new-bill-basic-dark.png');
  for (const screen of tree.children[0]) {
    const provider = screen.children[0];
    assert.equal(provider?.type, 'SafeAreaProvider', 'native tab owns its safe-area context from first mount');
    assert.equal(
      provider.children[0]?.type,
      screen.props.screenKey === 'Groups' ? 'AnimatedView' : undefined,
      'viewport stays full height inside the local provider',
    );
    assert.equal(
      screen.props.ios.overrideScrollViewContentInsetAdjustmentBehavior,
      false,
      'manual clearance must not be doubled by automatic insets',
    );
  }
  assert.deepEqual(
    tree.children[0].map((screen: any) => screen.props.preventNativeSelection),
    [false, false, false],
    'UIKit must be able to select before a JS event or destination render',
  );
  tree.props.onTabSelected({ nativeEvent: { provenance: 4, selectedScreenKey: 'Friends', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends']);
  assert.equal(refs.current, 4);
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
  const busy = render({ ...props, busy: true });
  assert.ok(busy.children[0].every((node: any) => node.props.preventNativeSelection));
  busy.props.onTabSelectionPrevented({
    nativeEvent: { provenance: 7, selectedScreenKey: 'Groups', preventedScreenKey: 'AddBill' },
  });
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups']);
  busy.props.onTabSelected({ nativeEvent: { provenance: 8, selectedScreenKey: 'Activity', actionOrigin: 'user' } });
  assert.deepEqual(selected, ['Friends', 'Activity', 'Groups'], 'account isolation remains a navigation boundary');
  assert.deepEqual(actions, []);
  const unlocked = render(props);
  unlocked.props.onTabSelectionPrevented({
    nativeEvent: { provenance: 8, selectedScreenKey: 'Groups', preventedScreenKey: 'AddBill' },
  });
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
