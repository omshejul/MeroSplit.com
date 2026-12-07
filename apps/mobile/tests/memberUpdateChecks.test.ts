import test from 'node:test';
import assert from 'node:assert/strict';
import { restartForUpdate } from '../src/appUpdate.ts';
import { button, component, tick } from './membersComponentsFixtures.ts';
import { updateModule, updatesApp } from './memberUpdateFixtures.ts';

test('automatic launch checks and downloads, then asks once before a safe restart', async () => {
  const app = updatesApp(),
    lock = { current: false };
  let flushed = 0;
  app.render({
    onRestart: (reload: () => Promise<void>) =>
      restartForUpdate({
        lock,
        safe: () => true,
        flushWrites: async () => {
          flushed++;
        },
        reload,
      }),
  });
  await app.commit();
  let update = app.render();
  assert.deepEqual(app.native.calls, ['check', 'download']);
  assert.equal(update.promptVisible, true);
  const prompt = component(app.prompt(), 'KeyboardDialog');
  assert.equal(prompt.props.visible, true);
  assert.equal(prompt.props.blocksAppRestart, false);
  assert.equal(prompt.props.placement, 'bottom');
  assert.ok(JSON.stringify(app.prompt()).includes('MeroSplit will reopen with the update.'));
  assert.equal(component(app.prompt(), 'CancelDialogActions').props.onCancel, update.later);
  button(app.prompt(), 'Restart now').props.onPress();
  const closing = component(app.prompt(), 'KeyboardDialog');
  assert.equal(closing.props.visible, false);
  assert.equal(flushed, 0);
  closing.props.onDismissed();
  await tick();
  update = app.render();
  assert.equal(flushed, 1);
  assert.deepEqual(app.native.calls, ['check', 'download', 'reload']);
  assert.equal(update.label, 'Restarting…');
  assert.equal(button(app.prompt(), 'Restarting…').props.disabled, true);
  assert.equal(lock.current, true);
  app.unmount();
});

test('Later suppresses the same update across activity and foreground changes, and the footer can reopen it', async () => {
  const app = updatesApp();
  app.render();
  await app.commit();
  let update = app.render();
  update.later();
  assert.equal(app.render().promptVisible, false);
  app.clock.now += 600_000;
  app.render().engage();
  app.render({ foreground: false });
  await app.commit();
  app.render({ foreground: true });
  await app.commit();
  assert.equal(app.render().promptVisible, false);
  assert.deepEqual(app.native.calls, ['check', 'download']);
  app.render().check();
  await tick();
  assert.equal(app.render().promptVisible, true);
  assert.deepEqual(app.native.calls, ['check', 'download']);
  app.render().later();
  app.native.state.isUpdatePending = true;
  app.native.state.downloadedUpdate = { updateId: 'downloaded-a' };
  assert.equal(app.render().promptVisible, false);
  app.native.state.downloadedUpdate = { updateId: 'downloaded-b' };
  assert.equal(app.render().promptVisible, true);
  app.unmount();
});

test('checks run on resume and activity after five minutes, while manual checks bypass the cooldown', async () => {
  const native = updateModule();
  native.module.checkForUpdateAsync = async () => {
    native.calls.push('check');
    return { isAvailable: false, isRollBackToEmbedded: false };
  };
  const app = updatesApp(native);
  const firstEngage = app.render().engage;
  await app.commit();
  assert.deepEqual(native.calls, ['check']);
  for (let i = 0; i < 20; i++) firstEngage();
  await tick();
  assert.deepEqual(native.calls, ['check']);
  app.clock.now += 299_999;
  app.render({ foreground: false });
  await app.commit();
  app.render({ foreground: true });
  await app.commit();
  assert.deepEqual(native.calls, ['check']);
  app.clock.now++;
  firstEngage();
  await tick();
  assert.deepEqual(native.calls, ['check', 'check']);
  app.render().check();
  await tick();
  assert.deepEqual(native.calls, ['check', 'check', 'check']);
  app.clock.now += 300_000;
  app.render({ foreground: false });
  await app.commit();
  app.render({ foreground: true });
  await app.commit();
  assert.equal(native.calls.length, 4);
  app.unmount();
});

test('native startup work and a recent native check are reused rather than duplicated', async () => {
  const app = updatesApp();
  app.native.state.isStartupProcedureRunning = true;
  app.render();
  await app.commit();
  assert.deepEqual(app.native.calls, []);
  app.native.state.isStartupProcedureRunning = false;
  app.native.state.lastCheckForUpdateTimeSinceRestart = { getTime: () => app.clock.now };
  app.render();
  await app.commit();
  assert.deepEqual(app.native.calls, []);
  app.native.state.isUpdateAvailable = true;
  app.render();
  await app.commit();
  assert.deepEqual(app.native.calls, ['download']);
  assert.equal(app.render().promptVisible, true);
  app.unmount();
});

test('automatic failures stay quiet, respect cooldown and connectivity, and manual failures stay inline', async () => {
  const app = updatesApp();
  app.native.module.checkForUpdateAsync = async () => {
    app.native.calls.push('check');
    throw Error('private-provider');
  };
  app.render({ online: false });
  await app.commit();
  assert.deepEqual(app.native.calls, []);
  assert.equal(app.render().error, '');
  app.render({ online: true });
  await app.commit();
  assert.deepEqual(app.native.calls, ['check']);
  assert.equal(app.render().error, '');
  app.render().engage();
  await tick();
  assert.equal(app.native.calls.length, 1);
  app.render().check();
  await tick();
  assert.equal(app.render().error, "Couldn't check for updates. Try again.");
  assert.ok(!JSON.stringify(app.tree()).includes('private-provider'));
  app.render({ online: false }).check();
  await tick();
  assert.equal(app.render().error, 'Connect to the internet and try again.');
  app.clock.now += 300_000;
  app.render({ online: true });
  await app.commit();
  assert.equal(app.native.calls.length, 3);
  assert.equal(app.render().error, '');
  app.unmount();
});

test('only manual no-update checks show a brief result, then reset', async () => {
  const app = updatesApp();
  app.native.module.checkForUpdateAsync = async () => ({ isAvailable: false, isRollBackToEmbedded: false });
  app.render();
  await app.commit();
  assert.equal(app.render().label, 'Check for update');
  app.render().check();
  await tick();
  let update = app.render();
  await app.commit();
  assert.equal(update.label, 'No new updates');
  assert.equal(button(app.tree(), 'No new updates').props.icon, 'check');
  assert.equal(update.promptVisible, false);
  app.timer();
  assert.equal(app.render().label, 'Check for update');
  app.unmount();
});

test('download progress stays in the footer and completion never restarts without consent', async () => {
  const app = updatesApp();
  let checked!: (value: any) => void, downloaded!: (value: any) => void;
  app.native.module.checkForUpdateAsync = () =>
    new Promise((resolve) => {
      checked = resolve;
    });
  app.native.module.fetchUpdateAsync = () =>
    new Promise((resolve) => {
      downloaded = resolve;
    });
  app.render();
  await app.commit();
  assert.equal(app.render().label, 'Checking…');
  assert.equal(app.render().promptVisible, false);
  checked({ isAvailable: true, isRollBackToEmbedded: false });
  await tick();
  assert.equal(app.render().label, 'Downloading…');
  app.native.state.isDownloading = true;
  for (const [value, label] of [
    [0, 'Downloading 0%'],
    [0.42, 'Downloading 42%'],
    [1, 'Downloading 100%'],
    [Infinity, 'Downloading…'],
  ] as const) {
    app.native.state.downloadProgress = value;
    app.render();
    const action = button(app.tree(), label);
    assert.equal(action.props.disabled, true);
    assert.equal(action.props.accessibilityState.busy, true);
    assert.equal(action.props.icon({ color: 'white' }).children[0].type, 'LoadingSpinner');
  }
  app.native.state.isDownloading = false;
  downloaded({ isNew: true, isRollBackToEmbedded: false, manifest: { id: 'downloaded-a' } });
  await tick();
  assert.equal(app.render().promptVisible, true);
  assert.ok(!app.native.calls.includes('reload'));
  app.unmount();
});
