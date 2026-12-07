import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import { form, group, memory, persistence, seed, snapshot, tick } from './expenseDraftFixtures.ts';

test('account, group and new/edit scopes retain independent complete drafts and split modes', async () => {
  const { raw, db } = await memory(),
    writes = { current: Promise.resolve() };
  const make = (owner = 'a', id = 'group-one', bill: string | null = null) =>
    persistence.expenseDraftStore(owner, id, bill, writes, async () => db);
  await make().write(snapshot());
  await make('b').write(snapshot({ description: 'Another account' }));
  await make('a', 'group-two').write(snapshot({ groupId: 'group-two', description: 'Another group' }));
  await make('a', 'group-one', 'saved-bill').write(
    snapshot({ id: 'saved-bill', expenseId: 'saved-bill', mode: 'exact', splitValues: { self: '21', other: '10' } }),
  );
  assert.deepEqual(await make().read(), snapshot());
  assert.equal((await make('b').read())?.description, 'Another account');
  assert.equal((await make('a', 'group-two').read())?.description, 'Another group');
  assert.equal((await make('a', 'group-one', 'saved-bill').read())?.mode, 'exact');
  raw.close();
});

test('deferred database acquisition serializes writes and cannot resurrect a discarded draft', async () => {
  const { raw, db } = await memory(),
    writes = { current: Promise.resolve() };
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let reads = 0;
  const store = persistence.expenseDraftStore('a', group.id, null, writes, async () => {
    if (++reads === 1) await gate;
    return db;
  });
  const first = store.write(snapshot({ amount: '3' }));
  await tick();
  const second = store.write(snapshot({ amount: '31' }));
  const discard = store.write(null);
  release();
  await Promise.all([first, second, discard]);
  assert.equal(await readDraft(db, 'a', group.id), null);
  const value = snapshot();
  const saving = store.write(value);
  value.amount = '999';
  await saving;
  assert.equal((await store.read())?.amount, '31', 'queued writes snapshot their own revision');
  raw.close();
});

test('a late hydration read never overwrites a newer draft revision', async () => {
  const { raw, db } = await memory(),
    writes = { current: Promise.resolve() };
  await seed(db, 'a', group.id, snapshot({ amount: '3' }));
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const delayed = {
    ...db,
    getFirstAsync: async <T,>(sql: string, ...args: any[]) => {
      const row = await db.getFirstAsync<T>(sql, ...args);
      if (sql.startsWith('SELECT body')) await gate;
      return row;
    },
  };
  const store = persistence.expenseDraftStore('a', group.id, null, writes, async () => delayed);
  const loading = store.read();
  await tick();
  await store.write(snapshot({ amount: '31' }));
  release();
  assert.equal(await loading, null);
  assert.equal((await store.read())?.amount, '31');
  raw.close();
});

test('normal unmount retains owned attachment, explicit discard removes only that scoped draft and file', async () => {
  const { raw, db } = await memory();
  const attachment = {
    id: 'file-one',
    path: '/groups/group-one/expenses/draft-fixed-id/attachments',
    file: { uri: 'file:///synthetic/merosplit-upload-file-one.pdf', name: 'Draft.pdf', type: 'application/pdf', size: 4 },
  };
  await seed(db, 'account-a', group.id, snapshot({ attachment }));
  await seed(db, 'account-b', group.id, snapshot({ description: 'Keep account B' }));
  const first = form(db);
  await first.settle();
  first.unmount();
  await tick();
  assert.equal(first.media.length, 0);
  assert.deepEqual((await readDraft<any>(db, 'account-a', group.id))?.attachment, attachment);
  const second = form(db);
  await second.settle();
  assert.equal(second.discard.hasDraft, true);
  assert.equal(await second.discard.current?.(), true);
  assert.equal(await readDraft(db, 'account-a', group.id), null);
  assert.equal((await readDraft<any>(db, 'account-b', group.id))?.description, 'Keep account B');
  assert.deepEqual(second.media, [attachment.file]);
  second.unmount();
  raw.close();
});
