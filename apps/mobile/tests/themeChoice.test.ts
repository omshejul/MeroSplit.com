import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultColorFamily, isColorFamily } from '../src/theme.ts';
import { tick, deferred, source } from './themeChoiceTestHelpers.ts';

function hooks() {
  let cursor = 0;
  const states: any[] = [], effects: (() => void)[] = [], cleanups: (() => void)[] = [];
  return {
    reset: () => { cursor = 0; },
    commit: () => { effects.splice(0).forEach(fn => { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); }); },
    unmount: () => cleanups.forEach(fn => fn()),
    env: {
      useState: (initial: any) => {
        const id = cursor++;
        if (!(id in states)) states[id] = initial;
        return [states[id], (value: any) => { states[id] = typeof value === 'function' ? value(states[id]) : value; }];
      },
      useRef: (initial: any) => { const id = cursor++; return states[id] ??= { current: initial }; },
      useEffect: (fn: () => any) => { const id = cursor++; if (!(id in states)) { states[id] = true; effects.push(fn); } },
      useCallback: (fn: any) => { const id = cursor++; return states[id] ??= fn; },
    },
  };
}

function savedChoice<T>(initial: T, read: () => Promise<T>, write: (value: T) => Promise<void>) {
  const h = hooks(), applied: T[] = [];
  const useSavedChoice = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${source('src/savedChoice.ts')};return useSavedChoice;}`,
  )(withSharedUI(h.env));
  const render = () => { h.reset(); return useSavedChoice(initial, read, write, (value: T) => applied.push(value)) as [T, (value: T) => Promise<void>]; };
  render();
  h.commit();
  return { render, applied, unmount: h.unmount };
}

test('saved color loads after startup, and a choice made before the read finishes wins', async () => {
  const late = deferred<string>(), writes: string[] = [];
  const app = savedChoice('basic', () => late.promise, async value => { writes.push(value); });
  assert.equal(app.render()[0], 'basic', 'old installs start on Basic until storage answers');
  await app.render()[1]('rose'); late.resolve('cove'); await tick();
  assert.equal(app.render()[0], 'rose'); assert.deepEqual(writes, ['rose']); assert.deepEqual(app.applied, ['rose']);
  const ordinary = savedChoice('basic', async () => 'orchid', async () => {}); await tick();
  assert.equal(ordinary.render()[0], 'orchid');
});

test('writes stay ordered, the newest choice is shown, a failed write keeps the shown value and stops a late read', async () => {
  const first = deferred<void>(), order: string[] = [], read = deferred<string>();
  let fail = false;
  const app = savedChoice(
    'basic',
    () => read.promise,
    async (value) => {
      order.push(`start ${value}`);
      if (value === 'cove') await first.promise;
      if (fail) throw new Error('Storage unavailable');
      order.push(`done ${value}`);
    },
  );
  const change = app.render()[1];
  const older = change('cove'), newer = change('orchid');
  await tick();
  assert.deepEqual(order, ['start cove'], 'second write waits for the first');
  first.resolve();
  await older;
  await newer;
  assert.deepEqual(order, ['start cove', 'done cove', 'start orchid', 'done orchid']);
  assert.equal(app.render()[0], 'orchid');
  assert.deepEqual(app.applied, ['orchid']);
  fail = true;
  await assert.rejects(change('rose'), /Storage unavailable/);
  read.resolve('cove');
  await tick();
  assert.equal(app.render()[0], 'orchid');
  const unmounted = deferred<string>(), gone = savedChoice('basic', () => unmounted.promise, async () => {});
  gone.unmount();
  unmounted.resolve('rose');
  await tick();
  assert.equal(gone.render()[0], 'basic');
});

function storage(file: string, names: string[], env: Record<string, any>) {
  return new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${source(file, names)};return { ${names.join(', ')} };}`)(
    withSharedUI({ defaultColorFamily, isColorFamily, ...env }),
  );
}

test('native and browser keep color separate from the saved System, Light or Dark choice and recover unknown values', async () => {
  const secure = new Map<string, string>([['splitdumb.appearance', 'dark']]);
  const native = storage('src/native.ts', ['COLOR_FAMILY_KEY', 'savedColorFamily', 'saveColorFamily'], {
    SecureStore: {
      getItemAsync: async (key: string) => secure.get(key) ?? null,
      setItemAsync: async (key: string, value: string) => { secure.set(key, value); },
    },
  });
  assert.equal(await native.savedColorFamily(), 'orchid');
  await native.saveColorFamily('obsidian');
  assert.equal(await native.savedColorFamily(), 'obsidian');
  assert.equal(secure.get('splitdumb.appearance'), 'dark');
  secure.set('splitdumb.appearance', 'light');
  await native.saveColorFamily('obsidian');
  assert.equal(secure.get('splitdumb.appearance'), 'light', 'Obsidian never rewrites the saved mode');
  secure.set('splitdumb.appearance', 'dark');
  await native.saveColorFamily('cove');
  assert.equal(await native.savedColorFamily(), 'cove');
  assert.equal(secure.get('splitdumb.appearance'), 'dark');
  assert.equal(secure.get('splitdumb.colorFamily'), 'cove');
  await assert.rejects(native.saveColorFamily('ember'), /Choose a color/);
  assert.equal(secure.get('splitdumb.colorFamily'), 'cove');
  secure.set('splitdumb.colorFamily', 'corrupt');
  assert.equal(await native.savedColorFamily(), 'orchid');
  const local = new Map<string, string>([['merosplit.web.appearance', 'light']]);
  let blocked = false;
  const web = storage('src/native.web.ts', ['COLOR_FAMILY_KEY', 'readPreference', 'writePreference', 'savedColorFamily', 'saveColorFamily'], {
    localStorage: {
      getItem: (key: string) => { if (blocked) throw new Error('blocked'); return local.get(key) ?? null; },
      setItem: (key: string, value: string) => { if (blocked) throw new Error('blocked'); local.set(key, value); },
      removeItem: (key: string) => local.delete(key),
    },
  });
  assert.equal(await web.savedColorFamily(), 'orchid');
  await web.saveColorFamily('obsidian');
  assert.equal(await web.savedColorFamily(), 'obsidian');
  assert.equal(local.get('merosplit.web.appearance'), 'light');
  await web.saveColorFamily('rose');
  assert.equal(await web.savedColorFamily(), 'rose');
  assert.equal(local.get('merosplit.web.appearance'), 'light');
  blocked = true;
  assert.equal(await web.savedColorFamily(), 'orchid', 'blocked site storage still opens on Orchid');
  await web.saveColorFamily('orchid');
});
