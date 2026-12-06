import test from 'node:test';
import assert from 'node:assert/strict';
import type { Group } from '../src/types.ts';
import { component, nodes, production, settings } from './membersComponentsFixtures.ts';

test('Add person closes for linked accounts and name-only contacts, without a success caption or an email request', async () => {
  for (const [linked, email] of [[true, 'noor@example.invalid'], [false, '']] as const) {
    const app = settings(linked);
    try {
      const tree = await app.add(email);
      assert.equal(component(tree, 'AddPersonDialog').props.visible, false);
      assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
      assert.equal(app.calls.length, 1, 'duplicate Add taps must use one accepted command');
      assert.equal(nodes(tree).some(node => node.props.feedback?.text.includes('Person added')), false);
    } finally { app.unmount(); }
  }
});

test('cancel restores the browser trigger and reopens the same controlled draft', async () => {
  let focused = 0;
  const trigger = { focus: () => focused++ };
  const app = production('MembersScreen.tsx', {
    Platform: { OS: 'web' },
    document: { querySelector: () => trigger, addEventListener() {}, removeEventListener() {} },
  });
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
  let addPersonRequest = 0;
  const render = () =>
    app.render('MemberSettings', {
      group,
      selfId: 'self',
      busy: false,
      addPersonRequest,
      onMembership() {},
      onAction: async () => {
        throw Error('Cancel must not save');
      },
    });
  try {
    render();
    await app.commit();
    addPersonRequest++;
    render();
    await app.commit();
    component(render(), 'AddPersonDialog').props.onName('Retained draft');
    component(render(), 'AddPersonDialog').props.onClose();
    assert.equal(component(render(), 'AddPersonDialog').props.visible, false);
    assert.equal(focused, 1);
    addPersonRequest++;
    render();
    await app.commit();
    const reopened = component(render(), 'AddPersonDialog');
    assert.equal(reopened.props.visible, true);
    assert.equal(reopened.props.name, 'Retained draft');
  } finally {
    app.unmount();
  }
});
