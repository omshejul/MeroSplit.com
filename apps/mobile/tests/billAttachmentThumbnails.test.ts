import test from 'node:test';
import assert from 'node:assert/strict';
import { React, appAction, find, group, harness, nodes, payerContent, tick } from './billSimplificationFixtures.ts';

test('PDF and photo attachment rows reuse the same private thumbnail component and keep the file open action', () => {
  let opens = 0;
  for (const content_type of ['application/pdf', 'image/jpeg']) {
    const app = harness('src/BillAttachments.tsx', 'AttachmentRow', {
      PrivateMediaImage: 'PrivateMediaImage',
      mediaSize: () => '1 KB',
      useUI: () => ({ ui: {}, palette: {} }),
    });
    const item = { id: 'file', name: 'Synthetic attachment', content_type, size: 1000 };
    const tree = app.render({
      title: item.name,
      label: `Open ${item.name}`,
      subtitle: '1 KB',
      thumbnail: React.createElement('PrivateMediaImage', { session: {}, media: item }),
      disabled: false,
      onOpen: () => opens++,
      options: null,
    });
    assert.equal(nodes(tree).filter((node) => node.type === 'PrivateMediaImage').length, 1);
    assert.equal(nodes(tree).find((node) => node.type === 'PrivateMediaImage')!.props.media, item);
    find(tree, 'accessibilityLabel', 'Open Synthetic attachment').props.onPress();
  }
  assert.equal(opens, 2);
});

test('private thumbnail retries stay bounded and late results cannot replace the next account preview', async () => {
  const waiting: { resolve: (value: string) => void; reject: () => void }[] = [];
  const app = harness('src/PrivateMediaThumbnail.tsx', 'PrivateMediaThumbnail', {
    Platform: { OS: 'web' },
    Image: 'Image',
    radii: { control: 8 },
    useUI: () => ({ ui: {}, palette: {} }),
    mediaThumbnail: () =>
      new Promise<string>((resolve, reject) => waiting.push({ resolve, reject: () => reject(Error('Unavailable')) })),
  });
  const media = { id: 'file', name: 'Receipt.pdf', content_type: 'application/pdf', size: 1000 };
  const props = { session: { baseUrl: 'https://example.invalid', userId: 'a', token: 'a' }, media };
  app.render(props);
  app.commit();
  assert.equal(waiting.length, 1);
  const next = { ...props, session: { ...props.session, userId: 'b', token: 'b' } };
  app.render(next);
  app.commit();
  waiting[0].resolve('old-account-image');
  await tick();
  assert.ok(!nodes(app.render(next)).some((node) => node.type === 'Image'));
  waiting[1].resolve('new-account-image');
  await tick();
  let tree = app.render(next);
  let image = nodes(tree).find((node) => node.type === 'Image')!;
  assert.equal(image.props.source.uri, 'new-account-image');
  assert.equal(image.props.resizeMode, 'contain');
  image.props.onError();
  assert.equal(waiting.length, 3);
  waiting[2].resolve('one-refresh');
  await tick();
  tree = app.render(next);
  nodes(tree)
    .find((node) => node.type === 'Image')!
    .props.onError();
  tree = app.render(next);
  assert.equal(waiting.length, 3);
  assert.equal(find(tree, 'accessibilityLabel', 'PDF preview unavailable').type, 'View');
  assert.ok(!nodes(tree).some((node) => node.type === 'Button'), 'preview fallback must not nest a button in the file button');
  const later = { ...next, media: { ...media, id: 'next-file' } };
  app.render(later);
  app.commit();
  assert.equal(waiting.length, 4);
  app.unmount();
  waiting[3].resolve('after-unmount');
  await tick();
});

test('native thumbnail failure retains the original manual Retry on iOS and Android', async () => {
  for (const OS of ['ios', 'android']) {
    const waiting: { resolve: (value: string) => void; reject: () => void }[] = [];
    const app = harness('src/PrivateMediaThumbnail.tsx', 'PrivateMediaThumbnail', {
      Platform: { OS },
      Image: 'Image',
      radii: { control: 8 },
      useUI: () => ({ ui: {}, palette: {} }),
      mediaThumbnail: () =>
        new Promise<string>((resolve, reject) => waiting.push({ resolve, reject: () => reject(Error('Unavailable')) })),
    });
    const props = {
      session: { baseUrl: 'https://example.invalid', userId: 'owner', token: 'synthetic' },
      media: { id: 'file', name: 'Receipt.pdf', content_type: 'application/pdf' },
    };
    app.render(props);
    app.commit();
    waiting[0].reject();
    await tick();
    const retry = find(app.render(props), 'accessibilityLabel', 'Retry PDF preview');
    assert.equal(retry.type, 'Button');
    assert.equal(retry.props.accessibilityRole, 'button');
    retry.props.onPress();
    assert.equal(waiting.length, 2);
    waiting[1].resolve('native-retry-image');
    await tick();
    assert.equal(nodes(app.render(props)).find((node) => node.type === 'Image')!.props.source.uri, 'native-retry-image');
    app.unmount();
  }
});

test('web PDFs use the shared private thumbnail while web photos retain the existing cookie-protected path', () => {
  const app = harness('src/PrivateMediaImage.web.tsx', 'PrivateMediaImage', {
    Image: 'Image',
    PrivateMediaThumbnail: 'PrivateMediaThumbnail',
    browserMediaUrl: () => '/app/media/photo',
    radii: { control: 8 },
    useUI: () => ({ ui: {}, palette: {} }),
  });
  const props = { session: { userId: 'owner' }, media: { id: 'file', content_type: 'application/pdf' } };
  assert.equal(app.render(props).type, 'PrivateMediaThumbnail');
  const photo = app.render({ ...props, media: { ...props.media, content_type: 'image/jpeg' } });
  assert.equal(photo.type, 'Image');
  assert.equal(photo.props.source.uri, '/app/media/photo');
});

test('removed payer controls stay locked and changing historical amounts is still rejected', async () => {
  const existing = {
    id: 'old-bill',
    version: 3,
    description: 'Lunch',
    total: '1000',
    paid: { self: '500', other: '500' },
    shares: { self: '500', other: '500' },
    split: { mode: 'equal', values: { self: '1', other: '1' } },
    date: '2026-10-18',
    notes: '',
    category: 'general',
    deleted: false,
  };
  const editedGroup = {
    ...group,
    participants: [group.participants[0], { ...group.participants[1], removed: true }],
    expenses: [existing],
  };
  let saved = 0;
  const app = harness('src/BillForm.tsx', 'BillForm');
  const props = { group: editedGroup, expense: existing, selfId: 'self', busy: false, onSave: async () => saved++ };
  let tree = app.render(props);
  const fields = payerContent(tree);
  const controls = harness('src/BillForm.tsx', 'PayerFields').render(fields.props);
  assert.equal(find(controls, 'accessibilityLabel', 'Jordan (removed)').props.disabled, true);
  assert.equal(find(controls, 'accessibilityLabel', 'One person').props.disabled, true);
  fields.props.onChange({ payerAmounts: { self: '6.00', other: '4.00' } });
  tree = app.render(props);
  find(tree, 'title', 'Save bill').props.onPress();
  await tick();
  assert.equal(saved, 0);
  const error = nodes(app.render(props)).find(
    (node) => node.type === 'ErrorText' && node.children.join('').includes('Keep removed people'),
  );
  assert.ok(error);
});

test('cached bill/payment attribution needs no detail request, while absent records still fetch', async () => {
  const calls: string[] = [],
    active = { token: 'synthetic' };
  const env = {
    request: async (_session: any, path: string) => {
      calls.push(path);
      return path.includes('/expenses/')
        ? { id: 'other-bill', group_id: 'g', group_version: 4, added_by: 'Creator' }
        : { id: 'other-payment', group_version: 4, recorded_by_name: 'Recorder' };
    },
  };
  const saved = {
    id: 'g',
    version: 4,
    expenses: [{ id: 'bill', added_by: 'Creator' }],
    settlements: [{ id: 'payment', recorded_by_name: 'Recorder' }],
  };
  const withBill = appAction('withBill', env),
    withPayment = appAction('withPayment', env);
  assert.equal(await withBill(active, saved, 'bill'), saved);
  assert.equal(await withPayment(active, saved, 'payment'), saved);
  assert.equal(calls.length, 0);
  assert.equal((await withBill(active, saved, 'other-bill')).focused_expense.added_by, 'Creator');
  assert.equal((await withPayment(active, saved, 'other-payment')).focused_settlement.recorded_by_name, 'Recorder');
  assert.equal(calls.length, 2);
});
