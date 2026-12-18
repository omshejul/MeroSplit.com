import { mobileText, radii, sectionSpacing } from '../src/theme.ts';
import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { signInTopPadding } from '../src/authLayoutMetrics.ts';

export const require = createRequire(import.meta.url);

export const nativeRequire = createRequire(require.resolve('react-native/package.json'));

export const babel = nativeRequire('@babel/core');

export const presetRequire = createRequire(nativeRequire.resolve('babel-preset-expo'));

export type Node = { type: any; props: any; children: any[] };

export const React = { createElement: (type: any, props: any, ...children: any[]): Node => ({ type, props: props ?? {}, children }) };

export const nodes = (value: any): Node[] =>
  Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'children' in value ? [value, ...nodes(value.children)] : [];

export const one = (tree: Node, id: string) => {
  const found = nodes(tree).filter(n => n.props.testID === id);
  assert.equal(found.length, 1);
  return found[0];
};

// Execute the installed RN implementation. Native event delivery and Yoga's
// single flex-child constraint are supplied by the host, not a fake KAV formula.
export function keyboardBoundary(os: string) {
  const listeners = new Map<string, Function>();
  class Component {
    props: any; state: any;
    constructor(props: any) { this.props = props; }
    setState(update: any) { this.state = { ...this.state, ...update }; }
  }
  const keyboard = {
    isVisible: () => false,
    addListener: (name: string, callback: Function) => { listeners.set(name, callback); return { remove: () => listeners.delete(name) }; },
  };
  const exports: any = {};
  const file = require.resolve('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView');
  const output = babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    configFile: false,
    babelrc: false,
    plugins: [
      'babel-plugin-syntax-hermes-parser',
      '@babel/plugin-transform-flow-strip-types',
      '@babel/plugin-transform-react-jsx',
      '@babel/plugin-transform-modules-commonjs',
    ].map(name => presetRequire.resolve(name)),
  }).code;
  runInNewContext(output, {
    exports,
    require: (name: string) => {
      if (name.startsWith('@babel/runtime/')) return nativeRequire(name);
      if (name === 'react/jsx-runtime')
        return {
          jsx: (type: any, props: any) => React.createElement(type, props, props.children),
          jsxs: (type: any, props: any) => React.createElement(type, props, props.children),
        };
      if (name === 'react') return { ...React, Component, createRef: () => ({ current: null }) };
      if (name.includes('StyleSheet')) return { compose: (a: any, b: any) => [a, b] };
      if (name.includes('LayoutAnimation')) return { configureNext() {}, Types: {} };
      if (name.includes('Platform')) return { OS: os };
      if (name.includes('AccessibilityInfo')) return { prefersCrossFadeTransitions: async () => false };
      if (name === './Keyboard') return keyboard;
      if (name.endsWith('/View')) return 'View';
      throw new Error(name);
    },
  });
  return { KAV: exports.default, listeners };
}

export function layout(os: string, top: number, visualViewport?: any) {
  const { KAV, listeners } = keyboardBoundary(os);
  const source = ts.createSourceFile(
    'SignInLayout.tsx',
    readFileSync(new URL('../src/SignInLayout.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const decl = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'SignInLayout')!;
  let cursor = 0;
  const state: any[] = [], cleanup: Function[] = [];
  let mounted = false;
  const scope = { React, View: 'View', ScrollView: 'ScrollView', Image: 'Image', Text: 'Text', IconAction: 'IconAction',
    KeyboardAvoidingView: KAV, Platform: { OS: os }, mobileText, radii, sectionSpacing, useWindowDimensions: () => ({ width: 390 }),
    require: () => 'mark', window: { visualViewport }, signInTopPadding, useUI: () => ({ palette: {}, ui: {} }), useSafeAreaInsets: () => ({ top, bottom: 24 }),
    useState: (initial: any) => { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], (value: any) => { state[i] = value; }]; },
    useEffect: (effect: Function) => { if (!mounted) { const stop = effect(); if (stop) cleanup.push(stop); } } };
  const render = new Function(
    'env',
    `with(env){` +
    `${ts.transpileModule(decl.getText(source).replace(/^export default /, ''), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
    }).outputText};return SignInLayout;}`,
  )(withSharedUI(scope));
  return {
    KAV,
    listeners,
    render: (props: any) => { cursor = 0; const tree = render(props); mounted = true; return tree; },
    cleanup: () => cleanup.forEach(stop => stop()),
  };
}

export const density = 420 / 160;

// Exact AAB30 native failure: ScrollView[0,109][1080,1857], IMEtop1048.
export const top = 109 / density, fullHeight = (1857 - 109) / density, keyboardY = 1048 / density;

export const event = (height: number) => ({ persist() {}, nativeEvent: { layout: { x: 0, y: 0, width: 1080 / density, height } } });

export function flat(style: any): any { return Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style ?? {}; }

export async function avoid(host: ReturnType<typeof layout>, tree: Node, frameHeight: number, keyboardTop: number) {
  const boundary = nodes(tree).find(n => n.type === host.KAV);
  if (!boundary) return { available: frameHeight, instance: null };
  const instance = new host.KAV({ ...boundary.props, children: boundary.children });
  instance.componentDidMount(); await instance._onLayout(event(frameHeight));
  instance._onKeyboardChange({ duration: 0, endCoordinates: { screenY: keyboardTop } });
  await instance._updateBottomIfNecessary();
  const style = flat(instance.render().props.style);
  return { available: (style.height ?? frameHeight) - (style.paddingTop ?? 0) - (style.paddingBottom ?? 0), instance };
}
