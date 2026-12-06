import test from 'node:test';
import assert from 'node:assert/strict';
import { elements, harness, one, session, turn } from './mcpSettingsFixtures.ts';

function button(tree: unknown, title: string) {
  const value = elements(tree).find(
    (node) => (node.type === 'Button' && node.props.title === title) || (node.type === 'SettingsRow' && node.props.label === title),
  );
  assert.ok(value, title);
  return value;
}

test('Connect an assistant offers clipboard setup and a device list, with a Done action', async () => {
  const app = harness();
  let tree = app.render();
  await app.flush();
  tree = app.render();
  assert.equal(one(tree, 'SettingsRow').props.label, 'Connect an assistant');
  assert.equal(one(tree, 'KeyboardDialog').props.visible, false);
  assert.equal(app.loading.at(-1), false, 'closed settings do not show the global overlay');
  assert.equal(app.calls.length, 0, 'the closed settings row does not fetch connections');
  one(tree, 'SettingsRow').props.onPress();
  tree = app.render();
  assert.equal(one(tree, 'KeyboardDialog').props.visible, true);
  assert.equal(app.loading.at(-1), true, 'open settings register the actual pending read');
  assert.ok(
    elements(one(tree, 'ScrollBody')).some((node) => node.type === 'LoadingState' && node.props.label === 'Loading connections…'),
  );
  assert.equal(one(tree, 'KeyboardDialog').props.dismissable, true, 'loading cannot trap someone in the dialog');
  await turn();
  tree = app.render();
  assert.deepEqual(app.calls, [{ session, path: '/me/mcp', method: 'GET' }]);
  const text = elements(tree)
    .filter((node) => ['Text', 'SectionHeading'].includes(String(node.type)))
    .flatMap((node) => node.children)
    .join(' ');
  assert.doesNotMatch(text, /https:\/\/|get_account_context|Connect MeroSplit to this client/);
  assert.match(text, /Connected assistants/);
  assert.ok(elements(tree).some((node) => node.type === 'EmptyState' && node.props.message === 'No assistants connected'));
  assert.deepEqual(
    elements(tree)
      .filter((node) => node.type === 'Button')
      .map((node) => node.props.title),
    ['Copy prompt'],
  );
  button(tree, 'Copy prompt').props.onPress();
  await turn();
  tree = app.render();
  assert.deepEqual(app.copies, [
    'Connect MeroSplit to this client using the instructions at https://merosplit.com/mcp/' +
      'setup, then verify with get_account_context.',
  ]);
  assert.ok(button(tree, 'Copied'));
  one(tree, 'CloseDialogActions').props.onClose();
  assert.equal(one(app.render(), 'KeyboardDialog').props.visible, false);
  assert.equal(app.focusCount(), 1);
  app.unmount();
});

test('clipboard denial reports failure and permits retry without making a ledger request', async () => {
  const app = harness(); let tree = app.render(); await app.flush(); one(tree, 'SettingsRow').props.onPress(); await turn();
  app.copyWith(async () => { throw Error('clipboard denied'); });
  button(app.render(), 'Copy prompt').props.onPress(); await turn(); tree = app.render();
  assert.ok(one(tree, 'ErrorText').children.includes('Could not copy the prompt. Try again.'));
  assert.equal(elements(tree).some(node => node.props.title === 'Copied'), false);
  app.copyWith(async () => {}); button(tree, 'Copy prompt').props.onPress(); await turn(); tree = app.render();
  assert.ok(button(tree, 'Copied'));
  assert.equal(elements(tree).some(node => node.type === 'ErrorText'), false);
  assert.equal(app.calls.length, 1); app.unmount();
});

test('Disconnect keeps busy guards and the selected ID, then reloads devices', async () => {
  const app = harness();
  let finish!: () => void;
  app.respond(async (_active, _path, method) =>
    method === 'DELETE'
      ? new Promise<void>((resolve) => {
          finish = resolve;
        })
      : { connections: [{ id: 'client/one', client_name: 'Assistant One' }] },
  );
  let tree = app.render();
  await app.flush();
  one(tree, 'SettingsRow').props.onPress();
  await turn();
  tree = app.render();
  const disconnect = button(tree, 'Disconnect');
  assert.equal(disconnect.props.accessibilityLabel, 'Disconnect Assistant One');
  disconnect.props.onPress();
  tree = app.render();
  assert.equal(app.calls.filter((call) => call.method === 'DELETE').length, 0);
  const confirm = one(one(tree, 'KeyboardDialog'), 'ConfirmDialog');
  assert.equal(confirm.props.title, 'Disconnect Assistant One?');
  confirm.props.onConfirm();
  confirm.props.onConfirm();
  one(tree, 'KeyboardDialog').props.onDismiss();
  tree = app.render();
  assert.equal(one(tree, 'KeyboardDialog').props.visible, true);
  assert.equal(one(tree, 'KeyboardDialog').props.dismissable, false);
  assert.equal(app.focusCount(), 0);
  for (const title of ['Disconnect', 'Copy prompt']) assert.equal(button(tree, title).props.disabled, true);
  assert.deepEqual(app.busy, [true]);
  assert.equal(app.loading.at(-1), true, 'disconnect keeps the overlay until its request and refresh finish');
  assert.equal(app.calls.filter((call) => call.method === 'DELETE').length, 1);
  assert.equal(app.calls[1].path, '/me/mcp/client%2Fone');
  finish();
  await turn();
  assert.deepEqual(app.busy, [true, false]);
  assert.equal(one(app.render(), 'KeyboardDialog').props.dismissable, true);
  assert.equal(app.calls.at(-1).method, 'GET');
  assert.equal(app.loading.at(-1), false);
  app.unmount();
});
