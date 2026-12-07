import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { restartForUpdate } from '../src/appUpdate.ts';
import { tick } from './membersComponentsFixtures.ts';

test('Account mounts exactly one update footer after all settings and account actions', () => {
 const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const entries:ts.JsxSelfClosingElement[]=[];
 function visit(node:ts.Node){if(ts.isJsxSelfClosingElement(node)&&node.tagName.getText(source)==='AppUpdates')entries.push(node);ts.forEachChild(node,visit);}
 visit(source);assert.equal(entries.length,1);
 const footer=entries[0],parent=footer.parent;assert.ok(ts.isJsxFragment(parent));
 assert.equal(parent.children.filter(node=>!ts.isJsxText(node)).at(-1),footer);
 const content=parent.getText(source);assert.ok(content.indexOf('<DeleteAccount')<content.indexOf('<AppUpdates'));
});

test('update restart waits for writes and rechecks live account, route, auth, foreground and payment safety', async () => {
  for (const reason of ['account changed', 'route changed', 'auth started', 'background', 'payment started']) {
    const lock = { current: false };
    let safe = true,
      resolve!: () => void,
      reloads = 0;
    const writes = new Promise<void>((r) => {
      resolve = r;
    });
    const operation = restartForUpdate({
      lock,
      safe: () => safe,
      flushWrites: () => writes,
      reload: async () => {
        reloads++;
      },
    });
    assert.equal(lock.current, true);
    safe = false;
    resolve();
    await assert.rejects(operation, /Finish what's in progress/, reason);
    assert.equal(reloads, 0);
    assert.equal(lock.current, false);
  }
  const lock = { current: false };
  let reloads = 0;
  await assert.rejects(
    restartForUpdate({
      lock,
      safe: () => true,
      flushWrites: async () => {
        throw Error('draft write failed');
      },
      reload: async () => {
        reloads++;
      },
    }),
    /draft write failed/,
  );
  assert.equal(lock.current, false);
  assert.equal(reloads, 0);
  await assert.rejects(
    restartForUpdate({
      lock,
      safe: () => true,
      flushWrites: async () => {},
      reload: async () => {
        throw Error('native reload failed');
      },
    }),
    /native reload failed/,
  );
  assert.equal(lock.current, false);
  lock.current = true;
  await assert.rejects(
    restartForUpdate({
      lock,
      safe: () => true,
      flushWrites: async () => {
        assert.fail();
      },
      reload: async () => {
        assert.fail();
      },
    }),
    /Finish what's in progress/,
  );
});

test('the actual App restart guard blocks editing and waits for pending draft and chat writes', async () => {
  const source = ts.createSourceFile(
    'App.tsx',
    readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let guard = '',
    restart = '';
  function visit(node: ts.Node) {
    if (ts.isExpressionStatement(node) && /^updateSafe\s*\.\s*current\s*=(?!=)/.test(node.getText(source))) guard = node.getText(source);
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'restartUpdate') restart = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(guard && restart);
  const code = ts.transpile(`${guard}\n${restart}`, { target: ts.ScriptTarget.ES2022 });
  const make = (extra: Record<string, any> = {}) => {
    const session = { token: 'current-account' },
      calls: string[] = [];
    const env: any = {
      ready: true,
      session,
      expired: false,
      authHeld: false,
      foreground: true,
      screen: 'home',
      tab: 'Account',
      busy: false,
      syncing: false,
      reading: 0,
      pulling: false,
      storageError: null,
      appLink: null,
      emailEntry: null,
      feedbackOpen: false,
      alertOpen: false,
      upiSetup: false,
      pushInvitationOpen: false,
      returnAttemptId: null,
      returns: [],
      reviewCommand: null,
      newPersonInvite: null,
      pushTarget: null,
      hasOpenDialogs: () => false,
      updateSafe: { current: false },
      activeSessionRef: { current: session },
      authEpoch: { current: 1 },
      lock: { current: false },
      AppState: { currentState: 'active' },
      authHeldRef: { current: false },
      draftWrites: { current: Promise.resolve() },
      flushChatWrites: async () => {
        calls.push('chat-flush');
      },
      accountOwner: () => 'current-owner',
      restartForUpdate,
      ...extra,
    };
    return {
      env,
      calls,
      restart: new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code};return restartUpdate;}`)(
        withSharedUI(env),
      ),
    };
  };
  for (const state of [
    { hasOpenDialogs: () => true },
    { screen: 'expense' },
    { screen: 'billChat' },
    { screen: 'settle' },
    { busy: true },
    { syncing: true },
    { reading: 1 },
    { pushInvitationOpen: true },
    { authHeld: true },
    { returnAttemptId: 'payment' },
    { reviewCommand: {} },
  ]) {
    const app = make(state);
    await assert.rejects(
      app.restart(async () => {
        assert.fail('unsafe reload');
      }),
      /Finish what's in progress/,
    );
    assert.deepEqual(app.calls, []);
    assert.equal(app.env.lock.current, false);
  }
  for (const tab of ['Groups', 'People', 'Activity', 'Account']) {
    const app = make({ tab });
    await app.restart(async () => {
      app.calls.push('reload');
    });
    assert.deepEqual(app.calls, ['chat-flush', 'reload']);
  }
  let release!: () => void,
    chatRelease!: () => void,
    reloaded = false;
  const drafts = new Promise<void>((resolve) => {
      release = resolve;
    }),
    chat = new Promise<void>((resolve) => {
      chatRelease = resolve;
    });
  const app = make({ draftWrites: { current: drafts }, flushChatWrites: () => chat });
  const operation = app.restart(async () => {
    reloaded = true;
  });
  await tick();
  assert.equal(reloaded, false);
  release();
  await tick();
  assert.equal(reloaded, false);
  chatRelease();
  await operation;
  assert.equal(reloaded, true);
});
