import { readAppSource } from './appSource.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { prepareGoogle, finishGoogle, GOOGLE_WEB_CLIENT_ID, type GoogleAttempt } from '../src/googleSignIn.ts';
import type { Session } from '../src/types.ts';
import { alice, attempt, base, nonce } from './googleSignInFixtures.ts';

function appFlow(active: Session | null = null, platform = 'web') {
  const parsed = ts.createSourceFile(
    'App.tsx',
    readAppSource(),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let flow = '';
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'finishGoogleSignIn') flow = node.getText(parsed);
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  assert.ok(flow);
  const calls: string[] = [],
    activeSessionRef = { current: active },
    authEpoch = { current: 0 },
    authHeldRef = { current: false };
  const context = {
    activeSessionRef,
    authEpoch,
    authHeldRef,
    Platform: { OS: platform },
    draftWrites: { current: Promise.resolve() },
    validatedBrowserSession: { current: '' },
    emailEntryRef: { current: null },
    setCheckingCookie: () => {},
    pauseAccountRequests: async () => {
      calls.push('pause');
    },
    resumeAccountRequests: () => {
      calls.push('resume');
    },
    saveSession: async () => {
      calls.push('save');
    },
    changeScope: () => {
      calls.push('scope');
    },
    setChallenge: () => {
      calls.push('challenge');
    },
    setCode: () => {
      calls.push('code');
    },
    providerConnections: { refresh: () => calls.push('connections') },
    syncAccount: async () => {
      calls.push('sync');
    },
    setNotice: () => {
      calls.push('notice');
    },
    endPushSession: async () => {
      calls.push('push-end');
    },
    push: { clear: async () => {} },
    clearMediaPreviews: async () => {},
  };
  const run = new Function(
    ...Object.keys(context),
    `${ts.transpile(flow, { target: ts.ScriptTarget.ES2022 })}; return finishGoogleSignIn;`,
  )(...Object.values(context));
  return { run, calls, activeSessionRef, authEpoch, authHeldRef };
}

test('actual App adoption preserves drafts on cancellation/failure and releases browser pause', async () => {
  for (const fail of [false, true]) {
    const app = appFlow();
    try { await app.run('login', async () => { if (fail) throw Error('cancelled/offline'); return null; }); } catch {}
    assert.deepEqual(app.calls, ['pause', 'resume']);
    assert.equal(app.authHeldRef.current, false);
  }
});

test('actual App uses existing persistence/scope/sync owner; explicit connect never resets data scope', async () => {
  const login = appFlow();
  await login.run('login', async () => alice);
  assert.ok(login.calls.indexOf('save') < login.calls.indexOf('scope'));
  assert.ok(login.calls.indexOf('scope') < login.calls.indexOf('sync'));
  const connect = appFlow(alice);
  await connect.run('connect', async () => alice);
  assert.deepEqual(connect.calls, ['connections', 'notice']);
});

test('actual App rejects stale account response before persistence and permits expired-account reauthentication', async () => {
  const app = appFlow();
  await app.run('login', async () => { app.activeSessionRef.current = alice; return alice; });
  assert.deepEqual(app.calls, ['pause', 'resume']);
  const reauth = appFlow(alice, 'ios');
  await reauth.run('login', async () => ({ ...alice, token: 'renewed' }));
  assert.deepEqual(reauth.calls, ['save', 'push-end', 'scope', 'challenge', 'code', 'sync']);
});

test('actual native orchestration always chooses interactive nonce-bound flow and leaves cancellation unadopted', async () => {
  const source = ts.createSourceFile(
    'GoogleSignInButton.tsx',
    readFileSync(new URL('../src/GoogleSignInButton.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let body = '';
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'onAuthenticate') body = node.arguments[0].getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(body);
  let config: unknown,
    result: unknown = { type: 'cancelled' },
    finishes = 0,
    dialogs = 0;
  const sdk = {
    configure: (value: unknown) => {
      config = value;
    },
    checkPlayServices: async (resolve: boolean) => {
      assert.equal(resolve, false);
    },
    presentExplicitSignIn: async () => {
      dialogs++;
      return result;
    },
  };
  const deps = {
    prepareGoogle: async () => attempt,
    finishGoogle: async () => {
      finishes++;
      return alice;
    },
    baseUrl: base,
    process: 'login',
    current: undefined,
    GoogleOneTapSignIn: sdk,
    GOOGLE_WEB_CLIENT_ID,
    GOOGLE_IOS_CLIENT_ID: 'public-ios-client',
  };
  const run = new Function(
    ...Object.keys(deps),
    `${ts.transpile(`const run = ${body}`, { target: ts.ScriptTarget.ES2022 })}; return run;`,
  )(...Object.values(deps));
  assert.equal(await run(() => true), null);
  assert.equal(finishes, 0);
  assert.deepEqual(config, {
    webClientId: GOOGLE_WEB_CLIENT_ID,
    iosClientId: 'public-ios-client',
    nonce,
    offlineAccess: false,
    autoSelectOnSignIn: false,
  });
  result = { type: 'success', data: { idToken: 'synthetic' } };
  assert.equal(await run(() => true), alice);
  assert.equal(finishes, 1);
  assert.equal(await run(() => false), null);
  assert.equal(dialogs, 2);
});
