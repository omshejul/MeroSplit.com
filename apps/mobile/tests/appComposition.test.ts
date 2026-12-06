import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { React, app, elements, source } from './appCompositionFixtures.ts';

const main = app.body!;

function pageScroll(node: ts.Node): ts.JsxElement | undefined {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === 'ScrollView') return node;
  return ts.forEachChild(node, pageScroll);
}

const scroll = pageScroll(main)!;

const profile = scroll.children.find(
  (node): node is ts.JsxExpression =>
    ts.isJsxExpression(node) &&
    !!node.expression &&
    /^screen\s*===\s*['"]profile['"]\s*&&\s*session\s*&&/.test(node.expression.getText(source)),
)!;

assert.ok(profile?.expression, 'exercise the actual Profile host inside the rendered app');

const code = ts.transpile(`return (${profile.expression.getText(source)});`, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });

const render = new Function('env', `with(env) { ${code} }`);

test('Profile mounts Connect MCP on native and web, with current account key, session and shared busy lock', () => {
  const MCPSettings = Symbol('Connect MCP');
  const env: Record<string, any> = {
    React,
    MCPSettings,
    savedChangesView: null,
    focused: true,
    methodsRow: { current: null },
    navigate() {},
    screen: 'profile',
    owner: 'account-one',
    session: { email: 'one@example.invalid', token: 'synthetic-one' },
    busy: false,
    lock: { current: false },
    myName: 'One',
    vpa: '',
    push: {},
    notificationChannels: {},
    unavailable: [],
    commands: [],
    groups: [],
    expired: false,
    legacy: [],
    legacySelf: {},
    recoveries: [],
    ui: {},
    saveName() {},
    saveUPI() {},
    exportData() {},
    appUpdates: { synthetic: 'shared-controller' },
    AppUpdates: 'AppUpdates',
    SignOutRow: 'SignOutRow',
    storageIsDurable: () => true,
    online: true,
    AccountHeader: 'AccountHeader',
    View: 'View',
    ProfileSettings: 'ProfileSettings',
    AccountNotifications: 'AccountNotifications',
    DeleteAccount: 'DeleteAccount',
    ExportData: 'ExportData',
    SettingsRow: 'SettingsRow',
    RateMeroSplit: 'RateMeroSplit',
    Disclosure: 'Disclosure',
    Button: 'Button',
    Text: 'Text',
    SavedChanges: 'SavedChanges',
    LegacyRecords: 'LegacyRecords',
  };
  const busyChanges: boolean[] = [];
  env.route = { key: 'account' };
  env.setSubmission = (value: boolean) => {
    env.lock.current = value;
    busyChanges.push(value);
  };
  env.setBusy = (value: boolean) => busyChanges.push(value);
  for (const os of ['ios', 'android', 'web']) {
    env.Platform = { OS: os };
    for (const busy of [false, true]) {
      env.busy = busy;
      const mounted = elements(render(env)).filter((node) => node.type === MCPSettings);
      assert.equal(mounted.length, 1, `${os} Profile must mount Connect MCP, not merely import it`);
      const updates = elements(render(env)).filter((node) => node.type === 'AppUpdates');
      assert.equal(updates.length, 1);
      assert.equal(updates[0].props.key, `app-updates|${env.owner}`);
      assert.equal(updates[0].props.update, env.appUpdates);
      const exports = elements(render(env)).filter((node) => node.type === 'ExportData');
      assert.equal(exports.length, 1);
      assert.equal(exports[0].props.key, `export-data|${env.owner}`);
      assert.equal(exports[0].props.busy, busy);
      const settings = mounted[0];
      assert.equal(settings.props.key, `mcp-settings|${env.owner}`);
      assert.equal(settings.props.session, env.session);
      assert.equal(settings.props.busy, busy);
      for (const value of [true, false]) {
        settings.props.onBusyChange(value);
        assert.equal(env.lock.current, value);
        assert.equal(busyChanges.at(-1), value);
      }
    }
  }
  const next = { ...env, owner: 'account-two', session: { email: 'two@example.invalid', token: 'synthetic-two' } };
  const changed = elements(render(next)).find((node) => node.type === MCPSettings)!;
  assert.equal(changed.props.key, `mcp-settings|${next.owner}`);
  assert.equal(changed.props.session, next.session);
  for (const away of [{ screen: 'group' }, { screen: 'home' }, { session: null }]) {
    assert.equal(
      elements(render({ ...env, ...away })).some((node) => node.type === MCPSettings || node.type === 'ExportData'),
      false,
    );
  }
});
