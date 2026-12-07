import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderSignInError } from '../src/googleSignIn.ts';
import { load, a, b, response, tick, harness, appConnect } from './providerConnectionsTestHelpers.ts';

test('actual App methods Back returns to Account and restores its settings-row focus', () => {
  let home = false, focus = 0;
  const back = appConnect(
    {
      screen: 'signInMethods',
      session: a,
      navigation: { back() { home = true; } },
      methodsRow: { current: { focus() { focus++; } } },
      requestAnimationFrame: (action: () => void) => action(),
    },
    'back',
  );
  back();
  assert.equal(home, true);
  assert.equal(focus, 1);
});

test('auto-link updates optimistically, rolls back failures and blocks duplicate writes', async () => {
  const h = harness(); try {
    h.render(a); h.calls[0].resolve(response(['google'])); await tick();
    const saving = h.render(a).setAutoLink(false);
    await h.render(a).setAutoLink(true);
    assert.equal(h.calls.length, 2); assert.equal(h.calls[1].path, '/me/sign-in-methods/preferences');
    assert.deepEqual(h.calls[1].body, { auto_link: false });
    assert.equal(h.render(a).working, true); assert.equal(h.render(a).connected.autoLink, false);
    h.calls[1].reject(Error('Could not save')); await saving;
    assert.equal(h.render(a).connected.autoLink, true); assert.equal(h.render(a).error, 'Could not save');
    const retry = h.render(a).setAutoLink(false); h.calls[2].resolve(response(['google'], false)); await retry;
    assert.equal(h.render(a).connected.autoLink, false); assert.equal(h.render(a).working, false);
  } finally { h.close(); }
});

test('disconnect removes only the selected identity and a late old-account write cannot replace the new account', async () => {
  const h = harness(); try {
    h.render(a); h.calls[0].resolve(response(['google', 'apple'])); await tick();
    const removing = h.render(a).disconnect('1');
    assert.equal(h.calls[1].method, 'DELETE'); assert.equal(h.calls[1].path, '/me/sign-in-methods/1');
    h.calls[1].resolve(response(['apple'])); await removing;
    assert.equal(h.render(a).connected.google, false); assert.equal(h.render(a).connected.apple, true);
    const late = h.render(a).setAutoLink(false);
    h.render(b); h.calls[2].resolve(response(['google'], false)); await late;
    assert.equal(h.render(b).connected, null);
    h.calls[3].resolve(response(['google'])); await tick();
    assert.equal(h.render(b).connected.autoLink, true);
  } finally { h.close(); }
});

test('methods screen identifies accounts, confirms exact disconnect and keeps Apple errors beside its button', async () => {
  const changes: any[] = [];
  let cursor = 0, selected: unknown = null;
  let appleError: Error | null = null, current = true, pending: Promise<any> | undefined;
  const React = { useState: () => cursor++ === 0 ? [appleError, (value: Error | null) => { appleError = value; }] :
    [selected, (value: unknown) => { selected = value; }],
    createElement: (type: any, props: any, ...children: any[]): any =>
      typeof type === 'function' ? type({ ...props, children }) : ({ type, props: { ...props, children } }),
    Fragment: 'Fragment' };
  const screen = load('src/SignInMethods.tsx', {
    react: React,
    'react-native': { View: 'View', Image: 'Image', Platform: { OS: 'ios' } },
    'react-native-paper': { Text: 'Text' },
    './ui': { Button: 'Button', Icon: 'Icon', useUI: () => ({ ui: {}, palette: { accent: '#C7A6F2' }, dark: false }) },
    './ConfirmDialog': { ConfirmDialog: 'ConfirmDialog' },
    './ListRow': { __esModule: true, default: (props: any) => React.createElement('Row', props, props.children, props.trailing) },
    './ProviderEmail': { __esModule: true, default: ({ value }: { value: string }) => React.createElement('Text', {}, value) },
    './RowGroup': { __esModule: true, default: 'RowGroup' },
    './NotificationSwitch': { __esModule: true, default: 'Switch' },
    './UIStates': { ErrorState: 'ErrorState', NoticeBanner: 'NoticeBanner' },
    './googleSignIn': { ProviderSignInError },
    './AppleSignInButton': { __esModule: true, default: 'Apple' },
    './GoogleSignInButton': { __esModule: true, default: 'Google' },
    '../assets/oauth/google-g-light.png': 'official-g',
  }).default;
  const all = (node: any): any[] => Array.isArray(node) ? node.flatMap(all) : !node || typeof node !== 'object' ? [] : [node, ...all(node.props.children)];
  const connections = { status: 'ready', connected: { ...response(['google', 'apple']), autoLink: true, google: true, apple: true }, working: false, error: '',
    refresh() {}, disconnect: (id: string) => changes.push(id), setAutoLink: (value: boolean) => changes.push(value) };
  const render = () => {
    cursor = 0;
    return all(screen({ session: a, busy: false, connections, onGoogle() {},
      onApple(authenticate: any) { pending = authenticate(() => current); } }));
  };
  const rows = render();
  assert.ok(rows.findIndex(node => node.type === 'Switch') < rows.findIndex(node => node.type === 'RowGroup'), 'Auto-link is above the connected accounts');
  assert.ok(rows.some(node => node.type === 'Text' && node.props.children.includes('google@example.invalid')));
  const disconnect = rows.find(node => node.props.accessibilityLabel === 'Disconnect Google: google@example.invalid');
  assert.deepEqual([disconnect.props.kind, disconnect.props.size], ['destructive', 'small']);
  disconnect.props.onPress();
  assert.equal(changes.length, 0);
  const confirm = render().find(node => node.type === 'ConfirmDialog');
  assert.equal(confirm.props.title, 'Disconnect Google?');
  confirm.props.onConfirm();
  assert.deepEqual(changes, ['1']);
  rows.find(node => node.type === 'Switch').props.onChange(false);
  assert.deepEqual(changes, ['1', false]);
  connections.status = 'loading';
  const refreshing = render();
  assert.ok(refreshing.some(node => node.type === 'Text' && node.props.children.includes('google@example.invalid')));
  assert.equal(refreshing.find(node => node.props.title === 'Disconnect').props.disabled, true);
  connections.status = 'ready';
  connections.connected.apple = false;
  connections.connected.accounts = connections.connected.accounts.filter(account => account.provider !== 'apple');
  const attempt = (error?: Error) => {
    render().find(node => node.type === 'Apple').props.onAuthenticate(async () => { if (error) throw error; return null; });
    return pending;
  };
  assert.equal(await attempt(new ProviderSignInError('apple_already_connected', 'This Apple ID is connected to another MeroSplit account.')), null);
  const failed = render(), banner = failed.findIndex(node => node.type === 'NoticeBanner');
  assert.ok(banner > 0 && banner < failed.findIndex(node => node.type === 'Apple'));
  assert.equal(failed[banner].props.tone, 'error');
  assert.ok(failed.some(node => node.type === 'Text' && node.props.children.includes('Apple ID already connected')));
  assert.equal(await attempt(), null);
  assert.equal(render().some(node => node.type === 'NoticeBanner'), false, 'retry/cancellation clears the old error');
  await attempt(Error('private native failure'));
  assert.equal((appleError as unknown as Error).message, "Couldn't connect Apple. Please try again.");
  current = false;
  await attempt(Error('old account failure'));
  assert.equal(appleError, null, 'late errors cannot appear in another account');
  assert.equal(a.token, 'session-a');
  assert.deepEqual(changes, ['1', false], 'failed Apple connect never disconnects or changes settings');
});
