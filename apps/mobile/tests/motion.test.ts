import test from 'node:test';
import assert from 'node:assert/strict';
import { hooks, production } from './motionFixtures.ts';

const tick = () => new Promise<void>(done => setImmediate(done));

function preferenceHarness(initialState = 'active') {
  const pending: { resolve: (value: boolean) => void; reject: (error: Error) => void }[] = [];
  const changes: { enabled: boolean; active: boolean }[] = [];
  let preference!: (value: boolean) => void,
    visibility!: (value: string) => void,
    removed = 0;
  const api = production({
    AccessibilityInfo: {
      isReduceMotionEnabled: () => new Promise<boolean>((resolve, reject) => pending.push({ resolve, reject })),
      addEventListener: (_name: string, listener: typeof preference) => {
        preference = listener;
        return { remove: () => removed++ };
      },
    },
    AppState: {
      currentState: initialState,
      addEventListener: (_name: string, listener: typeof visibility) => {
        visibility = listener;
        return { remove: () => removed++ };
      },
    },
  });
  const stop = api.observeMotionPreference((value: (typeof changes)[number]) => changes.push(value));
  return {
    pending,
    changes,
    stop,
    preference: (value: boolean) => preference(value),
    visibility: (value: string) => visibility(value),
    removed: () => removed,
  };
}

test('motion starts disabled, reads the OS preference and responds to live changes', async () => {
  const h = preferenceHarness();
  assert.deepEqual(h.changes, [{ enabled: false, active: true }]);
  h.pending[0].resolve(false); await tick(); assert.equal(h.changes.at(-1)?.enabled, true);
  h.preference(true); assert.equal(h.changes.at(-1)?.enabled, false);
  h.preference(false); assert.equal(h.changes.at(-1)?.enabled, true);
  h.stop(); assert.equal(h.removed(), 2);
});

test('a late initial read cannot undo a newer live reduced-motion choice', async () => {
  const h = preferenceHarness(); h.preference(true);
  const count = h.changes.length; h.pending[0].resolve(false); await tick();
  assert.equal(h.changes.length, count); assert.equal(h.changes.at(-1)?.enabled, false); h.stop();
});

test('background disables motion; foreground rechecks before enabling and ignores stale reads', async () => {
  const h = preferenceHarness(); h.pending[0].resolve(false); await tick();
  h.visibility('background'); assert.deepEqual(h.changes.at(-1), { enabled: false, active: false });
  h.visibility('active'); assert.equal(h.changes.at(-1)?.enabled, false);
  h.visibility('background'); h.visibility('active');
  h.pending[1].resolve(false); await tick(); assert.equal(h.changes.at(-1)?.enabled, false);
  h.pending[2].resolve(true); await tick(); assert.equal(h.changes.at(-1)?.enabled, false);
  h.preference(false); assert.equal(h.changes.at(-1)?.enabled, true); h.stop();
});

test('unknown/inactive startup and failed preference reads keep motion off', async () => {
  for (const state of ['unknown', 'background', 'inactive']) {
    const h = preferenceHarness(state); h.pending[0].resolve(false); await tick();
    assert.equal(h.changes.at(-1)?.enabled, false); h.stop();
  }
  const h = preferenceHarness(); h.pending[0].reject(Error('unavailable')); await tick();
  assert.equal(h.changes.at(-1)?.enabled, false); h.stop();
});

test('unmount removes both subscriptions and ignores pending reads and already-delivered events', async () => {
  const h = preferenceHarness(); const count = h.changes.length; h.stop();
  h.pending[0].resolve(false); h.preference(false); h.visibility('active'); await tick();
  assert.equal(h.changes.length, count); assert.equal(h.removed(), 2);
});

test('the shared transition starts settled, retargets rapid input and never replays on rerender or resume', () => {
  const react = hooks(),
    animations: any[] = [];
  class Value {
    current: number;
    running: any;
    stops = 0;
    constructor(value: number) {
      this.current = value;
    }
    stopAnimation() {
      this.stops++;
      if (this.running) this.running.cancelled = true;
      this.running = null;
    }
    setValue(value: number) {
      this.current = value;
    }
  }
  const api = production({
    React: react.React,
    Platform: { OS: 'ios' },
    Animated: {
      Value,
      timing(value: Value, options: any) {
        const animation = {
          target: options.toValue,
          from: value.current,
          cancelled: false,
          start() {
            value.running = animation;
          },
          finish() {
            if (!animation.cancelled) value.current = animation.target;
          },
        };
        animations.push(animation);
        return animation;
      },
    },
    Easing: { out: (value: unknown) => value, cubic: 'cubic' },
  });
  const render = (target: number, enabled = true) => react.render(() => api.useMotionValue(target, enabled)) as Value;
  const value = render(1);
  assert.equal(value.current, 1);
  assert.equal(animations.length, 0);
  assert.equal(render(0), value);
  value.current = 0.6;
  render(1);
  assert.equal(animations[0].cancelled, true);
  assert.equal(animations[1].from, 0.6);
  render(1);
  assert.equal(animations.length, 2, 'equal-target data/parent renders do not replay');
  render(1, false);
  assert.equal(animations[1].cancelled, true);
  assert.equal(value.current, 1);
  animations[0].finish();
  animations[1].finish();
  assert.equal(value.current, 1, 'old completions cannot replace the final state');
  render(1, true);
  assert.equal(animations.length, 2, 'reenabling/resuming does not replay');
  render(0, false);
  assert.equal(value.current, 0);
  assert.equal(animations.length, 2);
  render(1);
  react.unmount();
  assert.equal(animations.at(-1).cancelled, true);
});
