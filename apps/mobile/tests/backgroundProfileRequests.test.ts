import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { React, app, deferred, fixture, nodes, production } from './backgroundRequestsFixtures.ts';

test('the actual ProfileSettings callsite keeps a typed name draft editable during a deferred bill read', async () => {
  const f = fixture(),
    pending = production('openBill', f.env)({ id: 'bill' });
  let element: ts.JsxSelfClosingElement | undefined;
  function visit(n: ts.Node) {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(app) === 'ProfileSettings') element = n;
    ts.forEachChild(n, visit);
  }
  visit(app);
  assert.ok(element);
  const props = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${ts.transpile(
        'return ' + element.getText(app),
        { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      )}}`,
  )(
    withSharedUI({
      React,
      ProfileSettings: 'ProfileSettings',
      owner: 'owner',
      myName: 'Original',
      vpa: '',
      busy: f.state.busy,
      saveName() {},
      saveUPI() {},
    }),
  ).props;
  const source = ts.createSourceFile(
    'ProfileSettings.tsx',
    readFileSync(new URL('../src/ProfileSettings.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let cursor = 0;
  const slots: any[] = [];
  const env = {
    React,
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], (value: any) => (slots[i] = value)];
    },
    useRef: (initial: any) => {
      const i = cursor++;
      return (slots[i] ??= { current: initial });
    },
    useEffect() {},
    useUI: () => ({ ui: {}, palette: {}, inputColors: {}, appearance: 'system', colorFamily: 'basic' }),
    useWindowDimensions: () => ({ height: 900 }),
    modes: [{ value: 'system', label: 'System' }],
    colorFamilies: [{ value: 'basic', label: 'Basic' }],
    isDarkOnly: () => false,
    validUPIAddress: () => true,
    Platform: { OS: 'ios' },
    View: 'View',
    ScrollView: 'ScrollView',
    Text: 'Text',
    TextInput: 'TextInput',
    SettingsRow: 'SettingsRow',
    KeyboardDialog: 'KeyboardDialog',
    DialogScrollBody: 'DialogScrollBody',
    Dialog: { Title: 'Title', Actions: 'Actions' },
    Button: 'Button',
    ErrorText: 'ErrorText',
    CancelDialogActions: 'CancelDialogActions',
    Keyboard: { dismiss() {} },
  };
  const render = production('ProfileSettings', { ...env, AppIconSettings: 'AppIconSettings' }, source),
    view = () => {
      cursor = 0;
      return nodes(render(props));
    };
  view()
    .find((n) => n.type === 'SettingsRow' && n.props.label === 'Name')
    .props.onPress();
  let input = view().find((n) => n.type === 'TextInput');
  assert.equal(input.props.editable, true);
  input.props.onChangeText('My unfinished name');
  const engage = production('engage', { ...f.env, notices: { engage() {} } });
  engage();
  f.response.resolve(f.group);
  await pending;
  input = view().find((n) => n.type === 'TextInput');
  assert.equal(input.props.value, 'My unfinished name');
  assert.equal(input.props.editable, true);
  assert.deepEqual(f.state.navigations, []);
});

test('actual App stack and hardware Back ignore loading while auth and local critical removal guards remain', () => {
  let blocked: ts.Expression | undefined, handler: ts.ArrowFunction | undefined;
  function visit(n: ts.Node) {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(app) === 'AppStack') {
      const a = n.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(app) === 'blocked') as ts.JsxAttribute;
      blocked = (a.initializer as ts.JsxExpression).expression;
    }
    if (ts.isCallExpression(n) && n.expression.getText(app) === 'BackHandler.addEventListener')
      handler = n.arguments[1] as ts.ArrowFunction;
    ts.forEachChild(n, visit);
  }
  visit(app);
  assert.ok(blocked && handler);
  const evaluate = new Function('busy', 'authHeld', `return ${blocked.getText(app)};`);
  assert.equal(evaluate(true, false), false);
  assert.equal(evaluate(false, true), true);
  const env: any = {
    busy: true,
    authHeldRef: { current: false },
    screen: 'expenseDetail',
    tab: 'Groups',
    showArchived: false,
    showHidden: false,
  };
  const run = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${ts.transpile('const back=' + handler.getText(app) + ';return back;', { target: ts.ScriptTarget.ES2022 })}}`,
  )(withSharedUI(env));
  assert.equal(run(), false);
  env.authHeldRef.current = true;
  assert.equal(run(), true);
});

test('profile GET cannot reopen a dialog after interaction, overwrite a newer save or rewrite native credentials', async () => {
  const f = fixture(); let me = deferred<any>(), writes = 0;
  const names: string[] = [], prompts: boolean[] = [], addresses: string[] = [];
  Object.assign(f.env, { profileRevision: { current: 0 }, profilePromptSafe: { current: true }, upiPrompts: { current: new Set() },
    request: () => me.promise, setMyName: (v: string) => names.push(v), setVpa: (v: string) => addresses.push(v), setUpiSetup: (v: boolean) => prompts.push(v),
    Platform: { OS: 'ios' }, saveSession: async () => { writes++; }, setSession() {},
  });
  f.env.rememberName = production('rememberName', f.env); const read = production('readProfile', f.env);
  const first = read(f.env.session); f.env.profilePromptSafe.current = false;
  me.resolve({ display_name: 'Server name', payment_profile: null }); await first;
  assert.equal(writes, 0); assert.deepEqual(names, ['Server name']); assert.deepEqual(prompts, []);
  me = deferred(); const old = read(f.env.session); f.env.profileRevision.current++;
  me.resolve({ display_name: 'Old name', payment_profile: { vpa: 'old@bank' } }); await old;
  assert.deepEqual(names, ['Server name']); assert.deepEqual(addresses, ['']);
});

test('concurrent history searches publish only the latest query and never block a form', async () => {
  const f = fixture(), old = deferred<any>(), latest = deferred<any>();
  Object.assign(f.group, { expenses: [], settlements: [], transactions: [], history: { transactions: { query: '', next_cursor: null } } });
  Object.assign(f.env, { activeGroupRef: { current: 'g' }, selfId: 'self', load: async () => {}, setLedgerRevision() {},
    request: (_active: any, path: string) => path.includes('q=old') ? old.promise : latest.promise,
  });
  const page = production('historyPage', f.env), first = page('transactions', 'search', 'old'), second = page('transactions', 'search', 'latest');
  assert.equal(f.state.busy, false);
  const response = (id: string) => ({ read_mode: 'page', group_id: 'g', version: 1, items: [{ kind: 'bill', bill: { id } }], next_cursor: null });
  latest.resolve(response('latest')); assert.equal(await second, true); old.resolve(response('old')); assert.equal(await first, false);
  assert.equal(f.state.saved.length, 1); assert.equal(f.state.saved[0].history.transactions.query, 'latest');
});
