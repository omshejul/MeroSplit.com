import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes } from './billSimplificationFixtures.ts';
import { notificationPanel } from './billSettingsFixtures.ts';

test('shared radio uses the same indicator and preserves native web keyboard behavior', () => {
  let choices = 0;
  const props = {
    label: 'Weekly',
    value: 'weekly',
    group: 'statement-frequency',
    selected: true,
    disabled: false,
    onPress: () => choices++,
  };
  const web = harness('src/RadioChoice.web.tsx', 'RadioChoice', {
    appFontFamily: '"Stack Sans Text", system-ui, sans-serif',
    useUI: () => ({ palette: {} }),
  }).render(props);
  const input = nodes(web).find((node) => node.type === 'input')!;
  assert.equal(web.type, 'label');
  assert.equal(input.props.type, 'radio');
  assert.equal(input.props.checked, true);
  assert.equal(input.props.name, props.group);
  input.props.onChange();
  assert.equal(choices, 1);
  assert.ok(nodes(web).some(node => node.props.role === 'radio' && node.props.checked === true) ||
    nodes(web).some(node => node.props['aria-hidden'] && node.props.className === 'mero-radio-indicator'));
  const native = harness('src/RadioChoice.tsx', 'RadioChoice', { ListRow: 'ListRow' }).render(props);
  assert.equal(native.type, 'ListRow');
  assert.equal(native.props.accessibilityRole, 'radio');
  assert.equal(native.props.accessibilityState.checked, true);
});

test('the notification dialog uses the shared long-list height cap', () => {
  for (const [os, height] of [['web', 900], ['web', 667], ['web', 500], ['native', 900]] as const) {
    const { app, props } = notificationPanel({ expense_updates: true, email_reminders: true });
    app.env.Platform.OS = os; app.env.useWindowDimensions = () => ({ height });
    const tree = app.render(props);
    const body = nodes(tree).find(node => node.type === 'DialogScrollBody')!;
    assert.equal(body.props.longList, true);
    assert.equal(body.props.maxHeight, undefined);
    app.unmount();
  }
});

test('One member action opens name, email and removal controls inside a dialog', () => {
  const app = harness('src/PersonInviteDialog.tsx', 'PersonInviteDialog', { SettingsRow: 'SettingsRow' });
  let edits = 0,
    invitations = 0;
  const tree = app.render({
    person: { id: 'other', name: 'Asha' },
    invites: [],
    busy: false,
    canInvite: true,
    canRename: true,
    canRemove: true,
    removeReason: 'Settle their balance before removing them.',
    onRename() {
      edits++;
    },
    onEmail() {
      invitations++;
    },
  });
  find(tree, 'label', 'Edit name').props.onPress();
  find(tree, 'label', 'Send email invite').props.onPress();
  assert.equal(edits, 1);
  assert.equal(invitations, 1);
  assert.equal(find(tree, 'title', 'Remove person').props.disabled, true);
});
