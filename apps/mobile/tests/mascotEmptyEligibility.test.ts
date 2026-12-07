import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { Mascot, React, execute, productionFunction, read } from './mascotFixtures.ts';

const app = read('src/app/renderAppPage.tsx');

function expressionFor(name: string) {
  let expression = '';
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(app) === name && node.initializer)
      expression = node.initializer.getText(app);
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(expression);
  return expression;
}

function renderCondition(env: Record<string, any>, expression: string) { return execute(`return (${expression});`, { React, Mascot, ...env }); }

test('production verified-empty eligibility excludes known offline, errors and every saved-work state', () => {
  const eligible = {
    online: true,
    isOnline: () => true,
    busy: false,
    expired: false,
    notice: '',
    commands: [],
    legacy: [],
    recoveries: [],
    unavailable: [],
    returns: [],
  };
  const expression = expressionFor('mascotEligible');
  assert.equal(renderCondition(eligible, expression), true);
  for (const changed of [
    { online: false },
    { isOnline: () => false },
    { busy: true },
    { expired: true },
    { notice: 'Failed' },
    { commands: [{}] },
    { legacy: [{}] },
    { recoveries: [{}] },
    { unavailable: [{}] },
    { returns: [{}] },
  ])
    assert.equal(renderCondition({ ...eligible, ...changed }, expression), false);
});

test('production canonical refresh marker clears immediately and only verifies after successful current-owner load', async () => {
  const active = { baseUrl: 'https://example.invalid', userId: '1', token: 'session1' },
    scope = 'owner1';
  let failed = false;
  let marker = 'owner1',
    release!: () => void;
  const loaded = new Promise<void>((resolve) => {
    release = resolve;
  });
  const env = {
    scopeGeneration: { current: 0 },
    setVerifiedEmptyOwner: (value: string) => {
      marker = value;
    },
    getDatabase: async () => ({}),
    accountOwner: () => scope,
    readProfile: async () => {},
    syncOutbox: async () => {},
    retryAccountMediaUploads: async () => 0,
    refreshGroups: async () => {
      if (failed) throw Error('Offline');
      return [];
    },
    load: () => loaded,
    ownerRef: { current: scope },
    activeSessionRef: { current: active },
    activeGroupRef: { current: null },
    ApiError: class extends Error {},
  };
  const sync = productionFunction('src/app/useAppAccountRefresh.ts', 'runAccountRefresh', {
    ...env,
    groupVersions: { current: '' },
    readPrefetch: { invalidate() {} },
    readScope: () => '',
    setLiveRevision() {},
    authHeldRef: { current: false },
    setSyncing() {},
    setSyncProblem() {},
    refreshInvitation: async () => {},
    downloadOffline() {},
    publishIfChanged: async () => {},
  });
  const refreshing = sync(active);
  assert.equal(marker, '');
  release();
  await refreshing;
  assert.equal(marker, scope);
  failed = true;
  await assert.rejects(sync(active), /Offline/);
  assert.equal(marker, '');
  failed = false;
  env.activeSessionRef.current = { ...active, token: 'new-session' };
  await sync(active);
  assert.equal(marker, '', 'late prior-generation refresh cannot verify current emptiness');
});

test('an exhausted older Activity page never becomes a verified empty first page', async () => {
  const activitySource = read('src/app/renderAppActivity.tsx');
  let condition = '';
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(activitySource) === 'ActivityScreen') {
      const prop = node.attributes.properties.find(
        (value) => ts.isJsxAttribute(value) && value.name.getText(activitySource) === 'emptyVerified',
      ) as ts.JsxAttribute;
      assert.ok(prop?.initializer && ts.isJsxExpression(prop.initializer));
      condition = prop.initializer.expression!.getText(activitySource);
    }
    ts.forEachChild(node, visit);
  }
  visit(activitySource);
  assert.ok(condition);
  const session = { token: 'current' },
    activityOwner = { current: '' };
  let displayed: Record<string, any> | null = null;
  const env = {
    background: (action: any) => action(),
    readPrefetch: { peek: () => undefined },
    readScope: () => 'owner',
    browse: async (_key: string, read: (current: () => boolean) => Promise<boolean>) => read(() => true),
    session,
    browseCurrent: { current: 'scope' },
    activity: { items: [], next_cursor: 'older', revision: 'current' },
    perform: async (run: () => Promise<void>) => run(),
    setActivityError() {},
    request: async () => ({ read_mode: 'activity', items: [], next_cursor: null, revision: 'current' }),
    activeSessionRef: { current: session },
    activityOwner,
    accountOwner: () => 'owner',
    setActivity: (page: Record<string, any>) => {
      displayed = page;
    },
    requestAnimationFrame() {},
    ApiError: class extends Error {},
  };
  const refresh = productionFunction('src/app/useAppActivity.ts', 'refreshActivity', env);
  const eligible = () => {
    const scope = {
      mascotEligible: true,
      activityError: '',
      activity: displayed,
      activityOwner,
      owner: 'owner',
      session,
      emptyChatScope: 'owner|current',
    };
    return renderCondition(
      { ...scope, activityEmptyVerified: renderCondition(scope, expressionFor('activityEmptyVerified')) },
      condition,
    );
  };
  assert.equal(eligible(), false, 'not loaded yet');
  await refresh(true);
  assert.equal(eligible(), false, 'older page is empty, earlier history still exists');
  await refresh(false);
  assert.equal(eligible(), true, 'fresh canonical first page is empty');
  activityOwner.current = 'another-owner';
  assert.equal(eligible(), false, 'previous account page is ineligible');
});

test('Activity genuine-empty verification requires the current chat session and existing financial verification', () => {
  const base = {
    mascotEligible: true,
    activityError: '',
    activity: { firstPage: true },
    activityOwner: { current: 'owner1' },
    owner: 'owner1',
    emptyChatScope: 'owner1|session1',
    session: { token: 'session1' },
  };
  const expression = expressionFor('activityEmptyVerified');
  assert.equal(renderCondition(base, expression), true);
  for (const changed of [
    { activityError: 'Unavailable' },
    { emptyChatScope: '' },
    { emptyChatScope: 'owner1|oldsession' },
    { emptyChatScope: 'owner2|session1' },
    { mascotEligible: false },
    { activity: null },
    { activity: { firstPage: false } },
    { activityOwner: { current: 'owner2' } },
  ])
    assert.equal(renderCondition({ ...base, ...changed }, expression), false);
});
