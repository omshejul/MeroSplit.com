import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, syncOutbox } from '../src/api.ts';
import { migrate, enqueue, enqueueBill, pendingCommands, saveGroup, discardCommand, readGroup } from '../src/storage.ts';
import { serializedDatabase } from '../src/database.ts';
import { sqliteAdapter } from './sqlite.ts';
import { bill, group, owner, session } from './auditClientSyncFixtures.ts';

test('audit control: HTTP failures preserve exact queued bodies and distinguish retry from review', async () => {
  const original = globalThis.fetch;
  try {
    for (const status of [401, 429, 500, 503, 403, 404, 409, 422]) {
      const raw = new DatabaseSync(':memory:'), db = serializedDatabase(sqliteAdapter(raw)), command = bill('same-command', 'Preserved bill');
      try {
        await migrate(db); await enqueue(db, owner, command);
        globalThis.fetch = async () => Response.json({ detail: 'Synthetic HTTP failure' }, { status });
        await assert.rejects(syncOutbox(db, session), /Synthetic HTTP failure/);
        const [saved] = await pendingCommands(db, owner);
        assert.equal(saved.state, [401, 429, 500, 503].includes(status) ? 'pending' : status === 409 ? 'conflict' : 'rejected');
        assert.equal(saved.attempted, true); assert.deepEqual(saved.body, command.body); assert.equal(saved.command_id, command.command_id);
      } finally { raw.close(); }
    }
  } finally { globalThis.fetch = original; }
});

test('audit control: failed local acknowledgement rolls back its cache write and retries one server mutation', async () => {
  const original = globalThis.fetch, raw = new DatabaseSync(':memory:'), db = serializedDatabase(sqliteAdapter(raw));
  const accepted = new Set<string>(), posts: string[] = [];
  globalThis.fetch = async (_url, options) => {
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body)); posts.push(body.command_id); accepted.add(body.command_id);
      return Response.json({ id: body.id, version: 2 });
    }
    return Response.json({ ...group, version: 2 });
  };
  try {
    await migrate(db); await saveGroup(db, owner, group, 'shared'); await enqueue(db, owner, bill('durable-command', 'Retain until confirmed'));
    await db.execAsync("CREATE TRIGGER fail_ack BEFORE DELETE ON outbox BEGIN SELECT RAISE(ABORT, 'synthetic disk failure'); END");
    await assert.rejects(syncOutbox(db, session), /synthetic disk failure/);
    assert.equal((await readGroup(db, owner, group.id))?.group.version, 1, 'the canonical cache save rolls back with outbox deletion');
    assert.equal((await pendingCommands(db, owner))[0].attempted, true);
    await db.execAsync('DROP TRIGGER fail_ack'); await syncOutbox(db, session);
    assert.deepEqual(posts, ['durable-command', 'durable-command']); assert.equal(accepted.size, 1);
    assert.deepEqual(await pendingCommands(db, owner), []); assert.equal((await readGroup(db, owner, group.id))?.group.version, 2);
  } finally { globalThis.fetch = original; raw.close(); }
});
