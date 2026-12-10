import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes, tick } from './billSimplificationFixtures.ts';

const galleryItems = [
 {id:'photo-one',name:'IMG_1456.jpg',content_type:'image/jpeg',size:593000},
 {id:'pdf-two',name:'scan-original.pdf',content_type:'application/pdf',size:1200000},
 {id:'photo-three',name:'IMG_1457.jpg',content_type:'image/jpeg',size:430000},
];

test('gallery selects and opens the exact private attachment, contains the preview and hides file metadata', () => {
  let selected = '',
    opened: any;
  const moves: any[] = [];
  const app = harness('src/AttachmentGallery.tsx', 'AttachmentGallery', {
    PrivateMediaImage: 'PrivateMediaImage',
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    useUI: () => ({ palette: {}, ui: {}, motion: { enabled: true } }),
  });
  const tree = app.render({
    session: { token: 'owner' },
    items: galleryItems,
    selectedId: 'pdf-two',
    disabled: false,
    onSelect: (id: string) => (selected = id),
    onOpen: (item: any) => (opened = item),
    onAdd() {},
  });
  assert.equal(find(tree, 'accessibilityLabel', 'Select PDF 2 of 3').props.accessibilityState.selected, true);
  find(tree, 'accessibilityLabel', 'Select Photo 3 of 3').props.onPress();
  assert.equal(selected, 'photo-three');
  find(tree, 'accessibilityLabel', 'Open PDF 2 of 3').props.onPress();
  assert.equal(opened, galleryItems[1]);
  const preview = nodes(tree).find((n) => n.type === 'PrivateMediaImage' && n.props.resizeMode === 'contain')!;
  assert.equal(preview.props.media, galleryItems[1]);
  assert.equal(preview.props.interactive, false);
  const labels = nodes(tree)
    .flatMap((n) => [...n.children, n.props.accessibilityLabel, n.props.label])
    .filter((v) => typeof v === 'string')
    .join(' ');
  assert.doesNotMatch(labels, /IMG_|scan-original|593|KB|MB/);
  const strip = nodes(tree).find((n) => n.type === 'ScrollView' && n.props.horizontal)!;
  strip.props.ref.current = { scrollTo: (v: any) => moves.push(v) };
  app.commit();
  assert.equal(moves[0].animated, true);
});

test('gallery shrinks its preview for large text and keeps selected thumbnails reachable with reduced motion', () => {
  const moves: any[] = [];
  const app = harness('src/AttachmentGallery.tsx', 'AttachmentGallery', {
    PrivateMediaImage: 'PrivateMediaImage',
    useWindowDimensions: () => ({ width: 320, height: 568, fontScale: 1.8 }),
    useUI: () => ({ palette: {}, ui: {}, motion: { enabled: false } }),
  });
  const tree = app.render({
    session: {},
    items: galleryItems,
    selectedId: 'photo-three',
    disabled: false,
    onSelect() {},
    onOpen() {},
  });
  assert.equal(nodes(tree).find((n) => n.type === 'PrivateMediaImage' && n.props.resizeMode === 'contain')!.props.size, 120);
  const strip = nodes(tree).find((n) => n.type === 'ScrollView' && n.props.horizontal)!;
  strip.props.ref.current = { scrollTo: (v: any) => moves.push(v) };
  strip.props.onContentSizeChange();
  assert.deepEqual(moves, [{ x: 152, animated: false }]);
});

test('removing the selected gallery attachment confirms without filenames and selects its next neighbour', async () => {
  const removed: string[] = [];
  const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
  const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
    accountOwner: () => 'owner',
    pendingMediaUpload: async () => null,
    request: async (_session: any, path: string, method: string) => {
      if (method === 'DELETE') {
        removed.push(path);
        return {};
      }
      return { attachments: galleryItems, can_modify: true };
    },
    PrivateMediaImage: 'PrivateMediaImage',
    RemoveMediaMenu: 'RemoveMediaMenu',
    clearMediaPreview: async () => {},
  });
  app.render(props);
  app.commit();
  await tick();
  let tree = app.render(props);
  find(tree, 'accessibilityLabel', 'Select PDF 2 of 3').props.onPress();
  tree = app.render(props);
  find(tree, 'accessibilityLabel', 'Options for PDF 2 of 3').props.onPress();
  const confirm = nodes(app.render(props)).find((node) => node.type === 'ConfirmDialog');
  assert.equal(confirm?.props.visible, true);
  assert.equal(confirm?.props.message, 'Remove this PDF from the bill?');
  confirm!.props.onConfirm();
  await tick();
  tree = app.render(props);
  assert.ok(find(tree, 'accessibilityLabel', 'Open Photo 2 of 2'));
  assert.deepEqual(removed, ['/groups/g/expenses/e/attachments/pdf-two']);
  assert.ok(!find(tree, 'title', 'Done'));
  app.unmount();
});

test('pending and read-only gallery states preserve recovery while preventing new uploads or removal', async () => {
  for (const readOnly of [false, true]) {
    const pending = {
      id: 'waiting',
      file: { name: 'PRIVATE_NAME.jpg', uri: 'file:///pending.jpg', type: 'image/jpeg', size: 777000 },
    };
    const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
      accountOwner: () => 'owner',
      pendingMediaUpload: async () => pending,
      request: async () => ({ attachments: galleryItems, can_modify: true }),
      PrivateMediaImage: 'PrivateMediaImage',
      RemoveMediaMenu: 'RemoveMediaMenu',
    });
    const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', readOnly, busy: false, onBusyChange() {} };
    app.render(props);
    app.commit();
    await tick();
    const tree = app.render(props);
    assert.ok(!find(tree, 'accessibilityLabel', 'Add attachment'));
    assert.equal(find(tree, 'title', 'Retry upload').props.disabled, readOnly);
    const local = nodes(tree).find((n) => n.type === 'LocalAttachment' && !n.props.thumbnailOnly)!;
    assert.equal(local.props.title, 'Photo waiting to upload');
    assert.equal(local.props.subtitle, 'Saved on this device');
    assert.equal(!!find(tree, 'accessibilityLabel', 'Options for Photo 1 of 3'), !readOnly);
    app.unmount();
  }
});

test('cancelling removal keeps the selected photo and removing the last photo closes the gallery', async () => {
  let deletes = 0;
  const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
    accountOwner: () => 'owner',
    pendingMediaUpload: async () => null,
    request: async (_session: unknown, _path: string, method: string) => {
      if (method === 'DELETE') deletes++;
      return { attachments: deletes ? [] : [galleryItems[0]], can_modify: true };
    },
    PrivateMediaImage: 'PrivateMediaImage',
    clearMediaPreview: async () => {},
  });
  const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
  const sheet = () => nodes(app.render(props)).find(node => node.type === 'BottomSheet')!;
  const confirm = () => nodes(sheet()).find(node => node.type === 'ConfirmDialog')!;
  app.render(props);
  app.commit();
  await tick();
  find(app.render(props), 'accessibilityLabel', 'Photos, 1 attached').props.onPress();
  find(sheet(), 'accessibilityLabel', 'Options for Photo 1 of 1').props.onPress();
  confirm().props.onCancel();
  assert.equal(sheet().props.visible, true);
  assert.equal(confirm().props.visible, false);
  assert.ok(find(sheet(), 'accessibilityLabel', 'Open Photo 1 of 1'));
  assert.equal(deletes, 0);

  find(sheet(), 'accessibilityLabel', 'Options for Photo 1 of 1').props.onPress();
  confirm().props.onConfirm();
  await tick();
  assert.equal(sheet().props.visible, false);
  assert.equal(deletes, 1);
  app.unmount();
});

test('gallery keeps the initial visible attachment when refreshed rows arrive in a different order', async () => {
  let items = galleryItems,
    opened: any;
  const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
    accountOwner: () => 'owner',
    pendingMediaUpload: async () => null,
    request: async () => ({ attachments: items, can_modify: true }),
    PrivateMediaImage: 'PrivateMediaImage',
    openPrivateMedia: async (_: any, item: any) => (opened = item),
  });
  const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', revision: 1, busy: false, onBusyChange() {} };
  app.render(props);
  app.commit();
  await tick();
  assert.ok(find(app.render(props), 'accessibilityLabel', 'Open Photo 1 of 3'));
  items = [galleryItems[2], galleryItems[1], galleryItems[0]];
  const next = { ...props, revision: 2 };
  app.render(next);
  app.commit();
  await tick();
  const tree = app.render(next);
  find(tree, 'accessibilityLabel', 'Open Photo 3 of 3').props.onPress();
  await tick();
  assert.equal(opened.id, 'photo-one');
  app.unmount();
});
