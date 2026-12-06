import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('receipt tile opens the attachment sheet and keeps confirmed counts separate from pending files', async () => {
  for (const pending of [null, { id: 'pending', file: { name: 'Pending.jpg', uri: 'file:///pending.jpg' } }]) {
    const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
      accountOwner: () => 'owner',
      pendingMediaUpload: async () => pending,
      request: async () => ({
        attachments: [{ id: 'receipt', name: 'Receipt.jpg', content_type: 'image/jpeg', size: 1000 }],
        can_modify: true,
      }),
      PrivateMediaImage: 'PrivateMediaImage',
      RemoveMediaMenu: 'RemoveMediaMenu',
      mediaSize: () => '1 KB',
    });
    const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
    app.render(props);
    app.commit();
    await tick();
    let tree = app.render(props);
    const action = find(tree, 'accessibilityLabel', pending ? 'Attachments, 1 saved file, needs attention' : 'Attachments, 1 file');
    assert.ok(action);
    assert.equal(action.props.disabled, false);
    assert.equal(nodes(tree).find((n) => n.type === 'PrivateMediaImage' && n.props.size === 64)!.props.interactive, false);
    assert.equal(nodes(tree).find((n) => n.type === 'BottomSheet')!.props.visible, false);
    action.props.onPress();
    tree = app.render(props);
    assert.equal(nodes(tree).find((n) => n.type === 'BottomSheet')!.props.visible, true);
    assert.ok(find(tree, 'accessibilityLabel', 'Open Photo 1 of 1'));
    if (pending) assert.ok(nodes(tree).some((n) => n.type === 'Text' && n.children.includes('!')));
    nodes(tree)
      .find((n) => n.type === 'BottomSheet')!
      .props.onDismiss();
    assert.equal(nodes(app.render(props)).find((n) => n.type === 'BottomSheet')!.props.visible, false);
    assert.ok(!find(tree, 'title', 'Done'));
    app.unmount();
  }
});

test('empty receipt tile opens source choices before the file picker; cancellation and busy states do not reveal a sheet', async () => {
  let picks = 0;
  const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
    Platform: { OS: 'web' },
    accountOwner: () => 'owner',
    pendingMediaUpload: async () => null,
    request: async () => ({ attachments: [], can_modify: true }),
    pickMedia: async () => {
      picks++;
      return null;
    },
  });
  const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
  app.render(props);
  app.commit();
  await tick();
  let tree = app.render(props);
  find(tree, 'accessibilityLabel', 'Add attachment').props.onPress();
  assert.equal(picks, 0);
  find(app.render(props), 'accessibilityLabel', 'Choose file').props.onPress();
  await tick();
  tree = app.render(props);
  assert.equal(picks, 1);
  assert.equal(nodes(tree).find((n) => n.type === 'BottomSheet')!.props.visible, false);
  find(app.render({ ...props, busy: true }), 'accessibilityLabel', 'Add attachment').props.onPress();
  await tick();
  assert.equal(picks, 1);
  app.unmount();
});

test('rejected picker input opens recovery feedback without increasing the confirmed attachment count', async () => {
  const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
    Platform: { OS: 'web' },
    accountOwner: () => 'owner',
    pendingMediaUpload: async () => null,
    request: async () => ({ attachments: [], can_modify: true }),
    pickMedia: async () => {
      throw Error('Choose a still image.');
    },
  });
  const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
  app.render(props);
  app.commit();
  await tick();
  find(app.render(props), 'accessibilityLabel', 'Add attachment').props.onPress();
  find(app.render(props), 'accessibilityLabel', 'Choose file').props.onPress();
  await tick();
  const tree = app.render(props);
  assert.equal(nodes(tree).find((n) => n.type === 'BottomSheet')!.props.visible, true);
  assert.ok(find(tree, 'accessibilityLabel', 'Attachments, 0 saved files, needs attention'));
  assert.ok(nodes(tree).some((n) => n.children.includes('Choose a still image.')));
  app.unmount();
});
