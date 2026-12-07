import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import type { Group } from '../src/types.ts';
import { component, nodes, production, tick, type Element } from './membersComponentsFixtures.ts';

test('member rows show a one-line account email to ordinary members separately from invite contact', () => {
  const app = production('MembersScreen.tsx');
  const group: Group = {
    id: 'g',
    name: 'Trip',
    owner_id: 1,
    version: 1,
    participants: [],
    expenses: [],
    settlements: [],
    balances: {},
    transfers: [],
    activity: [],
  };
  const email = 'a.very.long.authoritative.account.address@example.invalid';
  const props = {
    group,
    person: { id: 'p', name: 'John Doe', user_id: 2, account_email: email, email: 'old-contact@example.invalid' },
    selfId: 'viewer',
    organizer: false,
    disabled: false,
    working: false,
    feedback: null,
    cooldown: 0,
    contactChanged: false,
    onAddEmail() {},
    onRename() {},
    onSend() {},
    onRemove() {},
  };
  const tree = app.render('MemberRow', props),
    text = nodes(tree).find((n) => n.children.includes(email));
  assert.ok(text);
  assert.equal(text.props.numberOfLines, 1);
  assert.equal(text.props.ellipsizeMode, 'tail');
  assert.equal(text.props.accessibilityLabel, email);
  assert.equal(
    nodes(tree).some((n) => n.children.includes(props.person.email)),
    false,
  );
  const removed = app.render('MemberRow', { ...props, person: { ...props.person, removed: true } });
  assert.equal(
    nodes(removed).some((n) => n.children.includes(email)),
    false,
  );
  app.unmount();
});

test('actual App join callback adopts only the active account and ignores late account-switch results', async () => {
  const source = ts.createSourceFile(
    'App.tsx',
    readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let callback: ts.ArrowFunction | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === 'GroupJoinDialog') {
      const attr = node.attributes.properties.find(
        (p) => ts.isJsxAttribute(p) && p.name.getText(source) === 'onJoined',
      ) as ts.JsxAttribute;
      callback = (attr.initializer as ts.JsxExpression).expression as ts.ArrowFunction;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(callback);
  for (const changeAt of ['none', 'before', 'fetch', 'save', 'load']) {
    const session = { token: 'A', userId: 'a' },
      active = { current: { token: changeAt === 'before' ? 'B' : 'A' } },
      calls: string[] = [];
    const env = {
      session,
      activeSessionRef: active,
      scopeGeneration: { current: 0 },
      authHeldRef: { current: false },
      accountOwner: (v: any) => v.userId,
      fetchGroup: async () => {
        calls.push('fetch');
        if (changeAt === 'fetch') active.current.token = 'B';
        return { id: 'g' };
      },
      getDatabase: async () => ({}),
      saveGroup: async (_db: any, owner: any) => {
        assert.equal(owner, 'a');
        calls.push('save');
        if (changeAt === 'save') active.current.token = 'B';
      },
      refreshInvitation: async (_session: unknown, current: () => boolean) => {
        assert.ok(current());
        calls.push('refresh-invitation');
      },
      forgetGroupInvite: () => calls.push('forget'),
      saveGroupInvite: async () => {},
      setAppLink() {},
      navigate() {
        calls.push('open');
      },
      load: async () => {
        calls.push('load');
        if (changeAt === 'load') active.current.token = 'B';
      },
      setPushOpportunity: (value: any) => {
        assert.equal(value.token, 'A');
        assert.equal(value.groupId, 'g');
        calls.push('push-opportunity');
      },
    };
    const code = ts.transpile('const done=' + callback!.getText(source), { target: ts.ScriptTarget.ES2022 });
    const run = new Function('env', `with(env){${code};return done;}`)(withSharedUI(env));
    await run('g');
    const opened = ['fetch', 'save', 'refresh-invitation', 'forget', 'open', 'load'];
    assert.deepEqual(
      calls,
      changeAt === 'none'
        ? [...opened, 'push-opportunity']
        : changeAt === 'load'
          ? opened
          : changeAt === 'before'
            ? []
            : changeAt === 'fetch'
              ? ['fetch']
              : ['fetch', 'save'],
    );
  }
});

test('Previous members appear only in the counted dialog, leaving historical records untouched', () => {
  const app = production('MembersScreen.tsx', { RaisedListSurface: { Provider: 'RaisedListSurface' } });
  const group: Group = { id: 'history-group', name: 'Trip', owner_id: 1, version: 4,
    participants: [{ id: 'self', name: 'You', user_id: 1 }, { id: 'active', name: 'Sam', user_id: 2 },
      { id: 'old', name: 'John Doe', user_id: 3, removed: true, account_email: 'john@example.invalid' }],
    expenses: [], settlements: [], balances: { old: '1200' }, transfers: [], activity: [] };
  const before = JSON.stringify(group);
  const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: async () => { throw new Error('Read-only dialog must not write'); } };
  const render = () => app.render('MemberSettings', props);
  const active = (tree: any) => nodes(tree).filter(node => node.type?.name === 'MemberRow').map(node => node.props.person.id);
  let tree = render();
  assert.deepEqual(active(tree), ['self', 'active']);
  assert.equal(component(tree, 'PreviousMembersDialog').props.visible, false);
  const row = nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Previous members')!;
  assert.equal(row.props.value, '1'); row.props.onPress();
  tree = render();
  const dialog = component(tree, 'PreviousMembersDialog');
  assert.deepEqual(dialog.props.people.map((person: any) => person.id), ['old']);
  assert.deepEqual(active(tree), ['self', 'active']);
  const contents = app.invoke('PreviousMembersDialog', dialog.props);
  assert.deepEqual(nodes(contents).filter(node => node.type === 'Avatar').map(node => node.props.name), ['John Doe']);
  assert.deepEqual(nodes(contents).filter(node => node.type === 'Text').map(node => node.children.join('')), ['John Doe']);
  assert.equal(nodes(contents).some(node => /Remove|Restore|Invite/.test(node.props.title ?? '')), false);
  component(contents, 'CloseDialogActions').props.onClose();
  assert.equal(component(render(), 'PreviousMembersDialog').props.visible, false);
  assert.equal(JSON.stringify(group), before, 'participants, balances and historical records stay intact');
  group.participants = group.participants.filter(person => !person.removed);
  assert.equal(nodes(render()).some(node => node.props.label === 'Previous members'), false);
});

test('person invite shares reuse one link after missing, cancelled and successful share results', async () => {
  let result: unknown;
  let shares = 0, invites = 0;
  const app = production('MembersScreen.tsx', {
    publicAppUrl: (url: string) => url,
    Share: { sharedAction: 'sharedAction', share: async () => { shares++; return result; } },
  });
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1,
    participants: [{ id: 'self', name: 'You', user_id: 1 }, { id: 'friend', name: 'Friend', user_id: null }],
    expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const render = () => app.render('MemberSettings', { group, selfId: 'self', busy: false, onMembership() {},
    onAction: async () => { invites++; return { url: 'https://merosplit.com/invite/example' }; } });
  const assertNoError = (tree: Element) => assert.equal(nodes(tree).some(node => node.props.feedback?.error), false);
  try {
    nodes(render()).find(node => node.type?.name === 'MemberRow' && node.props.person.id === 'friend')!.props.onInvite();
    component(render(), 'PersonInviteDialog').props.onShare(); await tick();
    assertNoError(render());
    const retry = async () => { component(render(), 'PersonInviteDialog').props.onShare(); await tick(); assertNoError(render()); };
    await retry();
    result = { action: 'dismissedAction' }; await retry();
    assert.ok(component(render(), 'PersonInviteDialog').props.person);
    result = { action: 'sharedAction' }; await retry();
    assert.ok(component(render(), 'PersonInviteDialog').props.person);
    assert.equal(invites, 1);
    assert.equal(shares, 4);
  } finally { app.unmount(); }
});
