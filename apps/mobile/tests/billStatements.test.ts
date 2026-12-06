import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, tick } from './billSimplificationFixtures.ts';
import { statementPanel } from './billSettingsFixtures.ts';

test('uncertain statement send retries the same command and blocks double taps', async () => {
  const panel = statementPanel(), { app, props } = panel;
  app.render(props); app.commit(); await tick(); let tree = app.render(props);
  panel.fail(true); const send = find(tree, 'title', 'Email statement now'); send.props.onPress(); send.props.onPress();
  await tick(); assert.equal(panel.writes.length, 1); tree = app.render(props);
  assert.equal(panel.feedback.at(-1), 'Unknown response. Try again.');
  panel.fail(false); find(tree, 'title', 'Email statement now').props.onPress(); await tick();
  assert.equal(panel.writes.length, 2); assert.deepEqual(panel.writes[0], panel.writes[1]);
  assert.deepEqual(panel.busy, []);
  app.unmount();
});

test('statement feedback uses plain language for scheduled, sent and failed email', () => {
  const app = harness('src/BalanceStatements.tsx', 'statementMessage');
  assert.match(app.render({ state: 'pending', error: '' }), /will be emailed/);
  assert.match(app.render({ state: 'accepted', error: '' }), /has been emailed/);
  assert.match(app.render({ state: 'failed', error: 'too_big' }), /too large/);
  assert.match(app.render({ state: 'held', error: 'delivery_unknown' }), /Check your inbox/);
});

test('statement polling stops when hidden/unmounted and makes no native background requests', async () => {
  const panel = statementPanel(), { app, props } = panel;
  app.render(props); app.commit(); await tick(); let tree = app.render(props);
  find(tree, 'title', 'Email statement now').props.onPress(); await tick(); tree = app.render(props); app.commit();
  assert.equal(find(tree, 'title', 'Email statement now').props.disabled, true);
  assert.equal(panel.timers.size, 1);
  app.env.AppState.currentState = 'background'; const reads = panel.reads();
  panel.timers.forEach(fn => fn()); await tick(); assert.equal(panel.reads(), reads);
  app.env.AppState.currentState = 'active'; panel.timers.forEach(fn => fn()); await tick(); assert.ok(panel.reads() > reads);
  app.env.Platform.OS = 'web'; app.env.document = { visibilityState: 'hidden' }; const webReads = panel.reads();
  panel.timers.forEach(fn => fn()); await tick(); assert.equal(panel.reads(), webReads);
  app.render({ ...props, visible: false }); app.commit(); assert.equal(panel.timers.size, 0);
  app.unmount(); assert.equal(panel.timers.size, 0);
});
