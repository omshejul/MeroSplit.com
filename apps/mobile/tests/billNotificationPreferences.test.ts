import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes } from './billSimplificationFixtures.ts';
import { notificationPanel } from './billSettingsFixtures.ts';

const notificationToggle = (tree: any, label: string) => nodes(tree).find(node => node.type === 'NotificationSwitch' && node.props.label === label)!;

test('notification dialog removes the master and summary follows each independent local choice', () => {
  const panel = notificationPanel({ expense_updates: true, email_reminders: true }),
    { app, props } = panel;
  for (const [push, email, summary] of [
    [true, true, 'Push and email'],
    [true, false, 'Push'],
    [false, true, 'Email'],
    [false, false, 'Off'],
  ] as const) {
    props.push.state.configured = push;
    props.channels.state.value.email_notifications = email;
    const tree = app.render(props);
    assert.equal(nodes(tree).find((n) => n.type === 'SettingsRow' && n.props.label === 'Notifications')!.props.value, summary);
    assert.equal(notificationToggle(tree, 'Notifications'), undefined);
    assert.equal(nodes(tree).filter((n) => n.type === 'PushSettings').length, 1);
    assert.equal(notificationToggle(tree, 'Email notifications').props.checked, email);
  }
  app.unmount();
});

test('Email toggles immediately and remains responsive with pending sync, without changing Push', async () => {
  const panel = notificationPanel({ expense_updates: true, email_reminders: false }),
    { app, props } = panel;
  notificationToggle(app.render(props), 'Email notifications').props.onChange(true);
  assert.equal(notificationToggle(app.render(props), 'Email notifications').props.checked, true);
  assert.equal(notificationToggle(app.render(props), 'Email notifications').props.disabled, false);
  props.channels.state.error = 'Saved on this device. Will sync when connected.';
  let tree = app.render(props);
  assert.equal(notificationToggle(tree, 'Email notifications').props.checked, true);
  assert.ok(nodes(tree).some((n) => n.type === 'Button' && n.props.title === 'Retry sync'));
  notificationToggle(tree, 'Email notifications').props.onChange(false);
  tree = app.render(props);
  assert.equal(notificationToggle(tree, 'Email notifications').props.checked, false);
  assert.deepEqual(panel.changes, [{ email_notifications: true }, { email_notifications: false }]);
  assert.equal(props.push.state.configured, true);
  assert.deepEqual(panel.busy, []);
  app.unmount();
});

test('unknown preferences show loading or explicit failure rather than a fabricated Off summary', () => {
  const panel = notificationPanel(null),
    { app, props } = panel;
  let tree = app.render(props);
  assert.equal(nodes(tree).find((n) => n.type === 'SettingsRow')!.props.value, undefined);
  assert.equal(notificationToggle(tree, 'Email notifications'), undefined);
  props.channels.state.error = 'Could not load notification settings. Try again.';
  tree = app.render(props);
  assert.ok(nodes(tree).some((n) => n.type === 'ErrorText'));
  app.unmount();
});

test('Push UI uses the durable local choice through saving and network failure, and keeps permission feedback distinct', async () => {
  const push: any = {
    state: {
      ready: true,
      configured: false,
      enabled: false,
      working: true,
      pending: false,
      saving: false,
      permission: 'granted',
      error: '',
    },
    enable: () => {
      push.state.configured = true;
      push.state.pending = true;
      return new Promise(() => {});
    },
    disable: () => {
      push.state.configured = false;
      return Promise.resolve();
    },
    refresh: async () => {},
  };
  const app = harness('src/PushSettings.tsx', 'PushSettings', {
    Notifications: { setNotificationHandler() {} },
    Linking: { openSettings: async () => {} },
  });
  const props = { push, busy: false };
  notificationToggle(app.render(props), 'Push notifications').props.onChange(true);
  let tree = app.render(props);
  assert.equal(notificationToggle(tree, 'Push notifications').props.checked, true);
  assert.equal(notificationToggle(tree, 'Push notifications').props.disabled, false);
  push.state.error = 'Offline';
  tree = app.render(props);
  assert.equal(notificationToggle(tree, 'Push notifications').props.checked, true);
  notificationToggle(tree, 'Push notifications').props.onChange(false);
  assert.equal(notificationToggle(app.render(props), 'Push notifications').props.checked, false);
  push.state.permission = 'denied';
  push.state.configured = true;
  tree = app.render(props);
  assert.equal(notificationToggle(tree, 'Push notifications').props.disabled, false);
  const status = harness('src/PushSettings.tsx', 'PushStatus', {
    Notifications: { setNotificationHandler() {} },
    Linking: { openSettings: async () => {} },
  }).render(props);
  assert.ok(find(status, 'title', 'Open phone settings'));
  app.unmount();
});
