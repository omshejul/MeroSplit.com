import test from 'node:test';
import assert from 'node:assert/strict';
import { pushOpportunityReady } from '../src/pushInvitationRules.ts';
import { opportunity, value, harness, tick } from './pushInvitationTestHelpers.ts';

test('only a confirmed shared bill or joined group with bills on the current account is eligible', () => {
  const ready = (event: any = opportunity, row: any = value, commands: any[] = []) => pushOpportunityReady(event, 'server|one', 'session', row, commands);
  assert.equal(ready(), true);
  assert.equal(ready({ ...opportunity, expenseId: undefined }), true);
  assert.equal(
    ready(opportunity, { ...value, group: { ...value.group, expenses: [], transactions: [{ kind: 'bill', bill: { id: 'bill', deleted: false } }] } }),
    true,
  );
  for (const event of [
    null,
    { ...opportunity, owner: 'other' },
    { ...opportunity, token: 'old' },
    { ...opportunity, groupId: 'other' },
    { ...opportunity, expenseId: 'missing' },
  ])
    assert.equal(ready(event), false);
  for (const row of [
    null,
    { ...value, kind: 'private' },
    { ...value, group: { ...value.group, archived: true } },
    { ...value, group: { ...value.group, version: 0 } },
    { ...value, group: { ...value.group, expenses: [] } },
    { ...value, group: { ...value.group, expenses: [{ id: 'bill', deleted: true }] } },
  ])
    assert.equal(ready(opportunity, row), false);
  for (const state of ['pending', 'conflict']) assert.equal(ready(opportunity, value, [{ group_id: 'g', state }]), false);
  assert.equal(ready(opportunity, value, [{ group_id: 'unrelated' }]), true);
});

test('education waits for context and only an explicit Turn on tap requests system permission', async () => {
  const h = harness(); assert.equal(h.render().props.visible, false); assert.equal(h.enables, 0);
  await h.advance(); assert.equal(h.render().props.visible, true); assert.equal(h.claims, 1); assert.equal(h.enables, 0);
  h.buttons().find((b: any) => b.props.title === 'Turn on notifications').props.onPress(); await tick();
  assert.equal(h.enables, 1); assert.equal(h.render().props.visible, false); h.unmount();
});

test('Not now, dismissal and remembered choices never request permission', async () => {
  const h = harness();
  await h.advance();
  h.buttons().find((b: any) => b.props.title === 'Not now').props.onPress();
  assert.equal(h.render().props.visible, false);
  assert.equal(h.enables, 0);
  h.unmount();
  const remount = harness({ first: false });
  await remount.advance();
  assert.equal(remount.render().props.visible, false);
  assert.equal(remount.enables, 0);
  remount.unmount();
  const dismiss = harness();
  await dismiss.advance();
  dismiss.render().props.onDismiss();
  assert.equal(dismiss.render().props.visible, false);
  assert.equal(dismiss.enables, 0);
  dismiss.unmount();
});

test('web, OS denial, prior opt-in and push loading state cannot show an invitation', async () => {
  for (const state of [{ ready: false }, { enabled: true }, { optedIn: true }, { pendingOff: true }, { working: true }, { permission: 'denied' }]) {
    const h = harness();
    Object.assign(h.props.push.state, state);
    h.render();
    await h.advance();
    assert.equal(h.claims, 0);
    assert.equal(h.enables, 0);
    assert.equal(h.render().props.visible, false);
    h.unmount();
  }
  const web = harness({ os: 'web' });
  await web.advance();
  assert.equal(web.claims, 0);
  web.unmount();
});

test('keyboard and focused fields prevent interruption; leaving a route dismisses the prompt', async () => {
  const h = harness({ keyboard: true });
  await h.advance();
  assert.equal(h.claims, 0);
  h.keyboard(false);
  await h.advance();
  assert.equal(h.render().props.visible, true);
  h.props.eligible = false;
  assert.equal(h.render().props.visible, false);
  h.props.eligible = true;
  assert.equal(h.render().props.visible, false);
  h.unmount();
  const focused = harness();
  focused.focus(true);
  await focused.advance();
  assert.equal(focused.claims, 0);
  focused.unmount();
});

test('late storage results and queued Yes after account unmount cannot present or request permission', async () => {
  let finish!: (result: boolean) => void;
  const h = harness({ deferred: new Promise(resolve => { finish = resolve; }) });
  const pending = h.advance();
  h.unmount();
  finish(true);
  await pending;
  assert.equal(h.render().props.visible, false);
  assert.equal(h.enables, 0);
  const shown = harness();
  await shown.advance();
  const yes = shown.buttons().find((b: any) => b.props.title === 'Turn on notifications').props.onPress;
  shown.unmount();
  yes();
  await tick();
  assert.equal(shown.enables, 0);
});

test('registration failures close the invitation and explain retry from Settings', async () => {
  const h = harness({ failure: true });
  await h.advance();
  h.buttons().find((b: any) => b.props.title === 'Turn on notifications').props.onPress();
  await tick();
  assert.equal(h.render().props.visible, false);
  assert.match(h.notices[0], /Me → Notifications/);
  h.unmount();
});
