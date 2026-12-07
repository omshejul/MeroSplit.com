import test from 'node:test';
import assert from 'node:assert/strict';
import { historyTime, historyValue } from '../src/expenseHistory.ts';
import { ApiError } from '../src/api.ts';
import type { ExpenseVersion, ExpenseHistoryPage } from '../src/expenseHistory.ts';
import { historyComponent, session, tick } from './expenseHistoryHarness.ts';

const version = (id = 'edit'): ExpenseVersion => ({
  id, sequence: 3, created_at: '2026-10-21T00:00:00Z', actor_name: 'Asha', currency: 'INR', names: { a: 'Asha', b: 'Noor' }, kind: 'edited',
  changes: [{ field: 'description', before: 'Dinner', after: 'Dinner at Olive' }], labels_recorded: true });
const page = (id = 'edit'): ExpenseHistoryPage => ({
  group_id: 'group', expense_id: 'bill', items: [version(id)], next_before: null, legacy_gap: false, version: 3,
});
test('actual payer and split allocations retain zero-share participants and recorded labels', () => {
  const names = { a: 'Asha', b: 'Noor', c: 'Not involved' };
  assert.equal(historyValue('total', '276000', names, 'INR'), '₹2,760.00');
  assert.equal(historyValue('paid', { a: '276000', b: '0' }, names, 'INR'), 'Asha ₹2,760.00');
  const split = historyValue('split', { definition: { mode: 'percent', values: { a: '100', b: '0' } }, shares: { a: '276000', b: '0', c: '0' } }, names, 'INR');
  assert.match(split, /Asha ₹2,760.00 \(100%\)/); assert.match(split, /Noor ₹0.00 \(0%\)/); assert.doesNotMatch(split, /Not involved/);
  assert.match(historyValue('paid', { absent: '1' }, {}, 'INR'), /Name not recorded/);
  assert.equal(historyValue('notes', null, {}, 'INR'), 'Not recorded');
  assert.equal(historyValue('notes', '', {}, 'INR'), 'Empty');
});

test('relative times use actual server time and handle invalid and future timestamps', () => {
  const now = Date.parse('2026-10-21T01:00:00Z');
  assert.equal(historyTime('2026-10-21T00:48:00Z', now), '12 min. ago');
  assert.equal(historyTime('2026-10-21T01:00:01Z', now), 'Just now');
  assert.equal(historyTime('invalid', now), 'Time not recorded');
});

test('actual history row survives the minute refresh when Hermes has no RelativeTimeFormat', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'RelativeTimeFormat')!;
  const app = historyComponent(async () => page());
  await app.commit();
  Object.defineProperty(Intl, 'RelativeTimeFormat', { ...descriptor, value: undefined });
  try {
    const created = version('native-history'), timestamp = Date.parse(created.created_at);
    for (const [age, label] of [[0, 'Just now'], [59_000, 'Just now'], [60_000, '1 min. ago'], [120_000, '2 min. ago'],
      [3_600_000, '1 hr. ago'], [7_200_000, '2 hr. ago'], [86_400_000, 'yesterday'], [172_800_000, '2 days ago']] as const) {
      const row = app.row({ version: created, now: timestamp + age });
      assert.equal(row.children[0].children[2].children[0], label);
    }
  } finally {
    Object.defineProperty(Intl, 'RelativeTimeFormat', descriptor);
    app.unmount();
  }
});

test('screen fetches only its entity via GET, preserves newest order and accessible actual values', async () => {
  const calls: any[] = [], app = historyComponent(async (...args) => { calls.push(args); return page(); });
  let tree = app.render(); assert.equal(tree.props.ListEmptyComponent, undefined, 'check local cache before showing network progress');
  await app.commit(); tree = app.render();
  assert.equal(calls.length, 1); assert.equal(calls[0][1], '/groups/group/expenses/bill/versions?limit=20'); assert.equal(calls[0][2], 'GET');
  assert.equal(tree.props.data[0].version.id, 'edit');
  const row = app.row(tree.props.data[0]);
  assert.equal(row.children[1].props.accessibilityLabel, 'From Dinner. To Dinner at Olive.');
  app.unmount();
});

test('late account or entity responses never render in the new scope', async () => {
  const resolves: ((value: any) => void)[] = [], calls: any[] = [];
  const app = historyComponent((...args) => { calls.push(args); return new Promise(resolve => resolves.push(resolve)); });
  app.render(); await app.commit();
  const changed = { session: { ...session, userId: '2', token: 'new' } };
  assert.equal(app.render(changed).props.data.length, 0); await app.commit();
  assert.equal(calls[0][5].aborted, true);
  resolves[0](page('old-account')); await tick(); assert.equal(app.render(changed).props.data.length, 0);
  resolves[1](page('current-account')); await tick(); assert.equal(app.render(changed).props.data[0].version.id, 'current-account');
  app.unmount();
});

test('offline screen retains downloaded data, inactive or denied reads hide it', async () => {
  let fail = false, calls = 0;
  const app = historyComponent(async () => { calls++; if (fail) throw new ApiError(404, 'Denied'); return page(); });
  app.render(); await app.commit(); assert.equal(app.render().props.data.length, 1);
  assert.equal(app.render({ online: false }).props.data.length, 1); await app.commit(); assert.equal(calls, 1);
  fail = true; app.render(); await app.commit(); const tree = app.render();
  assert.equal(tree.props.data.length, 0); assert.equal(tree.props.ListEmptyComponent.type, 'View');
  assert.equal(app.invalidations(), 1, 'history invalidation must also clear the parent acknowledgement');
  assert.equal(app.render({ active: false }), null); await app.commit(); app.unmount();
});

test('malformed entity identity is withheld and unmount aborts the current request', async () => {
  let signal: AbortSignal | undefined;
  const app = historyComponent(async (...args) => { signal = args[5]; return { ...page(), expense_id: 'different' }; });
  app.render(); await app.commit(); assert.equal(app.render().props.data.length, 0);
  app.unmount(); assert.equal(signal?.aborted, true);
});


test('empty bounded pages retain earlier-history navigation instead of claiming no history exists', async () => {
  let calls = 0;
  const app = historyComponent(async (_session, path) => {
    calls++;
    if (!path.includes('?before=')) return { ...page(), items: [], next_before: 2 };
    assert.equal(path, '/groups/group/expenses/bill/versions?before=2&limit=20');
    return { ...page('earlier-real-edit'), items: [{ ...version('earlier-real-edit'), sequence:1 }] };
  });
  app.render(); await app.commit(); let tree = app.render();
  assert.equal(tree.props.ListEmptyComponent.children.flat(Infinity).find((n: any) => n?.type === 'Text').children[0], 'No recorded changes on this page.');
  footerButton(tree, 'Load older').props.onPress();
  await tick(); tree = app.render(); await app.commit();
  assert.equal(calls, 2); assert.equal(tree.props.data[0].version.id, 'earlier-real-edit');
  app.unmount();
});


test('via assistant is a small muted marker only for durable server provenance', () => {
  const app = historyComponent(async () => page());
  const marked = app.row({ version: { ...version(), via_mcp: true }, change: version().changes[0] });
  const plain = app.row({ version: version(), change: version().changes[0] });
  assert.equal(marked.children[0].children[1].children[0], 'via assistant');
  assert.deepEqual(marked.children[0].children[1].props.style, { fontSize: 12 });
  assert.equal(plain.children[0].children[1], false);
  assert.equal(marked.children[1].props.accessibilityLabel, plain.children[1].props.accessibilityLabel);
});


test('a changed server revision clears old history instead of mixing redacted or newer versions', async () => {
  let calls = 0;
  const app = historyComponent(async () => ++calls === 1 ? { ...page(), next_before: 2 } : { ...page('new'), version: 4 });
  app.render(); await app.commit(); let tree = app.render();
  footerButton(tree, 'Load older').props.onPress(); await tick(); tree = app.render(); await app.commit();
  assert.equal(calls, 2); assert.equal(tree.props.data.length, 0);
  const error = JSON.stringify(tree.props.ListEmptyComponent);
  assert.match(error, /History changed\. Refresh to see the latest\./);
  app.unmount();
});


const footerButton = (tree: any, title: string): any => {
  const find = (node: any): any => node?.props?.title === title ? node : (Array.isArray(node) ? node : node?.children || []).map(find).find(Boolean);
  return find(tree.props.ListFooterComponent);
};
const headerButton = (tree: any, title: string): any => footerButton({ props: { ListFooterComponent: tree.props.ListHeaderComponent } }, title);
const historyBatch = (highest: number, lowest: number, next_before: number | null): ExpenseHistoryPage => ({
  ...page(), next_before,
  items: Array.from({ length: highest - lowest + 1 }, (_, i) => ({
    ...version(`version-${highest - i}`), sequence: highest - i,
    changes: [{ field: 'notes', before: `Before ${highest - i}`, after: `Body ${highest - i}` }],
  })),
});

test('cached-history refresh 503 offers one explicit Retry and retains all 65 downloaded bodies', async () => {
  let fail = true, finish: ((value: ExpenseHistoryPage) => void) | undefined; const calls: string[] = [];
  const app = historyComponent(async (_session, path) => {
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
  const app = historyComponent(async (_session, path) => {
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
  let fail=true,calls=0;const app=historyComponent(async()=>{calls++;if(fail)throw new ApiError(503,'Temporary');return page();});
  try { app.render();await app.commit();let tree=app.render();
    const retry=footerButton({props:{ListFooterComponent:tree.props.ListEmptyComponent}},'Try again');assert.ok(retry);
    fail=false;retry.props.onPress();app.render();await app.commit();tree=app.render();assert.equal(calls,2);assert.equal(tree.props.data.length,1);
  }finally{app.unmount();}
});

test('older Retry callbacks cannot request after offline, account/session switch or unmount', async () => {
  for (const change of ['offline','account','session','unmount']) {
    let calls=0;const app=historyComponent(async (_session,path)=>{calls++;
      if(path.includes('?before='))throw new ApiError(503,'Temporary');return historyBatch(65,16,16);});
    let closed=false;
    try { app.render();await app.commit();let tree=app.render();footerButton(tree,'Load older').props.onPress();await tick();
      tree=app.render();await app.commit();const retry=footerButton(tree,'Try again');assert.ok(retry);
      if(change==='unmount'){app.unmount();closed=true;}
      else{app.render(change==='offline'?{online:false}:{session:{...session,userId:change==='account'?'2':'1',token:'changed'}});await app.commit();}
      const before=calls;retry.props.onPress();await tick();assert.equal(calls,before,change+' stale Retry must not request');
    }finally{if(!closed)app.unmount();}
  }
});

test('history checks the local cache quietly and shows a spinner only after a cache miss', async () => {
  let finish!: (page: ExpenseHistoryPage) => void;
  const app = historyComponent(() => new Promise(resolve => finish = resolve));
  assert.equal(app.render().props.ListEmptyComponent, undefined);
  await app.commit();
  assert.equal(app.render().props.ListEmptyComponent.type, 'LoadingSpinner');
  finish(page()); await tick(); app.unmount();
});

test('cached empty history stays visible during slow background refresh without a spinner', async () => {
  let finish!: (page: ExpenseHistoryPage) => void;
  const app = historyComponent(() => new Promise(resolve => finish = resolve));
  await app.cacheHistory({ ...page(), items: [] });
  app.render(); await app.commit(); const tree = app.render();
  assert.equal(tree.props.ListEmptyComponent.type, 'View');
  assert.equal(tree.props.ListEmptyComponent.children.flat(Infinity).find((n: any) => n?.type === 'Text').children[0], 'No versions were recorded.');
  finish({ ...page(), items: [] }); await tick(); app.unmount();
});
