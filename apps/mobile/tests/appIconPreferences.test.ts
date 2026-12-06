import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appIconFromNative,
  appIconLabel,
  appIcons,
  isAppIconChoice,
  markPaths,
  markTransform,
  nativeIconName,
  resolveAppIcon,
  themeAppIcon,
} from '../src/appIcons.ts';
import { source, tick } from './appIconsFixtures.ts';

const load = (file: string, names: string[], env: Record<string, any>) =>
  new Function('env', `with(env){${source(file, names.length ? names : undefined)};return { ${names.join(', ')} };}`)(env);

test('a saved icon choice survives restarts, defaults to Match color and rejects unknown values', async () => {
  const secure = new Map<string, string>();
  const native = load('src/native.ts', ['APP_ICON_KEY', 'savedAppIcon', 'saveAppIcon'], {
    isAppIconChoice,
    SecureStore: {
      getItemAsync: async (key: string) => secure.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => {
        secure.set(key, value);
      },
    },
  });
  assert.equal(await native.savedAppIcon(), 'match');
  await native.saveAppIcon('peacock');
  assert.equal(await native.savedAppIcon(), 'peacock');
  assert.equal(secure.get('splitdumb.appIcon'), 'peacock');
  await assert.rejects(native.saveAppIcon('ember'), /Choose an app icon/);
  assert.equal(secure.get('splitdumb.appIcon'), 'peacock');
  secure.set('splitdumb.appIcon', 'corrupt');
  assert.equal(await native.savedAppIcon(), 'match');
  const web = load('src/native.web.ts', ['savedAppIcon', 'saveAppIcon'], {});
  await web.saveAppIcon('rose');
  assert.equal(await web.savedAppIcon(), 'match', 'browsers have no app icon');
});

function bridge(os: string, module: any, saved = 'match') {
  return new Function('env', `with(env){${source('src/appIcon.ts')};return { availableAppIcons, shownAppIcon, applyAppIcon, syncAppIcon };}`)({
    Platform: { OS: os }, requireOptionalNativeModule: (name: string) => { assert.equal(name, 'MeroSplitAppIcon'); return module; },
    appIconFromNative, appIcons, nativeIconName, resolveAppIcon, savedAppIcon: async () => saved,
  });
}

function fakeNative(available: string[], shown: string | null = null) {
  const calls: (string | null)[] = [];
  let current = shown;
  return { calls, get current() { return current; }, module: {
    getAvailableIcons: async () => available,
    getIconName: async () => current,
    setIconName: async (name: string | null) => { calls.push(name); await tick(); current = name; },
  } };
}

test('the native bridge lists only icons in this build, changes the icon only when it differs, and queues changes', async () => {
  const all = appIcons.slice(1).map(icon => nativeIconName(icon.id)!);
  const ios = fakeNative(['AppIconCove', 'AppIconRose']), app = bridge('ios', ios.module);
  assert.deepEqual(await app.availableAppIcons(), ['default', 'cove', 'rose'], 'an older build without newer icons hides them');
  assert.equal(await app.shownAppIcon(), 'default');
  await app.applyAppIcon('match', 'basic'); assert.deepEqual(ios.calls, [], 'already showing the primary icon: no alert');
  await app.applyAppIcon('match', 'cove'); assert.deepEqual(ios.calls, ['AppIconCove']);
  await app.applyAppIcon('cove', 'rose'); assert.deepEqual(ios.calls, ['AppIconCove'], 'a picked icon that is already shown is left alone');
  await Promise.all([app.applyAppIcon('rose', 'basic'), app.applyAppIcon('default', 'basic')]);
  assert.deepEqual(ios.calls, ['AppIconCove', 'AppIconRose', null], 'changes run one at a time in order'); assert.equal(ios.current, null);

  const none = fakeNative([]), unsupported = bridge('ios', none.module);
  assert.deepEqual(await unsupported.availableAppIcons(), [], 'no alternates or no device support hides the row');
  await unsupported.syncAppIcon('rose'); assert.deepEqual(none.calls, []);
  for (const os of ['android', 'web']) {
    const other = bridge(os, fakeNative(all).module);
    assert.deepEqual(await other.availableAppIcons(), []); assert.equal(await other.shownAppIcon(), null);
    await other.applyAppIcon('rose', 'rose'); await other.syncAppIcon('rose');
  }
  const missing = bridge('ios', null);
  assert.deepEqual(await missing.availableAppIcons(), [], 'builds made before the module shipped');
});

test('closing Appearance moves a Match color icon to the new color but never overrides a picked icon', async () => {
  const all = appIcons.slice(1).map(icon => nativeIconName(icon.id)!);
  const matching = fakeNative(all), follow = bridge('ios', matching.module, 'match');
  await follow.syncAppIcon('orchid'); await follow.syncAppIcon('obsidian'); await follow.syncAppIcon('basic');
  assert.deepEqual(matching.calls, ['AppIconOrchid', 'AppIconObsidian', null]);
  const picked = fakeNative(all, 'AppIconCobalt'), fixed = bridge('ios', picked.module, 'cobalt');
  await fixed.syncAppIcon('rose'); assert.deepEqual(picked.calls, []); assert.equal(picked.current, 'AppIconCobalt');
});
