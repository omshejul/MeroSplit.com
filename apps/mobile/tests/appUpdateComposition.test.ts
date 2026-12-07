import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { appModule, source } from './appCompositionFixtures.ts';

test('Profile mounts the shared update control and App owns the live restart gate and durable-write checkpoint', async () => {
  const declaration = appModule('useAppInteractions').body!.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'restartUpdate')!;
  const { restartForUpdate } = await import('../src/appUpdate.ts');
  const calls: string[] = [],
    active = { token: 'current', baseUrl: 'https://example.invalid', userId: '1' };
  let finish!: () => void;
  const scope: any = {
    restartForUpdate,
    hasOpenDialogs: () => false,
    lock: { current: false },
    updateSafe: { current: true },
    AppState: { currentState: 'active' },
    authHeldRef: { current: false },
    activeSessionRef: { current: active },
    authEpoch: { current: 1 },
    draftWrites: {
      current: new Promise<void>((r) => {
        finish = r;
      }),
    },
    flushChatWrites: async (owner: string) => {
      assert.equal(owner, 'one');
      calls.push('chat-write-check');
    },
    accountOwner: () => 'one',
  };
  const restart = new Function(
    'env',
    `with(env){${ts.transpile(declaration.getText(source), { target: ts.ScriptTarget.ES2022 })};return restartUpdate;}`,
  )(scope);
  const waiting = restart(async () => {
    calls.push('reload');
  });
  assert.equal(scope.lock.current, true);
  assert.deepEqual([...calls], []);
  scope.activeSessionRef.current = { ...active, token: 'changed' };
  finish();
  await assert.rejects(waiting, /Finish what's in progress/);
  assert.deepEqual([...calls], ['chat-write-check']);
  assert.equal(scope.lock.current, false);
  scope.activeSessionRef.current = active;
  await restart(async () => {
    calls.push('reload');
  });
  assert.deepEqual([...calls], ['chat-write-check', 'chat-write-check', 'reload']);
  assert.equal(scope.lock.current, true);
});
