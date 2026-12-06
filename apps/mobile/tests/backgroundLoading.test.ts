import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from './sqlite.ts';
import { migrate, saveGroup, readVisibleGroup } from '../src/storage.ts';
import { app, fixture, production } from './backgroundRequestsFixtures.ts';

test('real SQLite detail publication keeps newer pages/balances and cannot restore revoked access', async () => {
  const f = fixture(),
    raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  await migrate(db);
  const accepted: any = {
    ...f.group,
    read_mode: 'summary',
    expenses: [],
    settlements: [],
    transactions: [{ kind: 'bill', bill: { id: 'downloaded' } }],
    balances: { self: '400' },
    history: { transactions: { query: 'current', next_cursor: 'older' } },
  };
  await saveGroup(db, 'owner', accepted, 'shared');
  Object.assign(f.env, { getDatabase: async () => db, readVisibleGroup, saveGroup });
  const save = production('saveReadGroup', f.env);
  assert.equal(
    await save(f.env.session, {
      ...accepted,
      transactions: [],
      balances: { self: '0' },
      history: {},
      focused_expense: { id: 'detail' },
    }),
    true,
  );
  const kept = (await readVisibleGroup(db, 'owner', 'g'))!.group;
  assert.deepEqual(kept.transactions, accepted.transactions);
  assert.deepEqual(kept.balances, accepted.balances);
  assert.deepEqual(kept.history, accepted.history);
  await saveGroup(db, 'owner', { ...accepted, version: 2 }, 'unavailable');
  assert.equal(await save(f.env.session, accepted), false);
  assert.equal((await readVisibleGroup(db, 'owner', 'g'))!.kind, 'unavailable');
  raw.close();
});

function rootLoading(env: any) {
  let expression: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (!expression && ts.isCallExpression(node) && node.expression.getText(app) === 'useLoading') expression = node.arguments[0];
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(expression);
  return new Function('env', `with(env){return ${expression.getText(app)};}`)(env);
}

test('cached home stays usable during background reads; only explicit actions and refresh block', () => {
  assert.equal(rootLoading({ busy: false, reading: 3, pulling: false }), false);
  assert.equal(rootLoading({ busy: true, reading: 0, pulling: false }), true);
  assert.equal(rootLoading({ busy: false, reading: 0, pulling: true }), true);
});

test('an explicit uncached record opens one spinner and coalesced taps release it once', async () => {
  const f = fixture(); let waiting = 0;
  f.env.startLoading = () => { waiting++; return () => { waiting--; }; };
  const open = production('openBill', f.env), first = open({ id: 'bill' }), second = open({ id: 'bill' });
  assert.equal(waiting, 1); assert.equal(f.state.reading, 1);
  f.response.resolve(f.group); await Promise.all([first, second]); assert.equal(waiting, 0);
});

test('cached Activity including an empty page refreshes quietly; an uncached feed waits visibly', async () => {
  for (const cached of [null, { items: [], firstPage: true }, { items: [{ id: 'cached' }], firstPage: true }]) {
    const f = fixture();
    let waiting = 0;
    Object.assign(f.env, {
      activity: cached,
      readPrefetch: { peek: () => undefined },
      readScope: () => 'scope',
      activityOwner: { current: '' },
      setActivity() {},
      setActivityError() {},
      startLoading: () => {
        waiting++;
        return () => {
          waiting--;
        };
      },
      request: () => f.response.promise,
    });
    const task = production('refreshActivity', f.env)();
    assert.equal(waiting, cached ? 0 : 1);
    f.response.resolve({ read_mode: 'activity', items: [], revision: 'r', next_cursor: null });
    await task;
    assert.equal(waiting, 0);
  }
});
