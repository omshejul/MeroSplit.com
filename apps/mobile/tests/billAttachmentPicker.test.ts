import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('accepted attachment action reuses one load/picker path and preserves permission/limit/pending guards', async () => {
  let reads = 0,
    picks = 0,
    uploads = 0;
  const session = { token: 'owner-a' },
    props = { session, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
  const make = async (items: any[] = [], canModify = true, pending: any = null) => {
    const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
      Platform: { OS: 'web' },
      accountOwner: () => 'owner-a',
      getDatabase: async () => ({}),
      pendingMediaUpload: async () => pending,
      request: async () => {
        reads++;
        return { attachments: items, can_modify: canModify };
      },
      pickMedia: async (photo: boolean) => {
        assert.equal(photo, false);
        picks++;
        return null;
      },
      stageMediaUpload: async () => {
        uploads++;
        throw Error('Upload boundary blocked');
      },
      PrivateMediaImage: 'PrivateMediaImage',
      RemoveMediaMenu: 'RemoveMediaMenu',
      mediaSize: () => '1 KB',
    });
    app.render(props);
    app.commit();
    await tick();
    return app;
  };
  const app = await make();
  let tree = app.render(props);
  app.commit();
  assert.equal(reads, 1);
  assert.equal(
    nodes(tree).find((node) => node.type === 'BottomSheet' && node.props.title === 'Photos & documents')!.props.visible,
    false,
  );
  find(tree, 'accessibilityLabel', 'Photos, 0 attached').props.onPress();
  assert.equal(picks, 0);
  find(app.render(props), 'accessibilityLabel', 'Choose file').props.onPress();
  await tick();
  assert.equal(picks, 1);
  assert.equal(uploads, 0);
  assert.equal(reads, 1);
  tree = app.render({ ...props, busy: true });
  find(tree, 'accessibilityLabel', 'Photos, 0 attached').props.onPress();
  await tick();
  assert.equal(picks, 1);
  find(app.render({ ...props, readOnly: true }), 'accessibilityLabel', 'Photos, 0 attached').props.onPress();
  assert.notEqual(nodes(app.render({ ...props, readOnly: true })).find((node) => node.type === 'Menu')?.props.visible, true);
  for (const [items, canModify, pending] of [
    [[], false, null],
    [[], true, { file: { name: 'Retained pending file' } }],
    [Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: 'Synthetic.pdf', content_type: 'application/pdf' })), true, null],
  ] as any[]) {
    const guarded = await make(items, canModify, pending);
    const tile = find(guarded.render(props), 'accessibilityLabel', `Photos, ${items.length} attached`);
    tile.props.onPress();
    assert.notEqual(nodes(guarded.render(props)).find((node) => node.type === 'Menu')?.props.visible, true);
    guarded.unmount();
  }
  assert.equal(picks, 1);
  assert.equal(uploads, 0);
});
