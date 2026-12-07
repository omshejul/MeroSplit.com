import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, request } from '../src/api.ts';
import {
  clearAccountMediaUploads,
  clearMediaPreviews,
  pendingMediaUpload,
  retryMediaUpload,
  retryAccountMediaUploads,
  enqueueExpenseWithMedia,
  removePendingMediaUpload,
  saveMediaUpload,
  uploadMedia,
} from '../src/media.ts';
import { migrate, readDraft, saveDraft, wipeAccount } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Session } from '../src/types.ts';
import { metadata, path, pending, session } from './mediaUploadFixtures.ts';

test('bill/file queue transfer is atomic: failed enqueue keeps the original draft and success has one immutable file intent', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  const bill = {
    command_id: 'bill-command',
    group_id: 'g',
    method: 'POST' as const,
    path: '/groups/g/expenses',
    body: { id: 'e' },
    state: 'pending' as const,
    error: null,
  };
  const attachment = { ...pending, path: '/groups/g/expenses/e/attachments' };
  const draft = { id: 'e', description: 'Dinner', attachment };
  try {
    await migrate(db);
    await saveDraft(db, accountOwner(session), 'g', draft);
    raw.exec("CREATE TRIGGER fail_bill_queue BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT, 'disk full'); END;");
    await assert.rejects(enqueueExpenseWithMedia(db, session, bill, attachment), /disk full/);
    assert.deepEqual(await readDraft(db, accountOwner(session), 'g'), draft);
    assert.equal(await pendingMediaUpload(db, session, attachment.path), null);
    assert.equal(raw.prepare('SELECT count(*) AS n FROM outbox').get()!.n, 0);
    raw.exec('DROP TRIGGER fail_bill_queue');
    await enqueueExpenseWithMedia(db, session, bill, attachment);
    await enqueueExpenseWithMedia(db, session, bill, attachment);
    assert.equal(await readDraft(db, accountOwner(session), 'g'), null);
    assert.deepEqual(await pendingMediaUpload(db, session, attachment.path), attachment);
    assert.equal(raw.prepare('SELECT count(*) AS n FROM outbox').get()!.n, 1);
    let posts = 0;
    await assert.rejects(
      retryMediaUpload(
        db,
        session,
        attachment.path,
        async () => {
          throw new ApiError(404, 'Bill not committed');
        },
        async () => {
          posts++;
          throw Error('Must not send');
        },
      ),
      /Bill not committed/,
    );
    assert.equal(posts, 0);
    assert.ok(await pendingMediaUpload(db, session, attachment.path));
  } finally {
    raw.close();
  }
});

test('removing an uncertain upload reconciles and deletes only that exact accepted file; offline retains its bytes', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw); let cleaned = 0;
  const calls: string[] = [];
  try {
    await migrate(db); await saveMediaUpload(db, session, pending);
    await assert.rejects(removePendingMediaUpload(db, session, path, async () => { throw Error('Offline'); }, async () => { cleaned++; }), /Offline/);
    assert.ok(await pendingMediaUpload(db, session, path)); assert.equal(cleaned, 0);
    const send: typeof request = async <T>(_session: Session, endpoint: string, method = 'GET'): Promise<T> => {
      calls.push(`${method} ${endpoint}`);
      return (method === 'GET' ? { attachments: [metadata], can_modify: true } : { removed: true }) as T;
    };
    await removePendingMediaUpload(db, session, path, send, async () => { cleaned++; });
    assert.deepEqual(calls, [`GET ${path}`, `DELETE ${path}/${pending.id}`]);
    assert.equal(cleaned, 1); assert.equal(await pendingMediaUpload(db, session, path), null);
  } finally { raw.close(); }
});

test('background media replay rechecks its session after reconciliation before uploading bytes', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw); let current = true, posts = 0, cleaned = 0;
  const send: typeof request = async <T>(): Promise<T> => { current = false; return { attachments: [] } as T; };
  const post: typeof uploadMedia = async <T>(): Promise<T> => { posts++; return { attachment: metadata } as T; };
  try {
    await migrate(db); await saveMediaUpload(db, session, pending);
    await assert.rejects(retryMediaUpload(db, session, path, send, post, async () => { cleaned++; }, () => current), /account changed/);
    assert.equal(posts, 0); assert.equal(cleaned, 0); assert.deepEqual(await pendingMediaUpload(db, session, path), pending);
  } finally { raw.close(); }
});

test('upload checks its session again after asynchronous file-part preparation', async () => {
  let current = true, posts = 0;
  const fetcher: typeof fetch = async () => { posts++; return Response.json({ attachment: metadata }); };
  const job = uploadMedia(session, path, pending.file, pending.id, fetcher, undefined, () => current);
  current = false; await assert.rejects(job, /account changed/); assert.equal(posts, 0);
});

test('background media rotation serializes the durable owner and stops the old session before the next file', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), paths: string[] = [];
  let release!: () => void, started!: () => void, oldCurrent = true;
  const gate = new Promise<void>(yes => { release = yes; }), first = new Promise<void>(yes => { started = yes; });
  const next = { ...pending, id: 'another-upload', path: '/groups/g/expenses/second/attachments' };
  const retry: typeof retryMediaUpload = async (_db, active, endpoint) => {
    paths.push(endpoint);
    if (active.token === session.token) { started(); await gate; }
    await db.runAsync('DELETE FROM drafts WHERE owner=? AND group_id=?', accountOwner(active), `media-upload:${endpoint}`);
    return metadata;
  };
  const jobs: Promise<number>[] = [];
  try {
    await migrate(db); await saveMediaUpload(db, session, pending); await saveMediaUpload(db, session, next);
    jobs.push(retryAccountMediaUploads(db, session, retry, () => oldCurrent)); await first;
    jobs.push(retryAccountMediaUploads(db, { ...session, token: 'rotated' }, retry));
    for (let i = 0; i < 50; i++) await Promise.resolve(); assert.deepEqual(paths, [path]);
    oldCurrent = false; release(); await Promise.all(jobs);
    assert.deepEqual(paths, [path, next.path]); assert.equal(await pendingMediaUpload(db, session, next.path), null);
  } finally { release(); await Promise.allSettled(jobs); raw.close(); }
});
