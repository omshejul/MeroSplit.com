import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { syncOutbox, accountOwner, ApiError, request, refreshGroups } from '../src/api.ts';
import { migrate, saveGroup, enqueue, pendingCommands, reconcileGroupCache, readVisibleGroup, saveDraft, readDraft } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import { gate, group, owner, production, session } from './backgroundSafetyFixtures.ts';

const tick = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };

const command = (id: string): any => ({
  command_id: id,
  group_id: 'g',
  base_version: 1,
  method: 'POST',
  path: '/groups/g/expenses',
  body: { command_id: id, id: 'expense-' + id },
  state: 'pending',
  error: null,
});

for (const reenter of [false, true])
  test(`actual background refresh stops later writes after session departure${reenter ? ' even if the same token returns' : ''}`, async () => {
    const raw = new DatabaseSync(':memory:'),
      db = sqliteAdapter(raw),
      original = globalThis.fetch;
    const first = gate(),
      release = gate(),
      posts: string[] = [];
    let job: Promise<unknown> | undefined;
    const env: any = {
      ApiError,
      accountOwner,
      getDatabase: async () => db,
      ownerRef: { current: owner },
      scopeGeneration: { current: 0 },
      activeSessionRef: { current: session },
      authHeldRef: { current: false },
      activeGroupRef: { current: null },
      session,
      setSyncing() {},
      setSyncProblem() {},
      setVerifiedEmptyOwner() {},
      setExpired() {},
      setNeedsInvitation() {},
      invitationStatus: { current: 'absent' },
      invitationRequest: { current: 0 },
      updateInvitation() {},
      readProfile: async () => {},
      request,
      syncOutbox,
      retryAccountMediaUploads: async () => {
        assert.fail('No media replay after departure');
      },
      refreshGroups,
      load: async () => {},
      publishIfChanged: async () => {},
      downloadOffline: async () => {},
      setReading() {},
      setNotice() {},
      navigation: { ref: { getRootState: () => ({}) } },
    };
    for (const name of [
      'setFeedbackOpen',
      'setUpiSetup',
      'setUpiAfterSplit',
      'forgetGroupInvite',
      'setAppLink',
      'setEmptyChatScope',
      'setShowArchived',
      'setShowHidden',
      'setSession',
      'setGroups',
      'setCommands',
      'setLegacy',
      'setRecoveries',
      'setUnavailable',
      'setLegacySelf',
      'setVpa',
      'setLastConfirmed',
      'setPendingFiles',
      'setDownloadingOwner',
      'setNavigationScope',
      'setMyName',
      'setQuickDraft',
      'setReviewCommand',
      'setReviewInput',
      'setReturns',
      'setReturnAttemptId',
      'setActivity',
      'setActivityError',
    ])
      env[name] = () => {};
    Object.assign(env, {
      saveGroupInvite: async () => {},
      publishedStorage: { current: {} },
      loadGeneration: { current: 0 },
      initialScreen: { current: 'home' },
      googleReturn: { current: null },
      activityOwner: { current: owner },
      groupVersions: { current: '' },
    });
    env.changeScope = production('changeScope', env);
    env.refreshInvitation = production('refreshInvitation', env);
    env.runAccountRefresh = production('runAccountRefresh', env);
    env.background = production('background', env);
    globalThis.fetch = async (url, options) => {
      if (options?.method === 'POST') {
        const id = JSON.parse(String(options.body)).command_id;
        posts.push(id);
        if (id === 'c1') {
          first.resolve();
          await release.promise;
        }
        return Response.json({ id: 'g', command_id: id, version: 1 });
      }
      return Response.json(String(url).endsWith('/me/bill-email-entry') ? { needs_invitation: false } : group);
    };
    try {
      await migrate(db);
      await saveGroup(db, owner, group, 'shared');
      await enqueue(db, owner, command('c1'));
      await enqueue(db, owner, command('c2'));
      job = env.background(() => env.runAccountRefresh(session), false);
      await first.promise;
      env.changeScope(null);
      if (reenter) env.changeScope(session);
      release.resolve();
      await job;
      assert.deepEqual(posts, ['c1']);
      assert.deepEqual(
        (await pendingCommands(db, owner)).map((row) => [row.command_id, !!row.attempted]),
        [['c2', false]],
        'accepted c1 is reconciled, later work remains untouched',
      );
    } finally {
      release.resolve();
      await job?.catch(() => {});
      globalThis.fetch = original;
      raw.close();
    }
  });

test('same durable owner with a rotated token has one queue drainer', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  const started = gate(),
    release = gate(),
    posts: string[] = [],
    jobs: Promise<unknown>[] = [];
  globalThis.fetch = async (_url, options) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)).command_id);
      started.resolve();
      await release.promise;
      return Response.json({ id: 'g', version: 1 });
    }
    return Response.json(group);
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, group, 'shared');
    await enqueue(db, owner, command('c1'));
    jobs.push(syncOutbox(db, session, 'summary'));
    await started.promise;
    jobs.push(syncOutbox(db, { ...session, token: 'new-synthetic-session' }, 'summary'));
    await tick();
    assert.deepEqual(posts, ['c1']);
    release.resolve();
    await Promise.all(jobs);
    assert.deepEqual(posts, ['c1']);
  } finally {
    release.resolve();
    await Promise.allSettled(jobs);
    globalThis.fetch = original;
    raw.close();
  }
});

test('a queued drainer rechecks its session predicate after waiting for the owner', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    original = globalThis.fetch;
  const started = gate(),
    release = gate(),
    posts: string[] = [],
    jobs: Promise<unknown>[] = [];
  let current = true;
  globalThis.fetch = async (_url, options) => {
    if (options?.method === 'POST') {
      posts.push(JSON.parse(String(options.body)).command_id);
      started.resolve();
      await release.promise;
      return Response.json({ id: 'g', version: 1 });
    }
    return Response.json(group);
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, group, 'shared');
    await enqueue(db, owner, command('c1'));
    const first = syncOutbox(db, session, 'summary');
    jobs.push(first);
    await started.promise;
    await enqueue(db, owner, command('c2'));
    const queued = syncOutbox(db, { ...session, token: 'rotated' }, 'summary', undefined, () => current);
    jobs.push(queued);
    current = false;
    release.resolve();
    await first;
    await assert.rejects(queued, /account changed/);
    assert.deepEqual(posts, ['c1']);
    assert.deepEqual(
      (await pendingCommands(db, owner)).map((row) => row.command_id),
      ['c2'],
    );
  } finally {
    release.resolve();
    await Promise.allSettled(jobs);
    globalThis.fetch = original;
    raw.close();
  }
});
