import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, accountOwner } from '../src/api.ts';
import { component, footerButton, page, session, tick, version } from './expenseHistoryFixtures.ts';

test('late account or entity responses never render in the new scope', async () => {
  const resolves: ((value: any) => void)[] = [], calls: any[] = [];
  const app = component((...args) => { calls.push(args); return new Promise(resolve => resolves.push(resolve)); });
  app.render(); await app.commit();
  const changed = { session: { ...session, userId: '2', token: 'new' } };
  assert.equal(app.render(changed).props.data.length, 0); await app.commit();
  assert.equal(calls[0][5].aborted, true);
  resolves[0](page('old-account')); await tick(); assert.equal(app.render(changed).props.data.length, 0);
  resolves[1](page('current-account')); await tick(); assert.equal(app.render(changed).props.data[0].version.id, 'current-account');
  app.unmount();
});

test('offline screen retains downloaded data, inactive or denied reads hide it', async () => {
  let fail = false,
    calls = 0;
  const app = component(async () => {
    calls++;
    if (fail) throw new ApiError(404, 'Denied');
    return page();
  });
  app.render();
  await app.commit();
  assert.equal(app.render().props.data.length, 1);
  assert.equal(app.render({ online: false }).props.data.length, 1);
  await app.commit();
  assert.equal(calls, 1);
  fail = true;
  app.render();
  await app.commit();
  const tree = app.render();
  assert.equal(tree.props.data.length, 0);
  assert.equal(tree.props.ListEmptyComponent.type, 'View');
  assert.equal(app.invalidations(), 1, 'history invalidation must also clear the parent acknowledgement');
  assert.equal(app.render({ active: false }), null);
  await app.commit();
  app.unmount();
});

test('malformed entity identity is withheld and unmount aborts the current request', async () => {
  let signal: AbortSignal | undefined;
  const app = component(async (...args) => { signal = args[5]; return { ...page(), expense_id: 'different' }; });
  app.render(); await app.commit(); assert.equal(app.render().props.data.length, 0);
  app.unmount(); assert.equal(signal?.aborted, true);
});

test('empty bounded pages retain earlier-history navigation instead of claiming no history exists', async () => {
  let calls = 0;
  const app = component(async (_session, path) => {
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
  const app = component(async () => page());
  const marked = app.row({ version: { ...version(), via_mcp: true }, change: version().changes[0] });
  const plain = app.row({ version: version(), change: version().changes[0] });
  assert.equal(marked.children[0].children[1].children[0], 'via assistant');
  assert.deepEqual(marked.children[0].children[1].props.style, { fontSize: 12 });
  assert.equal(plain.children[0].children[1], false);
  assert.equal(marked.children[1].props.accessibilityLabel, plain.children[1].props.accessibilityLabel);
});

test('a changed server revision clears old history instead of mixing redacted or newer versions', async () => {
  let calls = 0;
  const app = component(async () => ++calls === 1 ? { ...page(), next_before: 2 } : { ...page('new'), version: 4 });
  app.render(); await app.commit(); let tree = app.render();
  footerButton(tree, 'Load older').props.onPress(); await tick(); tree = app.render(); await app.commit();
  assert.equal(calls, 2); assert.equal(tree.props.data.length, 0);
  assert.equal(tree.props.ListEmptyComponent.children[0].children[0], 'History changed. Refresh to see the latest.');
  app.unmount();
});
