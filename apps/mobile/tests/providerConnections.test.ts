import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, a, b, response, tick, harness, appConnect } from './providerConnectionsTestHelpers.ts';

test('real linked-provider reader/hook distinguishes loading, own memberships, errors and offline', async () => {
  const h = harness();try {
    assert.equal(h.render(a).status, 'loading');assert.equal(h.calls[0].path, '/me/sign-in-methods');
    h.calls[0].resolve(response(['google']));await tick();assert.equal(h.render(a).connected.google, true);assert.equal(h.render(a).connected.autoLink, true);
    h.render(a).refresh();assert.equal(h.render(a).status, 'loading');h.calls[1].reject(Error('offline'));await tick();
    assert.equal(h.render(a).status, 'error');assert.equal(h.render(a).connected.google, true);
    assert.equal(h.render(a, false).status, 'unknown');assert.equal(h.render(a, false).connected.google, true);
  } finally { h.close(); }
});

test('account switch suppresses pending old-account response before and after effect completion', async () => {
  const h = harness();try {
    h.render(a);assert.equal(h.render(b).connected, null);
    h.calls[0].resolve(response(['google']));await tick();assert.equal(h.render(b).status, 'loading');
    h.calls[1].resolve(response(['apple']));await tick();assert.equal(h.render(b).connected.apple, true);assert.equal(h.render(b).connected.google, false);
  } finally { h.close(); }
});

test('actual App connect completion refreshes actual hook; cancel/error/stale account never claim connection', async () => {
  const h = harness();
  try {
    h.render(a);
    h.calls[0].resolve(response([]));
    await tick();
    const notices: string[] = [], activeSessionRef = { current: a }, authEpoch = { current: 1 };
    const scope = {
      activeSessionRef,
      authEpoch,
      Platform: { OS: 'web' },
      draftWrites: { current: Promise.resolve() },
      providerConnections: h.render(a),
      setNotice: (value: string) => notices.push(value),
    };
    const complete = appConnect(scope);
    await complete('connect', async () => a);
    assert.equal(h.render(a).status, 'loading');
    assert.equal(h.calls.length, 2);
    h.calls[1].resolve(response(['google']));
    await tick();
    assert.equal(h.render(a).connected.google, true);
    const count = notices.length;
    await complete('connect', async () => null);
    assert.equal(notices.length, count);
    await assert.rejects(complete('connect', async () => { throw Error('cancelled by provider'); }));
    assert.equal(notices.length, count);
    let done: (value: unknown) => void = () => {};
    const pending = complete('connect', () => new Promise(resolve => { done = resolve; }));
    await tick();
    activeSessionRef.current = b;
    authEpoch.current++;
    done(a);
    await pending;
    assert.equal(notices.length, count);
    assert.equal(h.render(b).connected, null);
  } finally { h.close(); }
});

test('actual browser Google control submits a same-origin CSRF form on its first click', async () => {
  const globals = globalThis as any, oldWindow = globals.window, oldDocument = globals.document;
  const submitted: any[] = [];
  const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }) };
  globals.window = { location: { origin: 'https://merosplit.com' } };
  globals.document = {
    cookie: 'csrftoken=synthetic-csrf',
    body: { appendChild() {} },
    createElement(type: string) {
      return type === 'input'
        ? {}
        : {
            fields: [] as any[],
            appendChild(input: unknown) { this.fields.push(input); },
            submit() { submitted.push({ method: this.method, action: this.action, fields: this.fields }); },
            remove() {},
            method: '',
            action: '',
          };
    },
  };
  try {
    const component = load('src/GoogleSignInButton.web.tsx', {
      react: React,
      'react-native': { View: 'View' },
      'react-native-paper': { Text: 'Text' },
      './ui': { useUI: () => ({ ui: {} }) },
      './GoogleBrandButton': { default: 'Google', __esModule: true },
    }).default;
    let pending = Promise.resolve();
    const tree = component({
      baseUrl: 'https://merosplit.com',
      process: 'login',
      busy: false,
      onAuthenticate: (action: any) => { pending = action(() => true); },
    });
    const button = tree.props.children.flat().find((node: any) => node?.type === 'Google');
    button.props.onPress();
    await pending;
    assert.equal(submitted.length, 1);
    assert.equal(submitted[0].method, 'POST');
    assert.equal(submitted[0].action, '/auth/google');
    assert.deepEqual(Object.fromEntries(submitted[0].fields.map((field: any) => [field.name, field.value])), {
      process: 'login',
      csrfmiddlewaretoken: 'synthetic-csrf',
    });
    const stale = component({
      baseUrl: 'https://merosplit.com',
      process: 'connect',
      current: a,
      onAuthenticate: (action: any) => { pending = action(() => false); },
    });
    stale.props.children.flat().find((node: any) => node?.type === 'Google').props.onPress();
    await pending;
    assert.equal(submitted.length, 1);
  } finally { globals.window = oldWindow;globals.document = oldDocument; }
});

test('actual App callback adoption opens methods but only the authenticated hook can declare connected', async () => {
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const values: Record<string, unknown> = {}, googleReturn = { current: 'connect' };
  const scope: Record<string, unknown> = {
    scopeGeneration: { current: 0 },
    session: null,
    googleReturn,
    initialScreen: { current: 'login' },
    ownerRef: {},
    activeSessionRef: {},
    publishedStorage: {current: {scope:'1',view:'old',changes:'old'}},
    loadGeneration:{current:0},
    invitationStatus:{current:'shown'},
    accountOwner: (session: any) => session.userId,
    activityOwner: {},
    groupVersions: {},
    load: async () => {},
    setNotice() {},
  };
  for (const name of new Set(source.match(/\bset[A-Z]\w+/g))) scope[name] = (value: unknown) => { values[name] = value; };
  appConnect(scope, 'changeScope')(a);
  assert.deepEqual((scope.publishedStorage as any).current,{scope:'',view:'',changes:''});
  assert.equal((scope.loadGeneration as any).current,1);
  assert.equal((scope.scopeGeneration as any).current,1);
  assert.equal((scope.initialScreen as any).current, 'signInMethods');
  assert.equal(typeof values.setNavigationScope, 'function');
  assert.equal(googleReturn.current, null);
  assert.equal('setConnected' in values, false);
  const h = harness();
  try {
    assert.equal(h.render(a).connected, null);h.calls[0].resolve(response([]));await tick();
    assert.equal(h.render(a).connected.google, false);assert.equal(h.render(a).connected.apple, false);
  } finally { h.close(); }
});
