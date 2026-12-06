import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/api.ts';
import { button, component, nodes, production, settings, tick } from './membersComponentsFixtures.ts';

test('unavailable group invitations show a useful exit without retrying permanent errors', async () => {
  for (const status of [403, 404]) {
    let cancelled = 0,
      requests = 0;
    const app = production('GroupJoinDialog.tsx', {
      request: async () => {
        requests++;
        throw new ApiError(status, status === 403 ? 'Ask the organizer to add you again' : 'This invite link is unavailable');
      },
    });
    const props = {
      session: { token: 'A', email: 'a@example.invalid' },
      token: 'capability',
      onJoined: async () => assert.fail('not joined'),
      onCancel() {
        cancelled++;
      },
    };
    app.render('GroupJoinDialog', props);
    await app.commit();
    const tree = app.render('GroupJoinDialog', props);
    assert.equal(button(tree, 'Refresh invite'), undefined);
    const message = component(tree, 'ErrorText').children.join('');
    assert.match(message, status === 404 ? /ask.*new link/i : /organizer/i);
    button(tree, 'Cancel').props.onPress();
    assert.equal(cancelled, 1);
    assert.equal(requests, 1);
    app.unmount();
  }
});

test('temporary group invite preview failures retry, and existing members open without choosing another identity', async () => {
  let requests = 0;
  const calls: any[] = [],
    joined: string[] = [];
  const app = production('GroupJoinDialog.tsx', {
    request: async (_session: any, path: string, _method: string, body: any) => {
      calls.push({ path, body });
      if (path.endsWith('preview')) {
        if (++requests === 1) throw Error('Could not connect');
        return { name: 'Trip', already_member: true, version: 2, people: [] };
      }
      return { id: 'group' };
    },
  });
  const props = {
    session: { token: 'A', email: 'a@example.invalid' },
    token: 'capability',
    onJoined: async (id: string) => {
      joined.push(id);
    },
    onCancel() {},
  };
  app.render('GroupJoinDialog', props);
  await app.commit();
  button(app.render('GroupJoinDialog', props), 'Refresh invite').props.onPress();
  app.render('GroupJoinDialog', props);
  await app.commit();
  const tree = app.render('GroupJoinDialog', props);
  assert.equal(component(tree, 'TextField'), undefined);
  assert.equal(calls.length, 2);
  button(tree, 'Open group').props.onPress();
  await tick();
  assert.deepEqual(calls[2].body, { token: 'capability', command_id: 'id-1' });
  assert.deepEqual(joined, ['group']);
  app.unmount();
});

test('empty group invite starts with the account name and allows editing without returning to an empty picker', async () => {
  const calls: any[] = [];
  let cancelled = 0;
  const app = production('GroupJoinDialog.tsx', {
    request: async (_session: any, path: string, _method: string, body: any) => {
      calls.push({ path, body });
      return { name: 'Trip', already_member: false, version: 2, people: [] };
    },
  });
  const props = {
    session: { token: 'A', email: 'a@example.invalid', displayName: 'Alex' },
    token: 'capability',
    onJoined: async () => assert.fail('not joined'),
    onCancel() {
      cancelled++;
    },
  };
  app.render('GroupJoinDialog', props);
  await app.commit();
  let tree = app.render('GroupJoinDialog', props);
  assert.equal(component(tree, 'TextField').props.value, 'Alex');
  assert.ok(button(tree, 'Join group'));
  assert.equal(calls.length, 1, 'showing the name does not join');
  component(tree, 'ScreenHeader').props.onBack();
  assert.equal(cancelled, 1);
  assert.equal(calls.length, 1);
  app.unmount();
});

test('Simplify is group-wide, available to active members and disabled only for pending payments or starting balances', async () => {
  const app=settings();
  app.group.can_change_simplify=true;
  app.group.balances={a:"-50000",b:"50000"};
  app.group.transfers=[{sender:"a",recipient:"b",amount:"50000"}];
  let control=component(app.render(),'SwitchRow');
  assert.equal(control.props.value,true); assert.equal(control.props.disabled,false);
  control.props.onValueChange(false); await tick();
  assert.deepEqual(app.calls.at(-1),{path:'/simplify',body:{simplify_debts:false,version:1}});
  app.group.can_change_simplify=false;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.group.can_change_simplify=true; app.group.owner_id=2;
  control=component(app.render(),'SwitchRow'); assert.equal(control.props.disabled,false);
  control.props.onValueChange(true); await tick();
  assert.equal(app.calls.at(-1)?.path,'/simplify');
  app.group.participants[0].removed=true;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.group.participants[0].removed=false; app.group.participants[0].user_id=null;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.unmount();
});

test('personal shared-link invitations have no approval step, including old pending claims', () => {
  const app = production('PersonInviteDialog.tsx', { CloseDialogActions: 'CloseDialogActions' });
  const invitation = { id: 'pending', participant_id: 'friend', claimant_id: 2, claimant_email: 'friend@example.invalid', approved: false, revoked: false };
  let revoked = false;
  const props = { person: { id: 'friend', name: 'Harshit' }, invites: [invitation], busy: false, canInvite: true,
    canEditContact: false, canRename: true, canRemove: true, onRevoke: (value: unknown) => { assert.equal(value, invitation); revoked = true; } };
  const tree = app.render('PersonInviteDialog', props);
  assert.equal(component(tree, 'Dialog.Title').children[0], 'Invite Harshit');
  assert.equal(button(tree, 'Approve request'), undefined);
  assert.ok(nodes(tree).some(node => node.type === 'SettingsRow' && node.props.label === 'Share invite link'));
  button(tree, 'Revoke invite').props.onPress(); assert.equal(revoked, true);
  const joined = app.render('PersonInviteDialog', { ...props, person: { ...props.person, user_id: 2 }, invites: [{ ...invitation, approved: true }] });
  assert.equal(component(joined, 'Dialog.Title').children[0], 'Manage Harshit');
  assert.equal(button(joined, 'Approve request'), undefined);
});
