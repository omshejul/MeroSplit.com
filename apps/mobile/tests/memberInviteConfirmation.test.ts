import test from 'node:test';
import assert from 'node:assert/strict';
import { button, component, nodes, production, settings, tick } from './membersComponentsFixtures.ts';

test('An unknown email gets an explicit confirmation; Cancel keeps the already accepted person and sends nothing', async () => {
  const app = settings();
  try {
    let tree = await app.add(' Noor@Example.invalid ');
    const prompt = component(tree, 'SendInviteDialog');
    assert.equal(prompt.props.visible, true); assert.equal(prompt.props.email, 'noor@example.invalid');
    assert.equal(app.calls.length, 1); assert.equal(app.group.participants.length, 2);
    prompt.props.onCancel(); tree = app.render(); await app.commit();
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
    assert.equal(app.calls.length, 1); assert.equal(app.group.participants[1].email, 'noor@example.invalid');
  } finally { app.unmount(); }
});

test('iOS waits for Add person to dismiss before presenting an invitation', async () => {
  const app = settings(false, undefined, 'ios');
  try {
    const tree = await app.add();
    const add = component(tree, 'AddPersonDialog');
    assert.equal(add.props.visible, false);
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
    add.props.onDismissed();
    assert.equal(component(app.render(), 'SendInviteDialog').props.visible, true);
    assert.equal(app.calls.length, 1);
  } finally { app.unmount(); }
});

test('Confirmed Send runs once and closes quietly for either accepted delivery or a newly existing account', async () => {
  for (const linked of [false, true]) {
    const app = settings(false, async (_path, body) => ({ id: 'group', version: 3, linked_participant_ids: linked ? [app.group.participants[1].id] : [],
      ...(!linked && { invite: { id: body.command_id, state: 'sent', retry_after: 60 } }) }));
    try {
      let tree = await app.add(), prompt = component(tree, 'SendInviteDialog');
      prompt.props.onSend(); prompt.props.onSend(); await tick(); tree = app.render(); await app.commit();
      assert.equal(app.calls.length, 2); assert.match(app.calls[1].path, /\/email-invite$/);
      assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
      assert.equal(component(tree, 'SendInviteDialog').props.error, '');
    } finally { app.unmount(); }
  }
});

test('Uncertain sends retain their command and cooldown without an automatic retry or countdown label', async () => {
  let fail = true;
  const app = settings(false, async (_path, body) => {
    if (fail) throw new Error('Connection lost. Press Send to check.');
    return { id: 'group', version: 3, linked_participant_ids: [], invite: { id: body.command_id, state: 'sent', retry_after: 60 } };
  });
  try {
    let tree = await app.add(); component(tree, 'SendInviteDialog').props.onSend(); await tick(); tree = app.render(); await app.commit();
    assert.equal(component(tree, 'SendInviteDialog').props.visible, true);
    assert.match(component(tree, 'SendInviteDialog').props.error, /Connection lost/);
    component(tree, 'SendInviteDialog').props.onSend(); tree = app.render(); await app.commit(); assert.equal(app.calls.length, 2);
    for (let i = 0; i < 60; i++) { app.timer(); tree = app.render(); await app.commit(); }
    assert.equal(app.calls.length, 2, 'cooldown expiry must not deliver automatically');
    fail = false; component(tree, 'SendInviteDialog').props.onSend(); await tick(); tree = app.render();
    assert.equal(app.calls.length, 3); assert.deepEqual(app.calls[1], app.calls[2]);
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
  } finally { app.unmount(); }
});

test('Reusable invitation dialog wraps the full email and keeps Send, Cancel, error and busy boundaries explicit', async () => {
  const app = production('SendInviteDialog.tsx');
  let sends = 0,
    cancels = 0;
  const props = {
    visible: true,
    email: 'very.long.recipient.name@example.invalid',
    busy: false,
    error: 'Check your connection, then press Send.',
    onSend: () => sends++,
    onCancel: () => cancels++,
  };
  try {
    const tree = app.render('SendInviteDialog', props);
    await app.commit();
    assert.equal(component(tree, 'KeyboardDialog').props.dismissable, true);
    const body = nodes(tree).find((node) => node.type === 'Text')!;
    assert.equal(body.children.join(''), `Send an invite to ${props.email}?`);
    assert.equal(body.props.numberOfLines, undefined, 'long email must wrap');
    assert.equal(component(tree, 'DialogError').props.message, props.error);
    button(tree, 'Send').props.onPress();
    component(tree, 'CancelDialogActions').props.onCancel();
    assert.equal(sends, 1);
    assert.equal(cancels, 1);
    const busy = app.render('SendInviteDialog', { ...props, busy: true });
    await app.commit();
    assert.equal(button(busy, 'Sending…').props.disabled, true);
    assert.equal(component(busy, 'CancelDialogActions').props.disabled, true);
    assert.equal(component(busy, 'KeyboardDialog').props.dismissable, false);
  } finally {
    app.unmount();
  }
});
