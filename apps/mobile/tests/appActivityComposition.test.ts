import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { React, appModule, elements, source } from './appCompositionFixtures.ts';

test('Activity discovers unread chats before a bill is opened and resolves the authorized exact conversation', async () => {
  let expression: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'activityView' &&
      node.initializer && ts.isConditionalExpression(node.initializer)) {
      const view = node.initializer;
      assert.match(view.condition.getText(source), /screen === 'home' && tab === 'Activity' && session/);
      if (ts.isJsxSelfClosingElement(view.whenTrue)) {
        const footer = view.whenTrue.attributes.properties.find(attr => ts.isJsxAttribute(attr) && attr.name.getText(source) === 'footer');
        if (footer && ts.isJsxAttribute(footer) && footer.initializer && ts.isJsxExpression(footer.initializer)) {
          expression = footer.initializer.expression;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(expression, 'Activity must mount the unread inbox');
  const evaluate = new Function(
    'env',
    `with(env){${ts.transpile('return (' + expression.getText(source) + ');', { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })}}`,
  );
  const selected: any[] = [];
  const tree = evaluate({
    React,
    ChatInbox: 'ChatInbox',
    paymentReturns: null,
    focused: true,
    screen: 'home',
    tab: 'Activity',
    session: { token: 'current' },
    owner: 'one',
    foreground: true,
    authHeld: false,
    expired: false,
    online: true,
    chatInboxEmptyChanged() {},
    busy: false,
    openActivityTarget: async (...args: any[]) => {
      selected.push(args);
    },
  });
  const entry = elements(tree).find((node) => node.type === 'ChatInbox')!;
  assert.equal(entry.props.key, 'one');
  assert.equal(entry.props.active, true);
  assert.equal(selected.length, 0);
  entry.props.onOpen('g', 'b');
  assert.deepEqual(selected, [[{ kind: 'bill', groupId: 'g', expenseId: 'b' }, true]]);
  const declaration = appModule('useAppActivity').body!.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'openActivityTarget',
  )!;
  const calls: string[] = [],
    active = { token: 'current' };
  const scope = {
    isOnline: () => true,
    showReadGroup: () => calls.push('publish-group'),
    browse: async (_key: string, fn: any) => fn(() => true),
    saveReadGroup: async () => true,
    session: active,
    activeSessionRef: { current: active },
    perform: async (fn: () => Promise<void>) => fn(),
    fetchGroup: async () => {
      calls.push('group-read');
      return { id: 'g' };
    },
    withBill: async (_session: any, group: any, id: string) => {
      calls.push('bill-read-' + id);
      return group;
    },
    getDatabase: async () => ({}),
    accountOwner: () => 'one',
    saveGroup: async () => {},
    navigate: (screen: string) => calls.push(screen),
  };
  const open = new Function(
    'env',
    `with(env){${ts.transpile(declaration.getText(source), { target: ts.ScriptTarget.ES2022 })};return openActivityTarget;}`,
  )(scope);
  await open(selected[0][0], true);
  assert.deepEqual(calls, ['group-read', 'bill-read-b', 'publish-group', 'billChat']);
});

test('bill chat drafts stay inside the chat and never feed the app sync status', () => {
  assert.doesNotMatch(source.getText(), /onUnsentChange|hasDrafts/);
});

test('Chat empty verification is scoped to the current account and session and cannot be restored by an old response', () => {
  const declaration = appModule('useAppActivity').body!.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'chatInboxEmptyChanged',
  )!;
  let verified = '';
  const ownerRef = { current: 'one' },
    activeSessionRef = { current: { token: 'fresh' } };
  const change = new Function(
    'env',
    `with(env){${ts.transpile(declaration.getText(source), { target: ts.ScriptTarget.ES2022 })};return chatInboxEmptyChanged;}`,
  )({
    ownerRef,
    activeSessionRef,
    accountOwner: (active: any) => active.owner,
    setEmptyChatScope: (value: any) => {
      verified = typeof value === 'function' ? value(verified) : value;
    },
  });
  change({ owner: 'one', token: 'fresh' }, true);
  assert.equal(verified, 'one|fresh');
  change({ owner: 'one', token: 'old' }, false);
  assert.equal(verified, 'one|fresh');
  change({ owner: 'one', token: 'old' }, true);
  assert.equal(verified, 'one|fresh');
  change({ owner: 'two', token: 'fresh' }, true);
  assert.equal(verified, 'one|fresh');
  change({ owner: 'one', token: 'fresh' }, false);
  assert.equal(verified, '');
});
