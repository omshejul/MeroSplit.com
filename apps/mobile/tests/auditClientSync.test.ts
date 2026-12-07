import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, syncOutbox } from '../src/api.ts';
import { migrate, enqueue, enqueueBill, pendingCommands, saveGroup, discardCommand, readGroup } from '../src/storage.ts';
import { serializedDatabase } from '../src/database.ts';
import { sqliteAdapter } from './sqlite.ts';
import { bill, gate, group, owner, session } from './auditClientSyncFixtures.ts';

test('audit: a bill edited behind a slow earlier write must send its newly saved body', async () => {
  const original = globalThis.fetch,
    raw = new DatabaseSync(':memory:'),
    db = serializedDatabase(sqliteAdapter(raw));
  const started = gate(),
    release = gate(),
    posts: Record<string, unknown>[] = [];
  let job: Promise<unknown> | undefined;
  globalThis.fetch = async (_url, options) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body));
      posts.push(body);
      if (body.command_id === 'first') {
        started.resolve();
        await release.promise;
      }
      return Response.json({ id: body.id, version: 2 });
    }
    return Response.json({ ...group, version: 2 });
  };
  try {
    await migrate(db);
    await saveGroup(db, owner, group, 'shared');
    await enqueue(db, owner, bill('first', 'Earlier bill'));
    await enqueueBill(db, owner, bill('second', 'Original lunch'));
    job = syncOutbox(db, session);
    await started.promise;
    const edit = bill('edit-second', 'Corrected lunch');
    await enqueueBill(db, owner, {
      ...edit,
      method: 'PUT',
      path: '/groups/g/expenses/second',
      body: { ...edit.body, id: 'second', version: 0 },
    });
    assert.equal(
      (await pendingCommands(db, owner))[1].body.description,
      'Corrected lunch',
      'the edit committed before its command was attempted',
    );
    release.resolve();
    await job;
    assert.deepEqual(
      { posted: posts[1]?.description, retained: (await pendingCommands(db, owner)).map((row) => row.body.description) },
      { posted: 'Corrected lunch', retained: [] },
      "a committed local edit must not be replaced by the drainer's stale copy",
    );
  } finally {
    release.resolve();
    await job?.catch(() => {});
    globalThis.fetch = original;
    raw.close();
  }
});

test('audit: discarding an unattempted saved change behind a slow write must prevent its POST', async () => {
  const original = globalThis.fetch, raw = new DatabaseSync(':memory:'), db = serializedDatabase(sqliteAdapter(raw));
  const started = gate(), release = gate(), posts: string[] = [];
  let job: Promise<unknown> | undefined;
  globalThis.fetch = async (_url, options) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body)); posts.push(body.command_id);
      if (body.command_id === 'first') { started.resolve(); await release.promise; }
      return Response.json({ id: body.id, version: 2 });
    }
    return Response.json({ ...group, version: 2 });
  };
  try {
    await migrate(db); await saveGroup(db, owner, group, 'shared');
    await enqueue(db, owner, bill('first', 'Earlier bill'));
    await enqueue(db, owner, bill('discarded', 'Do not send'));
    await enqueue(db, owner, bill('third', 'Keep this later bill'));
    job = syncOutbox(db, session); await started.promise;
    assert.equal((await pendingCommands(db, owner))[1].attempted, undefined);
    await discardCommand(db, owner, 'discarded');
    release.resolve(); await job;
    assert.deepEqual(posts, ['first'], 'the discarded command never reached the server before deletion');
    assert.deepEqual((await pendingCommands(db, owner)).map(row => row.command_id), ['third']);
    await syncOutbox(db, session);
    assert.deepEqual(posts, ['first', 'third'], 'the next drainer resumes from the changed queue boundary');
    assert.deepEqual(await pendingCommands(db, owner), []);
  } finally { release.resolve(); await job?.catch(() => {}); globalThis.fetch = original; raw.close(); }
});
