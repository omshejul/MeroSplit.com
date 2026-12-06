import test from 'node:test';
import assert from 'node:assert/strict';
import type { Group } from '../src/types.ts';
import { button, component, nodes, production, settings, tick } from './membersComponentsFixtures.ts';

test('Member rows have one Invite action regardless of delivery state, with a separate Review action for a claim', () => {
  const app = production('MembersScreen.tsx'),
    group: Group = {
      id: 'group',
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
  const person = { id: 'person', name: 'Noor', email: 'noor@example.invalid', user_id: null };
  let opens = 0;
  for (const state of ['sent', 'failed', 'sending']) {
    group.invites = [
      {
        id: 'invite',
        participant_id: person.id,
        intended_email: person.email,
        send_state: state,
        approved: false,
        revoked: false,
        claimant_id: null,
        claimant_email: null,
      },
    ];
    const tree = app.render('MemberRow', {
      group,
      person,
      selfId: 'self',
      canManage: true,
      disabled: false,
      onInvite: () => opens++,
    });
    button(tree, 'Invite').props.onPress();
    assert.equal(button(tree, 'Send'), undefined);
  }
  assert.equal(opens, 3);
  group.invites = [
    {
      id: 'claim',
      participant_id: person.id,
      approved: false,
      revoked: false,
      claimant_id: 2,
      claimant_email: 'noor@example.invalid',
    },
  ];
  assert.equal(
    button(app.render('MemberRow', { group, person, selfId: 'self', canManage: true, disabled: true }), 'Invite').props.disabled,
    true,
  );
});

test('guest name edit waits for confirmation, preserves failed draft and retries one command', async () => {
  let resolve!: (value: any) => void, reject!: (error: Error) => void;
  const panel = settings(false, async () => new Promise((yes, no) => { resolve = yes; reject = no; }));
  let tree = await panel.add('');
  const member = nodes(tree).find(node => node.type?.name === 'MemberRow' && node.props.person.id !== 'self')!;
  member.props.onInvite(); tree = panel.render(); component(tree, 'PersonInviteDialog').props.onRename(); tree = panel.render();
  assert.equal(component(tree, 'EditNameDialog').props.name, 'Noor');
  component(tree, 'EditNameDialog').props.onName('Noor updated'); tree = panel.render();
  component(tree, 'EditNameDialog').props.onSave(); component(tree, 'EditNameDialog').props.onSave(); await tick();
  const writes = () => panel.calls.filter(call => call.path.endsWith('/name'));
  assert.equal(writes().length, 1); assert.equal(panel.group.participants[1].name, 'Noor');
  assert.equal(component(panel.render(), 'EditNameDialog').props.disabled, true);
  reject(Error('Offline')); await tick(); tree = panel.render();
  assert.equal(component(tree, 'EditNameDialog').props.name, 'Noor updated');
  assert.equal(component(tree, 'EditNameDialog').props.feedback.error, true);
  component(tree, 'EditNameDialog').props.onSave(); await tick();
  assert.equal(writes().length, 2); assert.equal(writes()[0].body.command_id, writes()[1].body.command_id);
  resolve({ id: panel.group.id, version: ++panel.group.version }); await tick();
  assert.equal(component(panel.render(), 'EditNameDialog').props.person, undefined);
  assert.equal(panel.calls.filter(call => call.path.endsWith('/email-invite')).length, 0);
  panel.unmount();
});

test('guest name save is blocked when the person joins or is removed while the dialog is open', async () => {
  for (const change of ['joined', 'removed', 'archived']) {
    const panel = settings(); let tree = await panel.add('');
    nodes(tree).find(node => node.type?.name === 'MemberRow' && node.props.person.id !== 'self')!.props.onInvite();
    component(panel.render(), 'PersonInviteDialog').props.onRename();
    tree = panel.render(); component(tree, 'EditNameDialog').props.onName('Changed');
    if (change === 'joined') panel.group.participants[1].user_id = 2;
    else if (change === 'removed') panel.group.participants[1].removed = true;
    else panel.group.archived = true;
    tree = panel.render(); const dialog = component(tree, 'EditNameDialog');
    assert.equal(dialog.props.unavailable, true); assert.equal(dialog.props.disabled, false, 'Cancel remains available'); dialog.props.onSave(); await tick();
    assert.equal(panel.calls.filter(call => call.path.endsWith('/name')).length, 0);
    panel.unmount();
  }
});

test('shared group creation starts solo and keeps optional person emails aligned', () => {
  const output:any[]=[];const app=production('CreateGroupForm.tsx',{Form:'Form', useUI: () => ({ ui: {}, motion: { enabled: false } })});
  const render=()=>app.render('CreateGroupForm',{direct:false,busy:false,onCreate:(v:any)=>output.push(v)});
  let tree=render();assert.equal(nodes(tree).filter(n=>n.type==='EmailField').length,0);
  nodes(tree).find(n=>n.props.label==='Group name')!.props.onChangeText('Trip');
  tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[0].people,[]);
  button(tree,'Add person (optional)').props.onPress();tree=render();
  nodes(tree).find(n=>n.props.label==='Person 1')!.props.onChangeText('Noor');
  nodes(tree).find(n=>n.props.label==='Email (optional)')!.props.onChangeText('noor@example.invalid');
  tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[1].emails,['noor@example.invalid']);
  button(tree,'Remove person 1').props.onPress();tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[2].people,[]);app.unmount();
});
