import test from 'node:test';
import assert from 'node:assert/strict';
import { button, tick } from './membersComponentsFixtures.ts';
import { updateModule, updatesApp } from './memberUpdateFixtures.ts';

test('the ready prompt waits for a safe screen, foreground and every other modal to close', async () => {
  const app = updatesApp();
  app.render({ safe: false });
  await app.commit();
  assert.equal(app.render().promptVisible, false);
  assert.deepEqual(app.native.calls, ['check', 'download']);
  assert.equal(app.render({ safe: true }).promptVisible, true);
  for (const changes of [{ safe: false }, { foreground: false }, { enabled: false }, { busy: true }]) {
    app.render(changes).restart();
    await tick();
    assert.equal(app.render().promptVisible, false);
    assert.ok(!app.native.calls.includes('reload'));
    app.render({ safe: true, foreground: true, enabled: true, busy: false });
  }
  app.modal.open = true;
  assert.equal(app.render().promptVisible, false);
  app.render().restart();
  await tick();
  assert.ok(!app.native.calls.includes('reload'));
  app.modal.open = false;
  assert.equal(app.render().promptVisible, true);
  app.render().restart();
  await tick();
  assert.ok(app.native.calls.includes('reload'));
  app.unmount();
});

test('a pending native download is reusable offline, with restart failure and retry inside the single prompt', async () => {
  const app = updatesApp();
  app.native.state.isUpdatePending = true;
  app.native.state.downloadedUpdate = { updateId: 'ready-a' };
  let blocked = true;
  app.render({
    online: false,
    onRestart: async (reload: () => Promise<void>) => {
      if (blocked) throw Error('Finish what is in progress.');
      await reload();
    },
  });
  await app.commit();
  assert.deepEqual(app.native.calls, []);
  assert.equal(app.render().promptVisible, true);
  app.render().restart();
  await tick();
  assert.equal(app.render().error, 'Finish what is in progress.');
  assert.equal(app.render().promptVisible, true);
  blocked = false;
  app.render().restart();
  await tick();
  assert.deepEqual(app.native.calls, ['reload']);
  app.unmount();
});

test('startup, manual and activity triggers cannot overlap and stale callbacks reuse a completed download', async () => {
  const app = updatesApp();
  let resolve!: (value: any) => void;
  app.native.module.checkForUpdateAsync = () => {
    app.native.calls.push('check');
    return new Promise((r) => {
      resolve = r;
    });
  };
  const first = app.render();
  await app.commit();
  first.check();
  first.engage();
  await tick();
  assert.deepEqual(app.native.calls, ['check']);
  resolve({ isAvailable: true, isRollBackToEmbedded: false });
  await tick();
  app.render();
  app.clock.now += 300_000;
  first.engage();
  await tick();
  assert.deepEqual(app.native.calls, ['check', 'download']);
  app.unmount();
});

test('backgrounding or signing out during a check does not start a download or a prompt', async () => {
  for (const changes of [{ foreground: false }, { enabled: false }, { online: false }]) {
    const app = updatesApp();
    let resolve!: (value: any) => void;
    app.native.module.checkForUpdateAsync = () =>
      new Promise((r) => {
        resolve = r;
      });
    app.render();
    await app.commit();
    app.render(changes);
    resolve({ isAvailable: true, isRollBackToEmbedded: false });
    await tick();
    assert.deepEqual(app.native.calls, []);
    assert.equal(app.render().promptVisible, false);
    app.unmount();
  }
});

test('unmount during checking or downloading cannot start another step or restart', async () => {
  for (const stage of ['check', 'download']) {
    const app = updatesApp();
    let resolve!: (value: any) => void;
    if (stage === 'check')
      app.native.module.checkForUpdateAsync = () =>
        new Promise((r) => {
          resolve = r;
        });
    else
      app.native.module.fetchUpdateAsync = () =>
        new Promise((r) => {
          resolve = r;
        });
    app.render();
    await app.commit();
    app.unmount();
    resolve(
      stage === 'check'
        ? { isAvailable: true, isRollBackToEmbedded: false }
        : { isNew: true, isRollBackToEmbedded: false, manifest: { id: 'downloaded-a' } },
    );
    await tick();
    assert.ok(!app.native.calls.includes('download'));
    assert.ok(!app.native.calls.includes('reload'));
  }
});

test('rollback uses the same downloaded-update prompt, and empty downloads remain retryable', async () => {
  const app = updatesApp();
  app.native.module.checkForUpdateAsync = async () => ({ isAvailable: false, isRollBackToEmbedded: true });
  app.native.module.fetchUpdateAsync = async () => ({ isNew: false, isRollBackToEmbedded: true });
  app.render();
  await app.commit();
  assert.equal(app.render().promptVisible, true);
  app.render().restart();
  await tick();
  assert.deepEqual(app.native.calls, ['reload']);
  app.unmount();
  const empty = updatesApp();
  empty.native.module.fetchUpdateAsync = async () => ({ isNew: false, isRollBackToEmbedded: false });
  empty.render();
  await empty.commit();
  assert.equal(empty.render().promptVisible, false);
  empty.render().check();
  await tick();
  assert.equal(empty.render().label, 'No new updates');
  empty.unmount();
});

test('unsupported runtimes, web and development builds never check, download or show a restart prompt', async () => {
  for (const extra of [
    { Platform: { OS: 'web' } },
    { __DEV__: true },
    { channel: 'merosplit-1-1-testing' },
    { channel: null },
    { runtimeVersion: null },
    { isEnabled: false },
  ]) {
    const native = updateModule();
    Object.assign(native.module, extra);
    const app = updatesApp(native, extra);
    app.render();
    await app.commit();
    app.render().check();
    app.render().restart();
    await tick();
    assert.deepEqual(native.calls, []);
    assert.equal(app.render().promptVisible, false);
    assert.equal(button(app.tree(), 'Check for update'), undefined);
    app.unmount();
  }
});

test('the footer still reports the installed binary rather than the downloaded manifest version', () => {
  const app = updatesApp(undefined, { Constants: { expoConfig: { version: '99.9', ios: { buildNumber: '999' } } } });
  app.native.state.currentlyRunning.updateId = 'embedded';
  app.native.state.isUpdatePending = true;
  app.render();
  let text = JSON.stringify(app.tree());
  assert.ok(text.includes('Version 1.2 (27)'));
  assert.ok(text.includes('Built-in version'));
  assert.ok(!text.includes('99.9'));
  assert.ok(!text.includes('Update installed'));
  app.native.state.currentlyRunning.isEmbeddedLaunch = false;
  app.render();
  assert.ok(JSON.stringify(app.tree()).includes('Update installed'));
  app.native.state.currentlyRunning.isEmergencyLaunch = true;
  app.render();
  assert.ok(JSON.stringify(app.tree()).includes('after an update problem'));
  app.unmount();
});
