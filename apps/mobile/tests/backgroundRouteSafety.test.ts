import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { syncOutbox, accountOwner, ApiError, request, refreshGroups } from '../src/api.ts';
import { migrate, saveGroup, enqueue, pendingCommands, reconcileGroupCache, readVisibleGroup, saveDraft, readDraft } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import { app, gate, group, owner, production, session } from './backgroundSafetyFixtures.ts';

for (const leaveRoute of [false, true])
  test(`detail cache transaction cannot reauthorize a revoked group${leaveRoute ? ' after route departure' : ''}`, async () => {
    const raw = new DatabaseSync(':memory:'),
      db = sqliteAdapter(raw),
      started = gate(),
      release = gate();
    let current = true,
      job: Promise<unknown> | undefined;
    // Pause acquisition, so revocation can commit before the read gets its writer transaction.
    const waiting = {
      ...db,
      withExclusiveTransactionAsync: async (work: Parameters<typeof db.withExclusiveTransactionAsync>[0]) => {
        started.resolve();
        await release.promise;
        return db.withExclusiveTransactionAsync(work);
      },
    };
    try {
      await migrate(db);
      await saveGroup(db, owner, group, 'shared');
      await saveDraft(db, owner, 'g', { notes: 'Preserve unsent work' });
      const env = {
        getDatabase: async () => waiting,
        accountOwner,
        readVisibleGroup,
        activeSessionRef: { current: session },
        saveGroup,
      };
      job = production('saveReadGroup', env)(session, { ...group, focused_expense: { id: 'bill' } }, () => current);
      await started.promise;
      await reconcileGroupCache(db, owner, []);
      assert.equal((await readVisibleGroup(db, owner, 'g'))?.kind, 'unavailable');
      if (leaveRoute) current = false;
      release.resolve();
      assert.equal(await job, false);
      assert.equal((await readVisibleGroup(db, owner, 'g'))?.kind, 'unavailable');
      assert.deepEqual(await readDraft(db, owner, 'g'), { notes: 'Preserve unsent work' });
    } finally {
      release.resolve();
      await job?.catch(() => {});
      raw.close();
    }
  });

test('detail cache transaction rolls back if the session leaves during its storage write', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  let current = true;
  try {
    await migrate(db);
    await saveGroup(db, owner, group, 'shared');
    const env = {
      getDatabase: async () => db,
      accountOwner,
      readVisibleGroup,
      activeSessionRef: { current: session },
      saveGroup: async (...args: Parameters<typeof saveGroup>) => {
        await saveGroup(...args);
        current = false;
      },
    };
    assert.equal(
      await production('saveReadGroup', env)(session, { ...group, focused_expense: { id: 'bill' } }, () => current),
      false,
    );
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.group.focused_expense, undefined);
  } finally {
    raw.close();
  }
});

test('actual attachment submission gates bill reversal and editing while another route stays usable', async () => {
  let writes = 0;
  const state = { route: { key: 'bill-detail' } };
  const env: any = {
    ApiError,
    groupId: 'g',
    submissions: { current: new Set<string>() },
    lock: { current: false },
    setBusyRoutes() {},
    setNotice() {},
    setExpired() {},
    activeSessionRef: { current: session },
    publishIfChanged: async () => {},
    navigation: { ref: { getCurrentRoute: () => state.route, getRootState: () => state.route } },
    selected: { group: { archived: false } },
    queue: async () => {
      writes++;
    },
    command: () => ({}),
    navigate() {},
  };
  env.setSubmission = production('setSubmission', env);
  env.perform = production('perform', env);
  env.reverseExpense = production('reverseExpense', env);
  env.setSubmission(true, 'bill-detail|attachments');
  let busy: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderScreen') {
      for (const statement of node.body!.statements)
        if (ts.isVariableStatement(statement))
          for (const declaration of statement.declarationList.declarations)
            if (declaration.name.getText(app) === 'busy') busy = declaration.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(busy);
  const renderBusy = new Function(
    'env',
    `with(env){${ts.transpile('return (' + busy.getText(app) + ');', { target: ts.ScriptTarget.ES2022 })}}`,
  );
  assert.equal(
    renderBusy({ ...env, route: state.route }),
    true,
    'ExpenseDetail edit/reversal receive busy for this file operation',
  );
  await assert.rejects(
    env.perform(() => env.reverseExpense({ id: 'bill', version: 1 })),
    /Please wait/,
  );
  assert.equal(writes, 0);
  state.route = { key: 'unrelated' };
  assert.equal(renderBusy({ ...env, route: state.route }), false);
  await env.perform(async () => {
    writes++;
  });
  assert.equal(writes, 1);
  assert.equal(env.lock.current, true, 'attachment remains protected after unrelated work');
});

test('actual history paging uses the same atomic cache authorization fence', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    started = gate(),
    release = gate();
  let loads = 0,
    job: Promise<unknown> | undefined;
  const cached = { ...group, transactions: [], history: { transactions: { next_cursor: 'older' } } };
  const waiting = {
    ...db,
    withExclusiveTransactionAsync: async (work: Parameters<typeof db.withExclusiveTransactionAsync>[0]) => {
      started.resolve();
      await release.promise;
      return db.withExclusiveTransactionAsync(work);
    },
  };
  const env: any = {
    session,
    accountOwner,
    getDatabase: async () => waiting,
    readVisibleGroup,
    saveGroup,
    activeSessionRef: { current: session },
    activeGroupRef: { current: 'g' },
    browseCurrent: { current: 'scope' },
    selected: { group: cached },
    selfId: 'self',
    ApiError,
    request: async () => ({
      read_mode: 'page',
      group_id: 'g',
      version: 1,
      items: [{ kind: 'bill', bill: { id: 'older' } }],
      next_cursor: null,
    }),
    load: async () => {
      loads++;
    },
    setLedgerRevision() {},
  };
  env.saveReadGroup = production('saveReadGroup', env);
  try {
    await migrate(db);
    await saveGroup(db, owner, cached, 'shared');
    await saveDraft(db, owner, 'g', { notes: 'Saved work' });
    job = production('historyPage', env)('transactions', 'next');
    await started.promise;
    await reconcileGroupCache(db, owner, []);
    release.resolve();
    assert.equal(await job, false);
    assert.equal((await readVisibleGroup(db, owner, 'g'))?.kind, 'unavailable');
    assert.equal(loads, 0);
  } finally {
    release.resolve();
    await job?.catch(() => {});
    raw.close();
  }
});
