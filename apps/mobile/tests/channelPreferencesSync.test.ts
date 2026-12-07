import test from 'node:test';
import assert from 'node:assert/strict';
import { channelPreferences, channelSummary, clearNotificationChannels, type Channels } from '../src/channelPreferences.ts';
import { base, database, tick, uuid } from './channelPreferencesFixtures.ts';

test('a server revision newer than a restored client is advanced and the latest local intent is retried', async () => {
  const { raw, db } = database();
  let calls = 0,
    server = { ...base };
  const c = channelPreferences(
    db,
    'owner',
    uuid,
    async (patch) => {
      if (!patch) return server;
      calls++;
      if (calls === 1) return { ...base, revision: 50 };
      server = { ...base, email_notifications: true, statement_enabled: true };
      return { ...server, revision: patch.revision };
    },
    () => {},
  );
  try {
    await c.load();
    await c.change({ email_notifications: true });
    await tick();
    await c.retry();
    assert.equal(c.state.value?.email_notifications, true);
    assert.equal(c.state.pending, false);
    assert.equal(calls, 2);
  } finally {
    c.stop();
    raw.close();
  }
});

test('Me summary reflects the independent local channel choices', () => {
  assert.equal(channelSummary(true, true), 'Push and email');
  assert.equal(channelSummary(true, false), 'Push');
  assert.equal(channelSummary(false, true), 'Email');
  assert.equal(channelSummary(false, false), 'Off');
});

test('account cleanup stops an in-flight preference sync before deleting its durable data', async () => {
  const { raw, db } = database();
  let finish: any,
    publications = 0;
  const c = channelPreferences(
    db,
    'deleting-owner',
    uuid,
    async (patch) => {
      if (!patch) return { ...base };
      return new Promise<any>((resolve) => {
        finish = () => resolve({ ...base, email_notifications: true, statement_enabled: true, revision: patch.revision });
      });
    },
    () => {
      publications++;
    },
  );
  try {
    await c.load();
    await c.change({ email_notifications: true });
    await tick();
    const count = publications;
    const clearing = clearNotificationChannels(db, 'deleting-owner');
    await tick();
    finish();
    await clearing;
    await tick();
    assert.equal(await db.getFirstAsync('SELECT body FROM notification_channels WHERE owner=?', 'deleting-owner'), null);
    assert.equal(publications, count);
  } finally {
    await c.stop();
    raw.close();
  }
});

test('a later successful local edit retains an earlier failed local choice before network sync', async () => {
  const { raw, db } = database();
  let diskFailure = false,
    offline = false;
  const original = db.runAsync;
  db.runAsync = async (sql, ...params) => {
    if (diskFailure && /INSERT OR REPLACE/.test(sql)) throw Error('Disk full');
    return original(sql, ...params);
  };
  const send = async () => {
    if (offline) throw Error('Offline');
    return { ...base };
  };
  let c = channelPreferences(db, 'recover-local', uuid, send, () => {});
  try {
    await c.load();
    diskFailure = true;
    await assert.rejects(c.change({ email_notifications: true }));
    diskFailure = false;
    offline = true;
    await c.change({ statement_frequency: 'weekly' });
    await c.stop();
    c = channelPreferences(db, 'recover-local', uuid, send, () => {});
    await c.load();
    assert.equal(c.state.value?.email_notifications, true);
    assert.equal(c.state.value?.statement_frequency, 'weekly');
    assert.equal(c.state.pending, true);
  } finally {
    await c.stop();
    raw.close();
  }
});

test('receipts cannot replay old switch values, while idle reads adopt a later account edit', async () => {
  const { raw, db } = database();
  let remote = { ...base };
  const c = channelPreferences(
    db,
    'stale-echo',
    uuid,
    async (patch) => {
      if (!patch) return remote;
      remote = { ...base, email_notifications: true, statement_enabled: true };
      return { ...base, revision: patch.revision };
    },
    () => {},
  );
  try {
    await c.load();
    await c.change({ email_notifications: true });
    await tick();
    assert.equal(c.state.pending, false);
    assert.equal(c.state.value?.email_notifications, true);
    await c.sync();
    assert.equal(c.state.value?.email_notifications, true);
    remote = { ...base };
    await c.sync();
    assert.equal(c.state.value?.email_notifications, false);
    const stored = JSON.parse(
      (await db.getFirstAsync<{ body: string }>('SELECT body FROM notification_channels WHERE owner=?', 'stale-echo'))!.body,
    );
    assert.equal(stored.value.email_notifications, false);
  } finally {
    await c.stop();
    raw.close();
  }
});
