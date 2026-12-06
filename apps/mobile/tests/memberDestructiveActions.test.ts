import test from 'node:test';
import assert from 'node:assert/strict';
import { button, component, production, settings, tick } from './membersComponentsFixtures.ts';

test('Archive uses the destructive dialog and writes only after confirmation', async () => {
  const app = settings();
  try {
    button(app.render(), 'Archive group').props.onPress();
    let dialog = component(app.render(), 'ConfirmDialog');
    assert.equal(dialog.props.visible, true);
    assert.equal(dialog.props.action, 'Archive group');
    assert.equal(app.calls.length, 0);
    dialog.props.onCancel();
    assert.equal(component(app.render(), 'ConfirmDialog').props.visible, false);
    button(app.render(), 'Archive group').props.onPress();
    dialog = component(app.render(), 'ConfirmDialog');
    dialog.props.onConfirm();
    await tick();
    assert.deepEqual(app.calls, [{ path: '/archive', body: { archived: true } }]);
  } finally {
    app.unmount();
  }
});

test('Previous balance agreement opens inside the balance dialog and confirms the current record', () => {
  const app = production('PreviousBalances.tsx', { formatMoney: (value: string) => value, NoticeBanner: 'NoticeBanner' });
  const opening = { id: 'opening', balances: { self: '-500' }, source: 'Splitwise', cutoff: '2026-10-29', acknowledgments: {}, accepted: false };
  const props = { group: { participants: [{ id: 'self', name: 'You', user_id: 1 }], opening_balance: opening }, selfId: 'self', disabled: false };
  const agreed: string[] = [];
  const render = (group = props.group) => app.render('PreviousBalances', { ...props, group, onAgree: (id: string) => agreed.push(id) });

  button(render(), 'I agree to my previous balance').props.onPress();
  const confirmation = component(component(render(), 'DetailDialog'), 'ConfirmDialog');
  assert.equal(confirmation.props.visible, true);
  assert.equal(component(render({ ...props.group, opening_balance: { ...opening, id: 'new' } }), 'ConfirmDialog').props.visible, false);
  confirmation.props.onCancel();
  assert.deepEqual(agreed, []);
  button(render(), 'I agree to my previous balance').props.onPress();
  component(component(render(), 'DetailDialog'), 'ConfirmDialog').props.onConfirm();
  assert.deepEqual(agreed, ['opening']);
});

test('Discard saved change opens inside its saved-changes detail dialog', () => {
  const app = production('AccountRecovery.tsx');
  const command = { command_id: 'saved', group_id: 'unknown', body: { description: 'Dinner' }, state: 'pending' };
  const discarded: string[] = [];
  const props = { commands: [command], groups: [], onDiscard: (value: typeof command) => discarded.push(value.command_id) };
  const detail = () => component(app.render('SavedChanges', props), 'DetailDialog');
  component(detail(), 'SavedCommandRow').props.onDiscard(command);
  const overridden = detail();
  assert.equal(component(overridden, 'ConfirmDialog'), undefined);
  const { children: confirmation, onDismiss } = overridden.props.replacement;
  assert.equal(confirmation.props.visible, true);
  assert.equal(confirmation.props.embedded, true);
  onDismiss();
  assert.equal(detail().props.replacement, undefined);
  component(detail(), 'SavedCommandRow').props.onDiscard(command);
  assert.deepEqual(discarded, []);
  detail().props.replacement.children.props.onConfirm();
  assert.deepEqual(discarded, ['saved']);
});

test('Legacy recovery confirms inside the selected group dialog', () => {
  const app = production('AccountRecovery.tsx', { PersonSelectionList: 'PersonSelectionList' });
  const group = { id: 'earlier', name: 'Trip', expenses: [], participants: [] };
  let recovered = 0;
  const props = { group, email: 'owner@example.invalid', selected: 'person', onRecover: () => recovered++ };
  const detail = () => component(app.render('LegacyGroupRecovery', props), 'DetailDialog');
  button(detail(), 'Recover these records').props.onPress();
  const confirmation = component(detail(), 'ConfirmDialog');
  assert.equal(confirmation.props.visible, true);
  assert.match(confirmation.props.message, /owner@example\.invalid/);
  assert.equal(recovered, 0);
  confirmation.props.onConfirm();
  assert.equal(recovered, 1);
});
