import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { require, babel, presetRequire, React, nodes, one, layout, density, top, fullHeight, keyboardY, event, avoid } from './signInKeyboardTestHelpers.ts';

function nativeScrollHandlers(props: any) {
  const source = readFileSync(require.resolve('react-native/Libraries/Components/ScrollView/ScrollView'), 'utf8');
  const output = babel.transformSync(source, {
    filename: 'ScrollView.js',
    configFile: false,
    babelrc: false,
    ast: true,
    plugins: ['babel-plugin-syntax-hermes-parser', '@babel/plugin-transform-flow-strip-types', '@babel/plugin-transform-react-jsx'].map((name) =>
      presetRequire.resolve(name),
    ),
  });
  const selected: any[] = [];
  babel.traverse(output.ast, {
    ClassProperty(path: any) {
      if (['_handleScrollBeginDrag', '_handleStartShouldSetResponderCapture'].includes(path.node.key.name)) selected.push(path.node);
    },
  });
  assert.equal(selected.length, 2);
  const generate = presetRequire('@babel/generator').default;
  let dismissed = 0, focused = true;
  const env = {
    Platform: { OS: 'android' },
    FrameRateLogger: { beginScroll() {} },
    dismissKeyboard: () => { dismissed++; focused = false; },
    TextInputState: { isTextInput: () => false },
  };
  const Handlers = new Function(
    'env',
    `with(env){return class { constructor(props){this.props=props;}` +
    ` _isAnimating=()=>false; _softKeyboardIsDetached=()=>false;` +
    ` _keyboardIsDismissible=()=>true;` +
    ` ${selected.map((node) => generate(node).code).join('\n')} };}`,
  )(withSharedUI(env));
  return { handler: new Handlers(props), dismissCount: () => dismissed, isFocused: () => focused };
}

test('real Android ScrollView drag keeps the IME open and handled Send taps are not captured to dismiss it', async (t) => {
  const host = layout('android', top), tree = host.render({ children: 'form', busy: false });
  const scroll = nodes(tree).find(n => n.type === 'ScrollView')!;
  const { handler, dismissCount, isFocused } = nativeScrollHandlers(scroll.props);
  handler._handleScrollBeginDrag({ nativeEvent: {} });
  assert.equal(isFocused(), true, 'Real drag handler leaves the focused input alone');
  assert.equal(dismissCount(), 0, 'Scrolling to Send must not merely dismiss the keyboard');
  assert.equal(handler._handleStartShouldSetResponderCapture({ target: {} }), false, 'The first handled action tap reaches the button');
  assert.notEqual(scroll.props.scrollEnabled, false);
  const { available, instance } = await avoid(host, tree, fullHeight, keyboardY);
  // Native measured Send[1100..1226], with already-minimal24dp top padding.
  // Even the smallest possible intrinsic group ending at Send gives enough
  // actual scroll extent to bring both Email and Send wholly above the IME.
  const sendBottom = (1226 - 109) / density, minimumGroupHeight = sendBottom - 24;
  one(tree, 'signin-group').props.onLayout(event(minimumGroupHeight));
  one(tree, 'signin-viewport').props.onLayout(event(available));
  const measured = nodes(host.render({ children: 'form', busy: false })).find(n => n.type === 'ScrollView')!;
  const style = measured.props.contentContainerStyle;
  assert.equal(style.paddingTop, 24);
  const range = Math.max(0, style.paddingTop + minimumGroupHeight + style.paddingBottom - available);
  const required = sendBottom - available;
  t.diagnostic(
    JSON.stringify({
      scenario: 'Send-reachable-by-scroll-without-dismiss',
      keyboardDismissCalls: dismissCount(),
      focusRetainedByJSHandler: isFocused(),
      predictedMinimumScrollRangePx: range * density,
      requiredScrollPx: required * density,
      SendAfterScrollPx: [1100 - required * density, 1226 - required * density],
      EmailAfterScrollPx: [942 - required * density, 1068 - required * density],
    }),
  );
  assert.ok(required > 0 && range >= required, 'Send must be scroll-reachable while IME remains open');
  assert.ok((1226 / density - required) <= keyboardY + 0.001);
  assert.ok((1068 / density - required) <= keyboardY, 'Email also remains visible at that offset');
  instance?.componentWillUnmount();
});

test('actual AppFrame owns safe-area top and only Android sign-in adds keyboard avoidance', () => {
  const source = ts.createSourceFile(
    'AppNavigation.tsx',
    readFileSync(new URL('../src/AppNavigation.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const frame = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'AppFrame')!;
  for (const os of ['android', 'ios', 'web']) {
    const host = layout(os, top), child = host.render({ children: 'form', busy: false });
    const env = {
      React,
      View: 'View',
      SafeAreaView: 'SafeAreaView',
      StatusBar: 'StatusBar',
      KeyboardAvoidingView: host.KAV,
      Platform: { OS: os },
      useUI: () => ({ palette: {}, dark: false }),
    };
    const render = new Function(
      'env',
      `with(env){` +
      `${ts.transpileModule(frame.getText(source).replace(/^export /, ''), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      }).outputText};return AppFrame;}`,
    )(withSharedUI(env));
    const tree = render({ children: child });
    assert.notEqual(nodes(tree).find(n => n.type === 'SafeAreaView')!.props.edges.top, 'off');
    const active = nodes(tree).filter(n => n.type === host.KAV && n.props.behavior);
    assert.equal(active.length, os === 'web' ? 0 : 1, 'Avoid stacking Android and iOS keyboard adjustments');
    if (os === 'android') assert.equal(active[0].props.keyboardVerticalOffset, top, 'Account for the safe-area owning ancestor');
  }
});
