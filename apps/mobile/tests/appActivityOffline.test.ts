import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { appModule, source } from './appCompositionFixtures.ts';

test('offline Activity opens downloaded bills, payments and chats without a network read', async () => {
  const declaration = appModule('useAppActivity').body!.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'openActivityTarget',
  )!;
  const cached = { id: 'g', version: 3, expenses: [{ id: 'b' }], settlements: [{ id: 'p' }] };
  let complete: any = { kind: 'shared', group: cached },
    visible: any = { kind: 'shared', group: { ...cached, read_mode: 'summary' } };
  const navigations: any[] = [],
    published: any[] = [];
  const active = { token: 'current' };
  let current = true;
  const scope = {
    session: active,
    isOnline: () => false,
    accountOwner: () => 'owner',
    getDatabase: async () => ({}),
    readGroup: async (_db: any, owner: string) => {
      assert.equal(owner, 'owner');
      return complete;
    },
    readVisibleGroup: async () => visible,
    fetchGroup: async () => {
      assert.fail('offline Activity cannot fetch the group');
    },
    withBill: async (_active: any, group: any, id: string) => {
      assert.ok(group.expenses.some((value: any) => value.id === id));
      return group;
    },
    withPayment: async (_active: any, group: any, id: string) => {
      assert.ok(group.settlements.some((value: any) => value.id === id));
      return group;
    },
    browse: async (_key: string, fn: any) => fn(() => current),
    saveReadGroup: async () => true,
    showReadGroup: (group: any) => published.push(group),
    navigate: (...args: any[]) => navigations.push(args),
  };
  const open = new Function(
    'env',
    `with(env){${ts.transpile(declaration.getText(source), { target: ts.ScriptTarget.ES2022 })};return openActivityTarget;}`,
  )(scope);
  await open({ kind: 'bill', groupId: 'g', expenseId: 'b' });
  await open({ kind: 'payment', groupId: 'g', settlementId: 'p' });
  await open({ kind: 'bill', groupId: 'g', expenseId: 'b', activityEditId: '23' });
  await open({ kind: 'bill', groupId: 'g', expenseId: 'b', activityEditId: '23' }, true);
  assert.deepEqual(
    navigations.map((value) => value[0]),
    ['expenseDetail', 'paymentDetail', 'expenseDetail', 'billChat'],
  );
  assert.deepEqual(
    navigations.map((value) => value[1].activityEditId),
    [undefined, undefined, '23', undefined],
  );
  assert.ok(published.every((value) => value === cached));
  for (const unavailable of [null, { ...visible, kind: 'unavailable' }]) {
    visible = unavailable;
    await assert.rejects(open({ kind: 'bill', groupId: 'g', expenseId: 'b' }), /download|available|connection/i);
  }
  visible = { kind: 'shared', group: { ...cached, version: 4, expenses: [], settlements: [], read_mode: 'summary' } };
  await assert.rejects(
    open({ kind: 'bill', groupId: 'g', expenseId: 'b' }),
    /download|connection/i,
    'never substitute an older complete cache for newer records',
  );
  visible = { kind: 'shared', group: cached };
  current = false;
  await open({ kind: 'bill', groupId: 'g', expenseId: 'b' });
  assert.equal(navigations.length, 4, 'stale offline reads cannot navigate');
});
