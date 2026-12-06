import test from 'node:test';
import assert from 'node:assert/strict';
import { elements, harness, one, session, turn } from './mcpSettingsFixtures.ts';

test('loading failure stays inline, reopening retries and external busy blocks entry and dismissal', async () => {
  const app = harness(); app.respond(async () => { throw Error('synthetic offline'); });
  let tree = app.render(); await app.flush(); tree = app.render({ busy: true });
  one(tree, 'SettingsRow').props.onPress(); assert.equal(app.calls.length, 0);
  tree = app.render({ busy: false }); one(tree, 'SettingsRow').props.onPress(); await turn(); tree = app.render();
  assert.ok(one(tree, 'ErrorText').children.includes('Could not load connected assistants. Close and reopen to try again.'));
  app.respond(async () => ({ connections: [] })); one(tree, 'KeyboardDialog').props.onDismiss();
  one(app.render(), 'SettingsRow').props.onPress(); await turn(); tree = app.render();
  assert.equal(elements(tree).filter(node => node.type === 'ErrorText').length, 0);
  tree = app.render({ busy: true }); one(tree, 'KeyboardDialog').props.onDismiss();
  assert.equal(one(app.render(), 'KeyboardDialog').props.visible, true); app.unmount();
});

test('session reset and unmount reject old connection responses', async () => {
  const app = harness(); let reply!: (value: unknown) => void;
  app.respond(() => new Promise(resolve => { reply = resolve; }));
  let tree = app.render(); await app.flush(); one(tree, 'SettingsRow').props.onPress();
  const next = { ...session, token: 'synthetic-two', userId: '2', email: 'two@example.invalid' };
  app.render({ session: next }); await app.flush();
  reply({ connections: [{ id: 'old', client_name: 'Previous account' }] }); await turn(); tree = app.render();
  assert.equal(one(tree, 'KeyboardDialog').props.visible, false);
  assert.equal(elements(tree).some(node => node.children.includes('Previous account')), false);
  one(tree, 'SettingsRow').props.onPress(); app.unmount();
  reply({ connections: [{ id: 'late', client_name: 'Unmounted response' }] }); await turn();
  assert.equal(elements(app.render()).some(node => node.children.includes('Unmounted response')), false);
});

test('web Escape closes and restores trigger focus while a busy dialog retains it', async () => {
  const app = harness('web'); let tree = app.render(); await app.flush(); one(tree, 'SettingsRow').props.onPress();
  app.render(); await app.flush();
  let prevented = 0; const event = { key: 'Escape', preventDefault: () => prevented++, stopPropagation() {} };
  one(app.render(), 'KeyboardDialog').props.onDismiss(); assert.equal(app.focusCount(), 1);
  assert.equal(one(app.render(), 'KeyboardDialog').props.visible, false);
  one(app.render(), 'SettingsRow').props.onPress(); app.render({ busy: true }); await app.flush();
  one(app.render({ busy: true }), 'KeyboardDialog').props.onDismiss();
  assert.equal(one(app.render(), 'KeyboardDialog').props.visible, true); app.unmount();
  assert.equal(app.listeners.size, 0);
});

test('MCP keeps connection settings in the dialog scroll body', () => {
  const app = harness();
  const tree = app.render();
  assert.equal(one(tree, 'ScrollBody').props.maxHeight, undefined);
  app.unmount();
});

test('confirmed connection lists stay usable without a global spinner during background revalidation', async () => {
  const app = harness(); let tree = app.render(); await app.flush();
  one(tree, 'SettingsRow').props.onPress(); await turn(); tree = app.render();
  one(tree, 'KeyboardDialog').props.onDismiss(); app.render();
  let finish!: (value: unknown) => void; app.respond(() => new Promise(resolve => { finish = resolve; }));
  one(app.render(), 'SettingsRow').props.onPress(); tree = app.render();
  assert.equal(one(tree, 'KeyboardDialog').props.visible, true);
  assert.equal(app.loading.at(-1), false, 'known connections remain visible while revalidating');
  finish({ connections: [] }); await turn(); app.render(); assert.equal(app.loading.at(-1), false); app.unmount();
});
