import { readAppSource } from './appSource.ts';
import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { type Element, React, nodes, tick, deferred, source } from './themeChoiceTestHelpers.ts';

function appFunction(name: string, env: Record<string, any>) {
  const parsed = ts.createSourceFile('App.tsx', readAppSource(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const app = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'useAppRequests') as ts.FunctionDeclaration;
  const fn = app.body!.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)!;
  return new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${ts.transpile(fn.getText(parsed), { target: ts.ScriptTarget.ES2022 })};return ${name};}`,
  )(withSharedUI(env));
}

test('background sync never drives the pull spinner; a user pull shows it until its own work settles, including rejected pulls', async () => {
  const app = readAppSource();
  assert.match(app, /<RefreshControl refreshing=\{false\}[^>]*onRefresh=\{pullToRefresh\}/);
  assert.doesNotMatch(app, /refreshing=\{busy\}/);
  for (const [screen, tab, kind] of [['home', 'Groups', 'sync'], ['group', 'Groups', 'sync'], ['home', 'Activity', 'activity']] as const) {
    const pulls: boolean[] = [], calls: string[] = [], work = deferred<void>();
    const env = {
      screen,
      tab,
      owner: 'owner',
      groupId: 'g',
      ownerRef: { current: 'owner' },
      activeGroupRef: { current: 'g' },
      setLedgerRevision() {},
      setPulling: (value: boolean) => pulls.push(value),
      sync: async () => { calls.push('sync'); },
      background: async (action: () => Promise<void>) => { await action(); await work.promise; },
      refreshActivity: async () => { calls.push('activity'); await work.promise; },
    };
    appFunction('pullToRefresh', env)();
    await tick();
    assert.deepEqual(pulls, [true]);
    assert.deepEqual(calls, [kind]);
    work.resolve();
    await tick();
    assert.deepEqual(pulls, [true, false]);
  }
  for (const failure of ['Please wait for the current action.', 'Offline']) {
    const pulls: boolean[] = [];
    appFunction('pullToRefresh', {
      screen: 'home',
      tab: 'Groups',
      owner: 'owner',
      groupId: 'g',
      ownerRef: { current: 'owner' },
      activeGroupRef: { current: 'g' },
      setLedgerRevision() {},
      setPulling: (value: boolean) => pulls.push(value),
      sync: async () => {},
      background: async () => { throw new Error(failure); },
    })();
    await tick();
    assert.deepEqual(pulls, [true, false], `${failure} does not leave the spinner stuck`);
  }
});

test('header keeps action positions unchanged while automatic work is pending', () => {
  const env: Record<string, any> = {
    React,
    View: 'View',
    Text: 'Text',
    ActivityIndicator: 'ActivityIndicator',
    IconAction: 'IconAction',
    useUI: () => ({ palette: { text: 'text' } }),
  };
  const header = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${source('src/ScreenHeader.tsx', ['ScreenHeader'])};return ScreenHeader;}`,
  )(withSharedUI(env));
  const styles = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';const pageWidthStyle={};const radii={};` +
    `const Platform=env.Platform??{OS:"web"};` +
    `const StyleSheet={create:v=>v};${source('src/ScreenHeader.tsx', ['titleTopPadding', 'styles'])};return styles;}`,
  )(withSharedUI(env));
  env.styles=styles;
  const props={title:'Goa trip',onBack(){},children:React.createElement('IconAction',{name:'add'})};
  const idle=header({...props,busy:false}),busy=header({...props,busy:true});
  const shape=(tree:Element)=>tree.children.flat().filter(Boolean).map((n:Element)=>n.type);
  assert.deepEqual(shape(idle),['IconAction','View','IconAction']);
  assert.deepEqual(shape(idle),shape(busy));
  assert.ok(!nodes(busy).some(n=>n.type==='ActivityIndicator'));
  assert.equal(styles.titleArea.minWidth,0);
});

test('screen titles can wrap to two lines with controls aligned to the first line', () => {
  const env = withSharedUI({ React, View: 'View', SectionHeading: 'SectionHeading', IconAction: 'IconAction' });
  const code = source('src/ScreenHeader.tsx', ['titleTopPadding', 'styles', 'ScreenHeader']);
  const render = new Function('env', `with(env){${code};return ScreenHeader;}`)(env);
  const tree = render({ title: 'Removed from my list', onBack() {}, onFeedback() {} });
  const heading = nodes(tree).find(node => node.type === 'SectionHeading')!;
  assert.equal(heading.props.numberOfLines, 2);
  assert.equal(heading.props.ellipsizeMode, 'tail');
  assert.equal(tree.props.style.at(-1).alignItems, 'flex-start');
  const title = nodes(tree).find(node => node.children.includes(heading))!;
  assert.equal(title.props.style[0].paddingTop + heading.props.style.lineHeight / 2, 22);
});
