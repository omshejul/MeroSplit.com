import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, accountOwner } from '../src/api.ts';
import type { ExpenseVersion, ExpenseHistoryPage } from '../src/expenseHistory.ts';
import { component, footerButton, page, session, tick, version } from './expenseHistoryFixtures.ts';

const headerButton = (tree: any, title: string): any => footerButton({ props: { ListFooterComponent: tree.props.ListHeaderComponent } }, title);

const historyBatch = (highest: number, lowest: number, next_before: number | null): ExpenseHistoryPage => ({
  ...page(),
  items: Array.from({ length: highest - lowest + 1 }, (_, i) => ({
    ...version(`version-${highest - i}`),
    sequence: highest - i,
    changes: [{ field: 'notes', before: `Before ${highest - i}`, after: `Body ${highest - i}` }],
  })),
  next_before,
});

test('cached-history refresh 503 offers one explicit Retry and retains all 65 downloaded bodies', async () => {
  let fail = true, finish: ((value: ExpenseHistoryPage) => void) | undefined; const calls: string[] = [];
  const app = component(async (_session, path) => {
    calls.push(path);
    if (fail) throw new ApiError(503, 'Temporary failure');
    return new Promise<ExpenseHistoryPage>(resolve => { finish = resolve; });
  });
  try {
    await app.cacheHistory(historyBatch(65, 16, 16));
    const downloaded = await app.cacheHistory(historyBatch(15, 1, null), 16);
    app.render(); await app.commit(); let tree = app.render();
    assert.deepEqual(tree.props.data.map((row: any) => row.version), downloaded.items);
    const retry = headerButton(tree, 'Try again'); assert.ok(retry, 'downloaded rows must not hide refresh recovery');
    assert.equal(footerButton(tree, 'Try again'), undefined);
    fail = false; await app.commit(); assert.equal(calls.length, 1, 'recovery never retries automatically');
    retry.props.onPress(); retry.props.onPress(); app.render(); await app.commit(); tree = app.render();
    assert.deepEqual(calls, Array(2).fill('/groups/group/expenses/bill/versions?limit=20'));
    assert.equal(headerButton(tree, 'Try again'), undefined, 'the cached header cannot retry again while its request is pending');
    assert.equal(footerButton(tree, 'Try again'), undefined, 'older-page Retry is absent during a first-page refresh');
    assert.deepEqual(tree.props.data.map((row: any) => row.version), downloaded.items);
    finish!(historyBatch(65, 46, 46)); await tick(); tree = app.render();
    assert.deepEqual(tree.props.data.map((row: any) => row.version), downloaded.items);
    assert.equal(headerButton(tree, 'Try again'), undefined);
    assert.equal(tree.props.data.length, 65);
  } finally { app.unmount(); }
});

test('older-page 503 Retry requests the same cursor once and retains all 65 ordered history bodies', async () => {
  let tailFails = true; const calls: string[] = [];
  const app = component(async (_session, path) => {
    calls.push(path);
    if (!path.includes('?before=')) return historyBatch(65, 16, 16);
    assert.equal(path, '/groups/group/expenses/bill/versions?before=16&limit=20');
    if (tailFails) throw new ApiError(503, 'Temporary failure');
    return historyBatch(15, 1, null);
  });
  try {
    app.render(); await app.commit(); let tree = app.render();
    const firstBodies = tree.props.data.map((row: any) => row.version);
    assert.equal(firstBodies.length, 50);
    footerButton(tree, 'Load older').props.onPress(); await tick(); tree = app.render(); await app.commit();
    assert.deepEqual(tree.props.data.map((row: any) => row.version), firstBodies);
    const retry = footerButton(tree, 'Try again'); assert.ok(retry);
    assert.equal(headerButton(tree, 'Try again'), undefined, 'older-page failures keep only their cursor-aware Retry');
    tailFails = false; await app.commit(); assert.equal(calls.length, 2, 'recovery does not automatically retry');
    retry.props.onPress(); retry.props.onPress(); await tick(); tree = app.render(); await app.commit();
    assert.equal(calls.length, 3, 'one request from explicit Retry, double tap deduplicated');
    assert.deepEqual(tree.props.data.map((row: any) => row.version.sequence), Array.from({length:65},(_,i)=>65-i));
    assert.deepEqual(tree.props.data.slice(0,50).map((row: any) => row.version), firstBodies);
    assert.equal(new Set(tree.props.data.map((row: any)=>row.version.id)).size,65);
    assert.deepEqual(tree.props.data.map((row: any)=>row.change.after),Array.from({length:65},(_,i)=>`Body ${65-i}`));
    assert.equal(footerButton(tree, 'Try again'), undefined); assert.equal(footerButton(tree,'Load older'), undefined);
    retry.props.onPress(); await tick(); assert.equal(calls.length,3,'exhausted cursor cannot replay');
  } finally { app.unmount(); }
});

test('initial-load Retry remains available and makes only its explicit request', async () => {
  let fail = true,
    calls = 0;
  const app = component(async () => {
    calls++;
    if (fail) throw new ApiError(503, 'Temporary');
    return page();
  });
  try {
    app.render();
    await app.commit();
    let tree = app.render();
    const retry = tree.props.ListEmptyComponent.children.find((node: any) => node?.props?.title === 'Try again');
    assert.ok(retry);
    fail = false;
    retry.props.onPress();
    app.render();
    await app.commit();
    tree = app.render();
    assert.equal(calls, 2);
    assert.equal(tree.props.data.length, 1);
  } finally {
    app.unmount();
  }
});

test('older Retry callbacks cannot request after offline, account/session switch or unmount', async () => {
  for (const change of ['offline', 'account', 'session', 'unmount']) {
    let calls = 0;
    const app = component(async (_session, path) => {
      calls++;
      if (path.includes('?before=')) throw new ApiError(503, 'Temporary');
      return historyBatch(65, 16, 16);
    });
    let closed = false;
    try {
      app.render();
      await app.commit();
      let tree = app.render();
      footerButton(tree, 'Load older').props.onPress();
      await tick();
      tree = app.render();
      await app.commit();
      const retry = footerButton(tree, 'Try again');
      assert.ok(retry);
      if (change === 'unmount') {
        app.unmount();
        closed = true;
      } else {
        app.render(
          change === 'offline'
            ? { online: false }
            : { session: { ...session, userId: change === 'account' ? '2' : '1', token: 'changed' } },
        );
        await app.commit();
      }
      const before = calls;
      retry.props.onPress();
      await tick();
      assert.equal(calls, before, change + ' stale Retry must not request');
    } finally {
      if (!closed) app.unmount();
    }
  }
});

test('history checks the local cache quietly and shows a spinner only after a cache miss', async () => {
  let finish!: (page: ExpenseHistoryPage) => void;
  const app = component(() => new Promise(resolve => finish = resolve));
  assert.equal(app.render().props.ListEmptyComponent, undefined);
  await app.commit();
  assert.equal(app.render().props.ListEmptyComponent.type, 'LoadingSpinner');
  finish(page()); await tick(); app.unmount();
});

test('cached empty history stays visible during slow background refresh without a spinner', async () => {
  let finish!: (page: ExpenseHistoryPage) => void;
  const app = component(() => new Promise(resolve => finish = resolve));
  await app.cacheHistory({ ...page(), items: [] });
  app.render(); await app.commit(); const tree = app.render();
  assert.equal(tree.props.ListEmptyComponent.type, 'View');
  assert.equal(tree.props.ListEmptyComponent.children.flat(Infinity).find((n: any) => n?.type === 'Text').children[0], 'No version history was recorded.');
  finish({ ...page(), items: [] }); await tick(); app.unmount();
});
