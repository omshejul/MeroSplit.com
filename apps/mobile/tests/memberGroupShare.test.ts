import test from 'node:test';
import assert from 'node:assert/strict';
import type { Group } from '../src/types.ts';
import { button, nodes, prepareJoin, production, settings, tick } from './membersComponentsFixtures.ts';

test('uncertain group link receipt is not shareable and retries the same command', async () => {
 let accepted=false;
 const panel=settings(false,async(path,body)=>path==='/invite-link'&&accepted?{id:'group',version:2,url:'https://merosplit.com/j/'+'a'.repeat(32)}:{});
 let tree=panel.render();button(tree,'Copy group link').props.onPress();await tick();tree=panel.render();
 assert.equal(nodes(tree).some(n=>n.props.title==='Share link'),false);
 accepted=true;button(tree,'Copy group link').props.onPress();await tick();
 assert.equal(nodes(panel.render()).some(n=>n.props.title==='Share link'),false);
 assert.equal(panel.toasts.at(-1), 'Link copied');
 const calls=panel.calls.filter(c=>c.path==='/invite-link');assert.equal(calls.length,2);assert.equal(calls[0].body.command_id,calls[1].body.command_id);
 panel.unmount();
});

test('group link and join command IDs are lazy and retained through uncertain retries', async () => {
  let ids = 0;
  const crypto = { randomUUID: () => `lazy-${++ids}` };
  const members = production('MembersScreen.tsx', { Crypto: crypto });
  const group: Group = {
    id: 'group',
    name: 'Trip',
    owner_id: 1,
    version: 1,
    participants: [{ id: 'self', name: 'You', user_id: 1 }],
    expenses: [],
    settlements: [],
    balances: {},
    transfers: [],
    activity: [],
  };
  const writes: any[] = [];
  const props = {
    group,
    selfId: 'self',
    busy: false,
    onMembership() {},
    onAction: async (_path: string, body: any) => {
      writes.push(body);
      throw Error('Unknown response');
    },
  };
  for (let i = 0; i < 3; i++) members.render('MemberSettings', props);
  assert.equal(ids, 0, 'ordinary renders do not consume command IDs');
  button(members.render('MemberSettings', props), 'Copy group link').props.onPress();
  await tick();
  button(members.render('MemberSettings', props), 'Copy group link').props.onPress();
  await tick();
  assert.equal(ids, 1);
  assert.deepEqual(
    writes.map((v) => v.command_id),
    ['lazy-1', 'lazy-1'],
  );
  members.unmount();
  const joins: any[] = [];
  const dialog = production('GroupJoinDialog.tsx', {
    Crypto: crypto,
    request: async (_session: any, path: string, _method: string, body: any) => {
      if (path.endsWith('preview')) return { name: 'Trip', already_member: false, version: 2, people: [] };
      joins.push(body);
      throw Error('Unknown response');
    },
  });
  const joinProps = {
    session: { token: 'account-a', email: 'a@example.invalid' },
    token: 'synthetic',
    onJoined: async () => {},
    onCancel() {},
  };
  dialog.render('GroupJoinDialog', joinProps);
  await dialog.commit();
  dialog.render('GroupJoinDialog', joinProps);
  assert.equal(ids, 1);
  prepareJoin(dialog, joinProps);
  for (let i = 0; i < 2; i++) {
    button(dialog.render('GroupJoinDialog', joinProps), i === 0 ? 'Join group' : 'Try again').props.onPress();
    await tick();
  }
  assert.equal(ids, 2);
  assert.deepEqual(
    joins.map((v) => v.command_id),
    ['lazy-2', 'lazy-2'],
  );
  dialog.unmount();
});

test('Copy link uses the platform helper, exposes no URL and reports clipboard failure truthfully', async () => {
  for (const platform of ['native', 'web']) {
    let fail = true;
    const copied: string[] = [],
      commands: string[] = [];
    const url = 'https://merosplit.com/j/' + 'b'.repeat(32);
    const app = production('MembersScreen.tsx', {
      Platform: { OS: platform },
      copyText: async (value: string | Promise<string>) => {
        copied.push(await value);
        if (fail) throw Error(url);
      },
    });
    const group: Group = {
      id: 'group',
      name: 'Trip',
      owner_id: 1,
      version: 2,
      participants: [{ id: 'self', name: 'You', user_id: 1 }],
      expenses: [],
      settlements: [],
      balances: {},
      transfers: [],
      activity: [],
    };
    const props = {
      group,
      selfId: 'self',
      busy: false,
      onMembership() {},
      onAction: async (_path: string, body: any) => {
        commands.push(body.command_id);
        return { id: 'group', version: 2, url };
      },
    };
    button(app.render('MemberSettings', props), 'Copy group link').props.onPress();
    await tick();
    let tree = app.render('MemberSettings', props);
    assert.equal(app.toasts.at(-1), 'Could not copy link. Try again.');
    assert.ok(!JSON.stringify(tree).includes(url));
    fail = false;
    button(tree, 'Copy group link').props.onPress();
    await tick();
    tree = app.render('MemberSettings', props);
    assert.deepEqual(copied, [url, url]);
    assert.equal(commands[0], commands[1]);
    assert.equal(app.toasts.at(-1), 'Link copied');
    assert.ok(!JSON.stringify(tree).includes(url));
    assert.equal(
      nodes(tree).some((n) => n.props.title === 'Share link'),
      false,
    );
    app.unmount();
  }
});
