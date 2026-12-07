import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, syncOutbox } from '../src/api.ts';
import { migrate, enqueue, enqueueBill, pendingCommands, saveGroup, discardCommand, readGroup } from '../src/storage.ts';
import { serializedDatabase } from '../src/database.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Command, Group, Session } from '../src/types.ts';
import { pendingMediaUpload, removePendingMediaUpload, retryAccountMediaUploads, retryMediaUpload, saveMediaUpload } from '../src/media.ts';
import type { MediaMetadata } from '../src/media.ts';
import { gate, session } from './auditClientSyncFixtures.ts';

test('audit: removing a saved attachment during background upload must remove the eventually accepted file', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = serializedDatabase(sqliteAdapter(raw));
  const started = gate(),
    release = gate(),
    attachments: MediaMetadata[] = [];
  const path = '/groups/g/expenses/e/attachments';
  const upload = {
    id: 'saved-upload',
    path,
    file: { uri: 'file:///synthetic/receipt.png', name: 'receipt.png', type: 'image/png', size: 10 },
  };
  const metadata: MediaMetadata = { id: upload.id, name: 'receipt.png', content_type: 'image/png', size: 10 };
  let job: Promise<unknown> | undefined;
  let removing: Promise<void> | undefined;
  const send = async <T,>(_session: Session, endpoint: string, method = 'GET'): Promise<T> => {
    if (method === 'DELETE') {
      attachments.splice(
        attachments.findIndex((row) => endpoint.endsWith('/' + row.id)),
        1,
      );
      return { removed: true } as T;
    }
    return { attachments: [...attachments], can_modify: true } as T;
  };
  try {
    await migrate(db);
    await saveMediaUpload(db, session, upload);
    job = retryAccountMediaUploads(db, session, (connection, active, endpoint) =>
      retryMediaUpload(
        connection,
        active,
        endpoint,
        send,
        async <T,>(): Promise<T> => {
          started.resolve();
          await release.promise;
          attachments.push(metadata);
          return { attachment: metadata, version: 2 } as T;
        },
        async () => {},
      ),
    );
    await started.promise;
    removing = removePendingMediaUpload(db, session, path, send, async () => {});
    await new Promise<void>((done) => setImmediate(done));
    release.resolve();
    await Promise.all([job, removing]);
    assert.equal(await pendingMediaUpload(db, session, path), null, 'Remove file has completed successfully');
    assert.deepEqual(attachments, [], 'a concurrent background upload must not resurrect the explicitly removed attachment');
  } finally {
    release.resolve();
    await Promise.allSettled([job, removing]);
    raw.close();
  }
});

test('removing a background upload also clears a rejection recorded while removal waited', async () => {
  const raw = new DatabaseSync(':memory:'), db = serializedDatabase(sqliteAdapter(raw)), started = gate(), release = gate();
  const path = '/groups/g/expenses/e/attachments';
  const upload = { id: 'rejected-upload', path, file: { uri: 'file:///synthetic/receipt.png', name: 'receipt.png', type: 'image/png', size: 10 } };
  const send = async <T>(): Promise<T> => ({ attachments: [], can_modify: true }) as T;
  let uploading: Promise<unknown> | undefined, removing: Promise<void> | undefined;
  try {
    await migrate(db); await saveMediaUpload(db, session, upload);
    uploading = retryAccountMediaUploads(db, session, (connection, active, endpoint) => retryMediaUpload(connection, active, endpoint, send,
      async () => { started.resolve(); await release.promise; throw new ApiError(413, 'File rejected'); }, async () => {}));
    await started.promise;
    removing = removePendingMediaUpload(db, session, path, send, async () => {});
    await new Promise<void>(done => setImmediate(done));
    release.resolve(); await Promise.all([uploading, removing]);
    assert.equal(await pendingMediaUpload(db, session, path), null);
  } finally { release.resolve(); await Promise.allSettled([uploading, removing]); raw.close(); }
});

test('a stale pending-file selection removes its accepted ID without clearing a newer upload', async () => {
  const raw = new DatabaseSync(':memory:'), db = serializedDatabase(sqliteAdapter(raw));
  const path = '/groups/g/expenses/e/attachments';
  const selected = { id: 'selected-upload', path, file: { uri: 'file:///synthetic/selected.png', name: 'selected.png', type: 'image/png', size: 10 } };
  const next = { ...selected, id: 'new-upload', file: { ...selected.file, uri: 'file:///synthetic/new.png' } };
  const attachments: MediaMetadata[] = [{ id: selected.id, name: selected.file.name, content_type: selected.file.type, size: selected.file.size }];
  const send = async <T>(_session: Session, endpoint: string, method = 'GET'): Promise<T> => {
    if (method === 'DELETE') { assert.ok(endpoint.endsWith('/' + selected.id)); attachments.length = 0; return { removed: true } as T; }
    return { attachments: [...attachments], can_modify: true } as T;
  };
  try {
    await migrate(db); await saveMediaUpload(db, session, selected);
    await retryMediaUpload(db, session, path, send, undefined, async () => {});
    assert.equal(await pendingMediaUpload(db, session, path), null, 'background success cleared the draft before the next UI render');
    await saveMediaUpload(db, session, next);
    await removePendingMediaUpload(db, session, path, send, async () => {}, selected);
    assert.deepEqual(attachments, []); assert.deepEqual(await pendingMediaUpload(db, session, path), next);
  } finally { raw.close(); }
});

test('foreground upload retry reconciles success after a background upload clears its draft', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = serializedDatabase(sqliteAdapter(raw)),
    started = gate(),
    release = gate();
  const path = '/groups/g/expenses/e/attachments';
  const upload = {
    id: 'shared-upload',
    path,
    file: { uri: 'file:///synthetic/receipt.png', name: 'receipt.png', type: 'image/png', size: 10 },
  };
  const metadata: MediaMetadata = { id: upload.id, name: upload.file.name, content_type: upload.file.type, size: upload.file.size };
  const attachments: MediaMetadata[] = [];
  const send = async <T,>(): Promise<T> => ({ attachments: [...attachments], can_modify: true }) as T;
  let posts = 0,
    background: Promise<unknown> | undefined,
    foreground: Promise<MediaMetadata> | undefined;
  const post = async <T,>(): Promise<T> => {
    posts++;
    started.resolve();
    await release.promise;
    attachments.push(metadata);
    return { attachment: metadata } as T;
  };
  try {
    await migrate(db);
    await saveMediaUpload(db, session, upload);
    background = retryAccountMediaUploads(db, session, (connection, active, endpoint) =>
      retryMediaUpload(connection, active, endpoint, send, post, async () => {}),
    );
    await started.promise;
    foreground = retryMediaUpload(db, session, path, send, post, async () => {});
    await new Promise<void>((done) => setImmediate(done));
    release.resolve();
    await background;
    assert.deepEqual(await foreground, metadata);
    assert.equal(posts, 1);
    assert.equal(await pendingMediaUpload(db, session, path), null);
  } finally {
    release.resolve();
    await Promise.allSettled([background, foreground]);
    raw.close();
  }
});

test('a retry waiting behind removal never uploads the removed file again', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = serializedDatabase(sqliteAdapter(raw)),
    started = gate(),
    release = gate();
  const path = '/groups/g/expenses/e/attachments';
  const selected = {
    id: 'removed-upload',
    path,
    file: { uri: 'file:///synthetic/receipt.png', name: 'receipt.png', type: 'image/png', size: 10 },
  };
  const metadata: MediaMetadata = {
    id: selected.id,
    name: selected.file.name,
    content_type: selected.file.type,
    size: selected.file.size,
  };
  const attachments: MediaMetadata[] = [];
  const send = async <T,>(_session: Session, _path: string, method = 'GET'): Promise<T> => {
    if (method === 'DELETE') attachments.length = 0;
    return { attachments: [...attachments], can_modify: true } as T;
  };
  let posts = 0,
    uploading: Promise<unknown> | undefined,
    removing: Promise<void> | undefined,
    retrying: Promise<unknown> | undefined;
  const post = async <T,>(): Promise<T> => {
    posts++;
    started.resolve();
    await release.promise;
    attachments.push(metadata);
    return { attachment: metadata } as T;
  };
  try {
    await migrate(db);
    await saveMediaUpload(db, session, selected);
    uploading = retryMediaUpload(db, session, path, send, post, async () => {});
    await started.promise;
    removing = removePendingMediaUpload(db, session, path, send, async () => {}, selected);
    await new Promise<void>((done) => setImmediate(done));
    retrying = assert.rejects(
      retryMediaUpload(db, session, path, send, post, async () => {}),
      /no saved upload/,
    );
    await new Promise<void>((done) => setImmediate(done));
    release.resolve();
    await Promise.all([uploading, removing, retrying]);
    assert.equal(posts, 1);
    assert.deepEqual(attachments, []);
    assert.equal(await pendingMediaUpload(db, session, path), null);
  } finally {
    release.resolve();
    await Promise.allSettled([uploading, removing, retrying]);
    raw.close();
  }
});
