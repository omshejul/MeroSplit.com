import test from 'node:test';
import assert from 'node:assert/strict';
import { button, component, prepareJoin, production, tick } from './membersComponentsFixtures.ts';

test('group invite preview never joins automatically; explicit duplicate presses join once', async () => {
  const calls: any[] = [],
    joined: string[] = [];
  let finish!: (value: any) => void;
  const app = production('GroupJoinDialog.tsx', {
    request: async (_s: any, path: string, _m: string, body: any) => {
      calls.push({ path, body });
      if (path.endsWith('preview')) return { name: 'Trip', already_member: false, version: 2, people: [] };
      return new Promise((r) => {
        finish = r;
      });
    },
  });
  const props = {
    session: { token: 'account-A', email: 'a@example.invalid' },
    token: 'synthetic-capability',
    onJoined: async (id: string) => {
      joined.push(id);
    },
    onCancel() {},
  };
  const render = () => app.render('GroupJoinDialog', props);
  render();
  await app.commit();
  let tree = render();
  assert.equal(calls.length, 1);
  assert.ok(component(tree, 'TextField'));
  assert.equal(button(tree, 'Add myself'), undefined, 'an empty person list goes directly to entering a name');
  prepareJoin(app, props);
  tree = render();
  button(tree, 'Join group').props.onPress();
  button(tree, 'Join group').props.onPress();
  await tick();
  assert.equal(calls.length, 2);
  finish({ id: 'group' });
  await tick();
  assert.deepEqual(joined, ['group']);
  app.unmount();
});

test('group join completion after account-scope unmount cannot open another account group', async () => {
  let finish!: (v: any) => void;
  let joined = 0;
  const app = production('GroupJoinDialog.tsx', {
    request: async (_s: any, p: string) =>
      p.endsWith('preview')
        ? { name: 'Trip', already_member: false, version: 2, people: [] }
        : new Promise((r) => {
            finish = r;
          }),
  });
  const props = {
    session: { token: 'account-A', email: 'a@example.invalid' },
    token: 'synthetic',
    onJoined: async () => {
      joined++;
    },
    onCancel() {},
  };
  app.render('GroupJoinDialog', props);
  await app.commit();
  prepareJoin(app, props);
  button(app.render('GroupJoinDialog', props), 'Join group').props.onPress();
  await tick();
  app.unmount();
  finish({ id: 'group' });
  await tick();
  assert.equal(joined, 0);
});
