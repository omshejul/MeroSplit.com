import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { ApiError } from '../src/api.ts';
import { app, deferred, fixture, production } from './backgroundRequestsFixtures.ts';

test('delayed export cannot open a sharing dialog over another screen', async () => {
  const f = fixture(),
    data = deferred<any>();
  let shares = 0;
  Object.assign(f.env, {
    draftWrites: { current: Promise.resolve() },
    flushChatWrites: async () => {},
    isOnline: () => true,
    portableExport: () => data.promise,
    shareJson: async () => {
      shares++;
    },
  });
  const exporting = production('exportData', f.env)();
  await Promise.resolve();
  f.state.route = { key: 'elsewhere' };
  data.resolve({ account_data_status: 'included' });
  await exporting;
  assert.equal(shares, 0);
  assert.equal(f.state.busy, false);
});

test('actual account export callsite keeps its deferred read outside the submission lock', async () => {
  const f = fixture(),
    data = deferred<any>();
  Object.assign(f.env, {
    draftWrites: { current: Promise.resolve() },
    flushChatWrites: async () => {},
    isOnline: () => true,
    portableExport: () => data.promise,
    shareJson: async () => {},
  });
  f.env.exportData = production('exportData', f.env);
  let callback: ts.Expression | undefined;
  function visit(n: ts.Node) {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(app) === 'ExportData') {
      const attr = n.attributes.properties.find(
        (p) => ts.isJsxAttribute(p) && p.name.getText(app) === 'onExport',
      ) as ts.JsxAttribute;
      callback = (attr.initializer as ts.JsxExpression).expression;
    }
    ts.forEachChild(n, visit);
  }
  visit(app);
  assert.ok(callback);
  const run = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';return ${callback.getText(app)};}`)(
    withSharedUI(f.env),
  );
  const exporting = run();
  await Promise.resolve();
  assert.equal(f.state.busy, false);
  assert.equal(f.env.lock.current, false);
  data.resolve({ account_data_status: 'included' });
  await exporting;
});

test('actual GroupScreen search callback never scrolls for a stale discarded response', async () => {
  const file = ts.createSourceFile(
    'GroupScreen.tsx',
    readFileSync(new URL('../src/GroupScreen.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let callback: ts.Expression | undefined;
  function visit(n: ts.Node) {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(file) === 'BillSearch') {
      const attr = n.attributes.properties.find(
        (p) => ts.isJsxAttribute(p) && p.name.getText(file) === 'onSearch',
      ) as ts.JsxAttribute;
      callback = (attr.initializer as ts.JsxExpression).expression;
    }
    ts.forEachChild(n, visit);
  }
  visit(file);
  assert.ok(callback);
  const offsets: any[] = [],
    response = deferred<boolean>();
  let searchFunction: ts.FunctionDeclaration | undefined;
  function find(n: ts.Node) {
    if (ts.isFunctionDeclaration(n) && n.name?.text === 'runSearch') searchFunction = n;
    ts.forEachChild(n, find);
  }
  find(file);
  assert.ok(searchFunction);
  const env = {
    setLoadingSearch() {},
    AbortController,
    searchRequest: { current: null },
    historyWindow: {},
    onHistoryPage: () => response.promise,
    historyResource: 'transactions',
    search: 'text',
    accepted: {},
    list: { current: { scrollToOffset: (v: any) => offsets.push(v) } },
  };
  const run = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${ts.transpile(
        searchFunction.getText(file),
        { target: ts.ScriptTarget.ES2022 },
      )};return ${callback.getText(file)};}`,
  )(withSharedUI(env));
  run();
  response.resolve(false);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.deepEqual(offsets, []);
});

test('a real Back and return to the same screen still invalidates an older navigation read', async () => {
  const f = fixture(), open = production('openBill', f.env), first = open({ id: 'bill' });
  f.state.route = { key: 'route-one' }; // New navigator state, even with the same restored route key.
  f.response.resolve(f.group); await first; assert.deepEqual(f.state.navigations, []);
});

test('submission lock rejects the same action twice but does not lock a different route or release another write', async () => {
  const f = fixture(), write = deferred<void>(); let posts = 0;
  const first = f.env.perform(() => { posts++; return write.promise; });
  await assert.rejects(f.env.perform(async () => { posts++; }), /Please wait/); assert.equal(posts, 1);
  f.state.route = { key: 'unrelated' }; await f.env.perform(async () => { posts++; });
  assert.equal(posts, 2); assert.equal(f.env.lock.current, true, 'the first write still owns its lock');
  assert.equal(f.env.submissions.current.has('unrelated'), false);
  write.resolve(); await first; assert.equal(f.env.lock.current, false);
  f.env.lock.current = true; await assert.rejects(f.env.perform(async () => {}), /Please wait/, 'reserved restart lock remains exclusive');
});

test('independent named account actions stay usable without allowing duplicate submissions', async () => {
  const f = fixture(), write = deferred<void>();
  const first = f.env.perform(() => write.promise, true, 'profile-name');
  await assert.rejects(f.env.perform(async () => {}, true, 'profile-name'), /Please wait/);
  await f.env.perform(async () => {}, false, 'appearance');
  assert.equal(f.env.lock.current, true); assert.equal(f.env.submissions.current.has('route-one'), false);
  write.resolve(); await first; assert.equal(f.env.lock.current, false);
});

test('actual background sync coalesces without taking the submission lock', async () => {
  const f = fixture(),
    done = deferred<void>();
  let runs = 0;
  Object.assign(f.env, {
    accountRefresh: { current: null },
    runAccountRefresh: () => {
      runs++;
      return done.promise;
    },
  });
  f.env.syncAccount = production('syncAccount', f.env);
  f.env.sync = production('sync', f.env);
  let declaration: ts.VariableDeclaration | undefined;
  function visit(n: ts.Node) {
    if (ts.isVariableDeclaration(n) && n.name.getText(app) === 'syncQuietly') declaration = n;
    ts.forEachChild(n, visit);
  }
  visit(app);
  assert.ok(declaration?.initializer);
  const sync = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';return ${declaration.initializer.getText(app)};}`)(
    withSharedUI(f.env),
  );
  sync();
  sync();
  assert.equal(runs, 1);
  assert.equal(f.state.busy, false);
  assert.equal(f.env.lock.current, false);
  await f.env.perform(async () => {});
  done.resolve();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(f.state.reading, 0);
});

test('a current refresh expires only its own401 session after the global read lock is removed', async () => {
  for (const stale of [false, true]) {
    const f = fixture(),
      response = deferred<any>();
    let expired = false;
    Object.assign(f.env, {
      setSyncing() {},
      setSyncProblem() {},
      setVerifiedEmptyOwner() {},
      setExpired: () => {
        expired = true;
      },
      readProfile: () => response.promise,
    });
    const refreshing = production('runAccountRefresh', f.env)(f.env.session);
    await Promise.resolve();
    if (stale) f.env.activeSessionRef.current = { token: 'new-account' };
    response.resolve(Promise.reject(new ApiError(401, 'Expired')));
    await assert.rejects(refreshing, /Expired/);
    assert.equal(expired, !stale);
  }
});
