import test from 'node:test';
import assert from 'node:assert/strict';
import * as members from '../src/members.ts';
import { harness, nodes, tick } from './billSimplificationFixtures.ts';

const inviteGroup = {
  id: 'imported-group',
  name: 'Imported trip',
  owner_id: 1,
  version: 1,
  participants: [
    { id: 'owner', name: 'Om', user_id: 1 },
    { id: 'imported-person', name: 'Asha' },
  ],
  balances: { owner: '500', 'imported-person': '-500' },
  expenses: [{ id: 'existing-bill' }],
  settlements: [],
  invites: [],
};

function memberPanel(onAction: (path: string, body: any) => Promise<any>, group: any = inviteGroup) {
  let ids = 0;
  const app = harness('src/MembersScreen.tsx', 'MemberSettings', {
    ...members,
    Avatar: 'Avatar',
    IconAction: 'IconAction',
    Disclosure: 'Disclosure',
    GroupMembershipActions: 'GroupMembershipActions',
    EmailField: 'EmailField',
    SendInviteDialog: 'SendInviteDialog',
    Crypto: { randomUUID: () => `command-${++ids}` },
    setTimeout: () => 0,
    clearTimeout() {},
  });
  const props = { group, selfId: 'owner', busy: false, onAction, onMembership() {} };
  const row = (tree: any) => nodes(tree).find((node) => node.props.person?.id === 'imported-person' && node.props.onInvite)!;
  const dialog = (tree: any) => nodes(tree).find((node) => node.props.onEmail && node.props.onSave && 'person' in node.props)!;
  app.render(props);
  app.commit();
  return {
    app,
    props,
    row,
    dialog,
    open(email: string) {
      row(app.render(props)).props.onInvite();
      nodes(app.render(props))
        .find((node) => node.type === 'PersonInviteDialog')!
        .props.onEmail();
      dialog(app.render(props)).props.onEmail(email);
      return dialog(app.render(props));
    },
  };
}

test(
  'Existing imported person email saves before invitation, uses the refreshed callback ' +
    'and preserves ID/history with stale original group props',
  async () => {
    const calls: any[] = [];
    let finish!: (value: any) => void;
    const panel = memberPanel(async (path, body) => {
      calls.push({ path, body });
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    panel.open(' ASHA@Example.invalid ').props.onSave();
    await tick();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].path, '/participants/imported-person/contact');
    assert.deepEqual(calls[0].body, { command_id: 'command-1', email: 'asha@example.invalid' });
    assert.equal(panel.dialog(panel.app.render(panel.props)).props.working, true);
    const freshAction = async (path: string, body: any) => {
      calls.push({ path, body, fresh: true });
      return {
        id: inviteGroup.id,
        version: 3,
        linked_participant_ids: [],
        invite: { id: body.command_id, state: 'sent', retry_after: 60 },
      };
    };
    const before = JSON.stringify(inviteGroup);
    panel.app.render({ ...panel.props, onAction: freshAction });
    finish({ id: inviteGroup.id, version: 2 });
    await tick();
    assert.equal(calls.length, 1, 'saving a contact does not send');
    nodes(panel.app.render({ ...panel.props, onAction: freshAction }))
      .find((node) => node.type === 'SendInviteDialog')!
      .props.onSend();
    await tick();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].path, '/participants/imported-person/email-invite');
    assert.equal(calls[1].fresh, true);
    assert.equal(JSON.stringify(inviteGroup), before);
    const tree = panel.app.render(panel.props);
    assert.equal(panel.dialog(tree).props.person, undefined);
    assert.equal(
      nodes(tree).some((node) => node.type === 'Text' && node.children.includes('Invitation sent')),
      false,
    );
    assert.equal(
      nodes(tree).find((node) => node.type === 'SendInviteDialog')!.props.visible,
      false,
      'the explicit Send action already authorized this invitation',
    );
    panel.app.unmount();
  },
);

test('Unknown contact save retries the same command and never sends before accepted contact acknowledgment', async () => {
  const calls: any[] = [];
  const panel = memberPanel(async (path, body) => {
    calls.push({ path, body });
    if (calls.length === 1) throw Error('Response lost');
    return path.endsWith('/contact')
      ? { id: inviteGroup.id, version: 2 }
      : {
          id: inviteGroup.id,
          version: 3,
          linked_participant_ids: [],
          invite: { id: body.command_id, state: 'sending', retry_after: 60 },
        };
  });
  panel.open('bad address').props.onSave();
  await tick();
  assert.equal(calls.length, 0);
  panel.dialog(panel.app.render(panel.props)).props.onEmail('asha@example.invalid');
  panel.dialog(panel.app.render(panel.props)).props.onSave();
  await tick();
  assert.equal(calls.length, 1);
  assert.ok(panel.dialog(panel.app.render(panel.props)).props.person);
  assert.match(panel.dialog(panel.app.render(panel.props)).props.feedback.text, /Response lost/);
  assert.equal(panel.dialog(panel.app.render(panel.props)).props.feedback.error, true);
  panel.dialog(panel.app.render(panel.props)).props.onSave();
  await tick();
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls.length, 2, 'accepted contact still needs Send confirmation');
  nodes(panel.app.render(panel.props))
    .find((node) => node.type === 'SendInviteDialog')!
    .props.onSend();
  await tick();
  assert.equal(calls.length, 3);
  const feedback = nodes(panel.app.render(panel.props)).find((node) => node.type === 'SendInviteDialog')!.props;
  assert.match(feedback.error, /Could not confirm.*press Send to check/);
  assert.doesNotMatch(feedback.error, /Invitation sent to/);
  panel.app.unmount();
});

test('Failed invitation retains its UUID across explicit retry and reload', async () => {
  const calls: any[] = [];
  let fail = true;
  const action = async (path: string, body: any) => {
    calls.push({ path, body });
    return path.endsWith('/contact')
      ? { id: inviteGroup.id, version: 2 }
      : {
          id: inviteGroup.id,
          version: 3,
          linked_participant_ids: [],
          invite: { id: body.command_id, state: fail ? 'failed' : 'sent', retry_after: 0 },
        };
  };
  const panel = memberPanel(action);
  panel.open('asha@example.invalid').props.onSave();
  await tick();
  const prompt = () => nodes(panel.app.render(panel.props)).find((node) => node.type === 'SendInviteDialog')!;
  assert.equal(calls.length, 1);
  prompt().props.onSend();
  await tick();
  const invitationId = calls[1].body.command_id;
  assert.match(prompt().props.error, /Could not send/);
  fail = false;
  prompt().props.onSend();
  await tick();
  assert.deepEqual(calls[2], calls[1]);
  assert.equal(prompt().props.visible, false);
  panel.app.unmount();
  const savedGroup = {
    ...inviteGroup,
    participants: [inviteGroup.participants[0], { ...inviteGroup.participants[1], email: 'asha@example.invalid' }],
    invites: [
      {
        id: invitationId,
        participant_id: 'imported-person',
        intended_email: 'asha@example.invalid',
        send_state: 'sending',
        revoked: false,
        approved: false,
      },
    ],
  };
  const reload = memberPanel(action, savedGroup);
  reload.row(reload.app.render(reload.props)).props.onInvite();
  nodes(reload.app.render(reload.props))
    .find((node) => node.type === 'PersonInviteDialog')!
    .props.onEmail();
  nodes(reload.app.render(reload.props))
    .find((node) => node.type === 'SendInviteDialog')!
    .props.onSend();
  await tick();
  assert.equal(calls.at(-1).body.command_id, invitationId);
  assert.ok(calls.every((call) => call.path.includes('imported-person')));
  reload.app.unmount();
});

test('Invitation never follows unaccepted contact, unmounted account or newly archived/claimed/removed group person', async () => {
  for (const change of ['unaccepted', 'unmounted', 'archived', 'claimed', 'removed', 'owner', 'email']) {
    const calls: string[] = [];
    let finish!: (value: any) => void;
    const panel = memberPanel(async (path) => {
      calls.push(path);
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    panel.open('asha@example.invalid').props.onSave();
    await tick();
    if (change === 'unmounted') panel.app.unmount();
    else if (change !== 'unaccepted')
      panel.app.render({
        ...panel.props,
        group: {
          ...inviteGroup,
          archived: change === 'archived',
          owner_id: change === 'owner' ? 2 : 1,
          participants: [
            inviteGroup.participants[0],
            {
              ...inviteGroup.participants[1],
              user_id: change === 'claimed' ? 2 : null,
              removed: change === 'removed',
              email: change === 'email' ? 'other@example.invalid' : '',
            },
          ],
        },
      });
    finish({ id: change === 'unaccepted' ? 'wrong-group' : inviteGroup.id, version: 2 });
    await tick();
    assert.equal(calls.length, 1, change);
    panel.app.unmount();
  }
});

test('Person dialog keeps invite permissions and nonzero removal guard with the person', () => {
  const panel = memberPanel(async () => ({}));
  panel.row(panel.app.render(panel.props)).props.onInvite();
  const dialog = nodes(panel.app.render(panel.props)).find((node) => node.type === 'PersonInviteDialog')!;
  assert.equal(dialog.props.canInvite, true);
  assert.match(dialog.props.removeReason, /Settle their balance/);
  assert.equal(
    nodes(panel.app.render({ ...panel.props, group: { ...inviteGroup, owner_id: 2 } })).find(
      (node) => node.type === 'PersonInviteDialog',
    )!.props.canInvite,
    true,
  );
  for (const patch of [
    { archived: true },
    { participants: [{ ...inviteGroup.participants[0], removed: true }, inviteGroup.participants[1]] },
  ]) {
    const tree = panel.app.render({ ...panel.props, group: { ...inviteGroup, ...patch } });
    assert.equal(nodes(tree).find((node) => node.type === 'PersonInviteDialog')!.props.canInvite, false);
  }
  panel.app.unmount();
});
