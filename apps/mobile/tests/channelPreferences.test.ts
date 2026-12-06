import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { channelPreferences, channelSummary, clearNotificationChannels, type Channels } from '../src/channelPreferences.ts';
import { base, database, tick, uuid } from './channelPreferencesFixtures.ts';

test('offline choice updates immediately, survives actual SQLite close/reopen and syncs after reconnect', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'notification-local-')),
    file = join(folder, 'preferences.db');
  let { raw, db } = database(file),
    online = true,
    server = { ...base };
  const send = async (patch?: any) => {
    if (!online) throw Error('Offline');
    if (patch) server = { ...server, ...patch };
    return { ...server, revision: patch?.revision };
  };
  let controller = channelPreferences(db, 'owner', uuid, send, () => {});
  try {
    await controller.load();
    online = false;
    const write = controller.change({ email_notifications: true });
    assert.equal(controller.state.value?.email_notifications, true);
    await write;
    await tick();
    assert.equal(controller.state.pending, true);
    assert.match(controller.state.error, /Saved on this device/);
    controller.stop();
    raw.close();
    ({ raw, db } = database(file));
    controller = channelPreferences(db, 'owner', uuid, send, () => {});
    await controller.load();
    assert.equal(controller.state.value?.email_notifications, true);
    assert.equal(controller.state.pending, true);
    online = true;
    assert.equal(await controller.retry(), true);
    assert.equal(server.email_notifications, true);
    assert.equal(controller.state.pending, false);
  } finally {
    controller.stop();
    raw.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('rapid reversals serialize requests and old acknowledgement never clears newer durable intent', async () => {
  const { raw, db } = database(),
    calls: any[] = [];
  let server = { ...base };
  const c = channelPreferences(
    db,
    'owner',
    uuid,
    async (patch) => {
      if (!patch) return server;
      return new Promise<any>((resolve) =>
        calls.push({
          patch,
          resolve: (value: any) => {
            server = { ...server, ...value };
            resolve({ ...server, revision: patch.revision });
          },
        }),
      );
    },
    () => {},
  );
  try {
    await c.load();
    await c.change({ email_notifications: true });
    await tick();
    await c.change({ email_notifications: false });
    assert.equal(c.state.value?.email_notifications, false);
    assert.equal(calls.length, 1);
    calls[0].resolve({ email_notifications: true });
    await tick();
    assert.equal(c.state.value?.email_notifications, false);
    assert.equal(c.state.pending, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].patch.email_notifications, false);
    calls[1].resolve({ email_notifications: false });
    await tick();
    assert.equal(c.state.pending, false);
    assert.equal(c.state.value?.email_notifications, false);
  } finally {
    c.stop();
    raw.close();
  }
});

test('a stale refresh cannot overwrite a newer local toggle', async () => {
  const { raw, db } = database();
  let server = { ...base },
    finish: any,
    slow = false;
  const c = channelPreferences(
    db,
    'owner',
    uuid,
    async (patch) => {
      if (patch) {
        server = { ...server, ...patch };
        return { ...server, revision: patch.revision };
      }
      if (slow)
        return new Promise<any>((r) => {
          finish = r;
        });
      return server;
    },
    () => {},
  );
  try {
    await c.load();
    slow = true;
    const refresh = c.sync();
    await tick();
    await c.change({ email_notifications: true });
    finish({ ...base });
    await refresh;
    assert.equal(c.state.value?.email_notifications, true);
    slow = false;
    await c.retry();
    assert.equal(c.state.value?.email_notifications, true);
    assert.equal(c.state.pending, false);
  } finally {
    c.stop();
    raw.close();
  }
});

test('a lost acknowledgement retries the same durable revision, and accounts stay isolated and wipeable', async () => {
  const { raw, db } = database(),
    calls: any[] = [];
  let fail = true,
    server = { ...base };
  const c = channelPreferences(
    db,
    'a',
    uuid,
    async (patch) => {
      if (patch) {
        calls.push(patch);
        server = { ...server, ...patch };
        if (fail) throw Error('Response lost');
      }
      return { ...server, revision: patch?.revision };
    },
    () => {},
  );
  try {
    await c.load();
    await c.change({ email_notifications: true });
    await tick();
    fail = false;
    await c.retry();
    assert.equal(calls[0].revision, calls[1].revision);
    const other = channelPreferences(
      db,
      'b',
      uuid,
      async () => ({ ...base }),
      () => {},
    );
    await other.load();
    assert.equal(other.state.value?.email_notifications, false);
    other.stop();
    await clearNotificationChannels(db, 'a');
    assert.equal(await db.getFirstAsync('SELECT body FROM notification_channels WHERE owner=?', 'a'), null);
    assert.ok(await db.getFirstAsync('SELECT body FROM notification_channels WHERE owner=?', 'b'));
  } finally {
    c.stop();
    raw.close();
  }
});

test('storage failures never claim a local save and Retry persists all unsaved fields', async () => {
  const { raw, db } = database();
  let fail = false,
    server = { ...base };
  const original = db.runAsync;
  db.runAsync = async (sql, ...params) => {
    if (fail && /INSERT OR REPLACE/.test(sql)) throw Error('Disk full');
    return original(sql, ...params);
  };
  const c = channelPreferences(
    db,
    'owner',
    uuid,
    async (patch) => {
      if (patch) server = { ...server, ...patch };
      return { ...server, revision: patch?.revision };
    },
    () => {},
  );
  try {
    await c.load();
    fail = true;
    await assert.rejects(c.change({ email_notifications: true }));
    await assert.rejects(c.change({ statement_frequency: 'weekly' }));
    assert.match(c.state.error, /Could not save on this device/);
    fail = false;
    await c.retry();
    assert.equal(server.email_notifications, true);
    assert.equal(server.statement_frequency, 'weekly');
    assert.equal(c.state.pending, false);
  } finally {
    c.stop();
    raw.close();
  }
});
