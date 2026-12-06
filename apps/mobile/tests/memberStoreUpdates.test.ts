import test from 'node:test';
import assert from 'node:assert/strict';
import { button, component, tick } from './membersComponentsFixtures.ts';
import { updateModule, updatesApp } from './memberUpdateFixtures.ts';

test('background and manual checks prompt before opening a newer store release, ahead of a downloaded OTA', async () => {
  for (const os of ['ios', 'android']) {
    const calls: any[] = [],
      opened: string[] = [];
    let newer = '1.2.4:35';
    const linking = {
      async openURL(url: string) {
        assert.equal(this, linking);
        opened.push(url);
      },
    };
    const app = updatesApp(undefined, {
      Platform: { OS: os },
      Linking: linking,
      Constants: { expoConfig: { version: '99', ios: { buildNumber: '999' } } },
      checkStoreUpdate: async (...args: any[]) => {
        calls.push(args);
        return newer;
      },
    });
    app.native.state.isUpdatePending = true;
    app.native.state.downloadedUpdate = { updateId: 'pending-ota' };
    app.render({ safe: false });
    await app.commit();
    await tick();
    assert.equal(app.render().promptVisible, false);
    app.render({ safe: true });
    assert.equal(component(app.prompt(), 'KeyboardDialog').props.label, 'Update your app');
    assert.equal(calls[0][1], os);
    assert.equal(calls[0][2], '27', 'read installed native metadata, not the OTA manifest');
    assert.equal(calls[0][3], '1.2', 'read the installed native version, not the OTA manifest');
    assert.deepEqual(opened, []);
    assert.deepEqual(app.native.calls, []);

    app.render().later();
    app.clock.now += 300_000;
    app.render().engage();
    await tick();
    assert.equal(app.render().promptVisible, false, 'Later suppresses the same release');
    newer = '1.2.5:35';
    app.clock.now += 300_000;
    app.render().engage();
    await tick();
    assert.equal(app.render().promptVisible, true, 'a new version reusing the build number can prompt again');
    app.render().later();
    app.render().check();
    await tick();
    const update = app.render(),
      store = os === 'ios' ? 'App Store' : 'Google Play';
    assert.equal(update.label, 'Update available');
    assert.equal(update.promptVisible, true);
    assert.deepEqual(opened, []);
    button(app.prompt(), `Open ${store}`).props.onPress();
    await tick();
    assert.deepEqual(opened, [
      os === 'ios' ? 'itms-apps://itunes.apple.com/app/id6823916128' : 'market://details?id=com.omshejul.splitdumb',
    ]);
    assert.equal(app.render().promptVisible, false);
    assert.equal(button(app.tree(), update.label).props.icon, 'external');
    app.unmount();
  }
});

test('the first manual check shows a dialog and only its store button opens the external app', async () => {
  for (const platform of ['ios', 'android']) {
    const opened: string[] = [];
    const app = updatesApp(undefined, {
      Platform: { OS: platform },
      checkStoreUpdate: async () => '33',
      Linking: {
        async openURL(url: string) {
          opened.push(url);
        },
      },
    });
    const state = app.render();
    assert.equal(state.storeAvailable, false);
    state.check();
    await tick();
    assert.deepEqual(opened, []);
    assert.equal(app.render().promptVisible, true);
    button(app.prompt(), platform === 'ios' ? 'Open App Store' : 'Open Google Play').props.onPress();
    await tick();
    assert.deepEqual(opened, [
      platform === 'ios' ? 'itms-apps://itunes.apple.com/app/id6823916128' : 'market://details?id=com.omshejul.splitdumb',
    ]);
    assert.equal(app.render().promptVisible, false);
    app.unmount();
  }
});

test('the store action falls back to HTTPS and keeps failed handoffs retryable inside the dialog', async () => {
  let failAll = false;
  const opened: string[] = [];
  const app = updatesApp(undefined, {
    Platform: { OS: 'ios' },
    checkStoreUpdate: async () => '33',
    Linking: {
      async openURL(url: string) {
        opened.push(url);
        if (!url.startsWith('https:') || failAll) throw Error('private failure');
      },
    },
  });
  app.render();
  await app.commit();
  await tick();
  app.render().openStore();
  await tick();
  assert.equal(opened.length, 2);
  assert.equal(app.render().error, '');
  failAll = true;
  app.render().check();
  await tick();
  app.render().openStore();
  await tick();
  const update = app.render();
  assert.equal(update.error, "Couldn't open the store. Try again.");
  assert.equal(update.promptVisible, true);
  assert.equal(button(app.prompt(), 'Open App Store').props.disabled, false);
  app.unmount();
});

test('a failed store lookup cannot report No new updates but still permits a compatible OTA', async () => {
 for(const available of [false,true]) {
  const native=updateModule();native.module.checkForUpdateAsync=async()=>({isAvailable:available,isRollBackToEmbedded:false});
  const app=updatesApp(native,{checkStoreUpdate:async()=>{throw Error('private lookup failure');}});
  app.render();await app.commit();
  if(available){app.native.state.isUpdatePending=false;}
  app.render().check();await tick();
  if(available)assert.equal(app.render().promptVisible,true);
  else{assert.equal(app.render().none,false);assert.equal(app.render().error,"Couldn't check for updates. Try again.");}
  app.unmount();
 }
});

test('a late store check never opens an external app after background, sign-out or unmount', async () => {
 for(const change of ['background','signout','unmount']) {
  let resolve!:(value:string)=>void,opened=0;
  const app=updatesApp(undefined,{checkStoreUpdate:()=>new Promise<string>(done=>{resolve=done;}),Linking:{openURL:async()=>{opened++;}}});
  app.native.state.isUpdatePending=true;app.render();await app.commit();
  if(change==='unmount')app.unmount();else app.render(change==='background'?{foreground:false}:{enabled:false});
  resolve('33');await tick();assert.equal(opened,0);
  if(change!=='unmount')assert.equal(app.render().promptVisible,false);
  app.unmount();
 }
});
