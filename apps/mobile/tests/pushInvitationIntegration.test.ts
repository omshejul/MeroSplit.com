import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { pushOpportunityReady } from '../src/pushInvitationRules.ts';
import { opportunity, value, harness, tick } from './pushInvitationTestHelpers.ts';

test('native invitation choice is durable and isolated per account and backend', async () => {
  const source = ts.createSourceFile('native.ts', readFileSync(new URL('../src/native.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'claimPushInvitation')!;
  const store = new Map<string, string>();
  const run = new Function(
    'env',
    `with(env){` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${ts.transpile(fn.getText(source).replace(/^export /, ''), {
      target: ts.ScriptTarget.ES2022,
    })};return claimPushInvitation;}`,
  )({
    SecureStore: { getItemAsync: async (key: string) => store.get(key), setItemAsync: async (key: string, value: string) => store.set(key, value) },
    digestStringAsync: async (_: any, owner: string) => createHash('sha256').update(owner).digest('hex'),
    CryptoDigestAlgorithm: { SHA256: 'sha256' },
  });
  for (const owner of ['server|1', 'server|2', 'other-server|1']) { assert.equal(await run(owner), true); assert.equal(await run(owner), false); }
  assert.equal(store.size, 3);
});

test('the production save handler offers push only after a new shared bill and after existing UPI setup', async () => {
  const file = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration!: ts.FunctionDeclaration;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'saveExpense') declaration = node; ts.forEachChild(node, visit); }
  visit(file);
  assert.ok(declaration);
  function setup(overrides: Record<string, any> = {}) {
    const events: string[] = [], active = { token: 'current' };
    const env: any = {
      session: active,
      expenseId: null,
      selected: value,
      vpa: '',
      selfId: 'me',
      owner: 'server|one',
      groupId: 'g',
      draftWrites: { current: Promise.resolve() },
      perform: async (work: any) => work(),
      queue: async () => { events.push('saved'); },
      command() {},
      expensePayload() {},
      reviewCommand: null,
      setReviewCommand() {},
      setReviewInput() {},
      navigation: { complete: () => events.push('group') },
      isOnline: () => false,
      upiPrompts: { current: new Set() },
      claimFirstSplitUPIPrompt: async () => true,
      ownerRef: { current: 'server|one' },
      activeSessionRef: { current: active },
      setUpiAfterSplit() {},
      setUpiSetup: () => events.push('upi'),
      setPushOpportunity: (candidate: any) => { assert.equal(candidate.expenseId, 'new'); assert.equal(candidate.owner, 'server|one'); events.push('push'); },
      ...overrides,
    };
    return {
      env,
      events,
      save: new Function(
        'env',
        `with(env){` +
        ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
        `${ts.transpile(declaration.getText(file), {
          target: ts.ScriptTarget.ES2022,
        })};return saveExpense;}`,
      )(env),
    };
  }
  const bill = { id: 'new', deleted: false, paid: { me: '200' }, shares: { me: '100' } };
  const good = setup();
  await good.save(bill);
  assert.deepEqual(good.events, ['saved', 'group', 'upi', 'push']);
  for (const changes of [
    { selected: { ...value, kind: 'private' } },
    { expenseId: 'existing' },
    { session: null },
    { activeSessionRef: { current: { token: 'other' } } },
  ]) { const h = setup(changes); await h.save(bill); assert.ok(!h.events.includes('push')); }
  const removed = setup();
  await removed.save({ ...bill, deleted: true });
  assert.ok(!removed.events.includes('push'));
  const failed = setup({ queue: async () => { throw Error('Not saved'); } });
  await assert.rejects(failed.save(bill));
  assert.ok(!failed.events.includes('push'));
});

test('the production invitation stays out of forms, loading, auth and other dialogs', () => {
  const file = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression!: ts.Expression;
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(file) === 'PushInvitation') {
      const attr = node.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText(file) === 'eligible') as ts.JsxAttribute;
      expression = (attr.initializer as ts.JsxExpression).expression!;
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(expression);
  const check = new Function(
    'env',
    `with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';return ${expression.getText(file)};}`,
  );
  const env = {
    ready: true,
    foreground: true,
    online: true,
    expired: false,
    authHeld: false,
    busy: false,
    reading: 0,
    syncing: false,
    storageError: '',
    appLink: null,
    emailEntry: null,
    feedbackOpen: false,
    alertOpen: false,
    upiSetup: false,
    newPersonInvite: null,
    reviewCommand: null,
    returnAttemptId: null,
    screen: 'group',
    pushOpportunityReady,
    pushOpportunity: opportunity,
    owner: 'server|one',
    session: { token: 'session' },
    selected: value,
    commands: [],
  };
  assert.equal(check(env), true);
  for (const changes of [
    { ready: false },
    { foreground: false },
    { online: false },
    { expired: true },
    { authHeld: true },
    { busy: true },
    { reading: 1 },
    { syncing: true },
    { storageError: 'broken' },
    { appLink: {} },
    { emailEntry: {} },
    { feedbackOpen: true },
    { alertOpen: true },
    { upiSetup: true },
    { newPersonInvite: {} },
    { reviewCommand: {} },
    { returnAttemptId: 'pending' },
    { screen: 'expense' },
    { screen: 'login' },
  ])
    assert.equal(check({ ...env, ...changes }), false, JSON.stringify(changes));
});

test('account-level notification opt-out and unavailable preferences prevent education without changing consent', async () => {
  for (const options of [{ updates: false }, { readFailure: true }]) {
    const h = harness(options);
    await h.advance();
    assert.equal(h.render().props.visible, false);
    assert.equal(h.claims, 0);
    assert.equal(h.enables, 0);
    h.unmount();
  }
});

test('another open dialog prevents the invitation without consuming its one-time choice', async () => {
 const h=harness({modal:true});await h.advance();assert.equal(h.claims,0);assert.equal(h.enables,0);assert.equal(h.render().props.visible,false);h.unmount();
});

test('declining phone permission explains where to enable notifications without asking again', async () => {
  const h=harness({denied:true});
  await h.advance();
  h.buttons().find((b:any)=>b.props.title==='Turn on notifications').props.onPress();
  await tick();
  assert.equal(h.enables,1);
  assert.equal(h.render().props.visible,false);
  assert.match(h.notices[0],/Notifications are off.*Me → Notifications/);
  await h.advance();
  assert.equal(h.enables,1);
  h.unmount();
});

test('opening a shared group offers education only after the current route is accepted', async () => {
  const file=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let fn!:ts.FunctionDeclaration;
  function visit(n:ts.Node){if(ts.isFunctionDeclaration(n)&&n.name?.text==='openGroup')fn=n;ts.forEachChild(n,visit);}
  visit(file);
  assert.ok(fn);
  async function run(kind:string, current=true, signedIn=true) {
    const events:string[]=[],offers:any[]=[];
    const env = {
      browse:async(_key:string,action:any)=>action(()=>current),
      draftWrites:{current:Promise.resolve()},
      isOnline:()=>true,
      owner:'server|one',
      session:signedIn?{token:'current'}:null,
      setGroups(){},
      navigate:()=>events.push('opened'),
      setPushOpportunity:(o:any)=>{offers.push(o);events.push('offer');},
    };
    const open=new Function('env',`with(env){${ts.transpile(fn.getText(file),{target:ts.ScriptTarget.ES2022})};return openGroup;}`)(env);
    await open({kind,group:{id:'g',version:1}});
    return {events,offers};
  }
  const shared=await run('shared');
  assert.deepEqual(shared.events,['opened','offer']);
  assert.deepEqual(shared.offers,[{owner:'server|one',token:'current',groupId:'g'}]);
  assert.deepEqual((await run('private')).offers,[]);
  assert.deepEqual((await run('shared',false)).events,[]);
  assert.deepEqual((await run('shared',true,false)).offers,[]);
});
