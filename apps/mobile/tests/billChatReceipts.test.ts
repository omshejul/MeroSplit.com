import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, request } from '../src/api.ts';
import * as chat from '../src/billChat.ts';
import { migrate } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Session } from '../src/types.ts';
import { button, component, find, message, nodes, page, session, tick } from './billChatComponentsFixtures.ts';

test('Quiet receipt keeps the same bubble key across server confirmation and excludes optimistic rows from read ACKs', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), calls: any[] = [];
  let confirm!: (value: any) => void;
  const send: typeof request = async <T>(_session: Session, path: string, _method?: string, body?: any): Promise<T> => {
    calls.push({ path, body });
    if (path.endsWith('/chat')) return new Promise(resolve => { confirm = resolve; });
    return { seen: 1 } as T;
  };
  const app = component(db, send);
  const composer = (tree: any) => nodes(tree).find(node => node.type?.name === 'ChatComposer')!;
  try {
    await migrate(db); app.render(); await app.commit(); app.page(page([]));
    let tree = app.render(); await app.commit();
    const scrolls: any[] = [];
    let initial = find(tree, 'FlatList'); initial.props.ref.current = { scrollToOffset: (value: any) => scrolls.push(value) };
    initial.props.onContentSizeChange(320, 80);
    initial.props.onScrollBeginDrag(); initial.props.onScroll({ nativeEvent: { contentOffset: { y: 200 } } });
    composer(tree).props.onChange('Yes, ₹200 each.'); tree = app.render(); await app.commit();
    composer(tree).props.onSend(); await tick(); tree = app.render(); await app.commit();
    let flat = find(tree, 'FlatList'), row = flat.props.data[0];
    flat.props.onContentSizeChange(320, 160);
    assert.deepEqual(scrolls.at(-1), { offset: 0, animated: false }, 'first local message positions the empty history immediately');
    flat.props.onContentSizeChange(320, 180);
    assert.deepEqual(scrolls.at(-1), { offset: 0, animated: true }, 'sending follows the pending bubble without waiting for confirmation');
    assert.equal(row.pending.text, 'Yes, ₹200 each.');
    assert.equal(flat.props.inverted, true);
    const key = flat.props.keyExtractor(row);
    const pendingView = app.row({ ...flat.props.renderItem({ item: row, index: 0 }).props });
    assert.ok(nodes(pendingView).some(node => node.type === 'Icon' && node.props.name === 'history'));
    assert.ok(!nodes(pendingView).some(node => node.props.title === 'Retry'));
    assert.equal(composer(tree).props.disabled, false);
    flat.props.onViewableItemsChanged({ viewableItems: [{ isViewable: true, item: row }] });
    tree = app.render(); await app.commit();
    assert.equal(calls.length, 1, 'A local bubble must never emit a seen request');
    composer(tree).props.onChange('A new draft');
    confirm({ ...message('99'), client_id: row.client_id, sender_id: session.userId, text: row.text });
    await tick(); tree = app.render(); await app.commit();
    flat = find(tree, 'FlatList'); row = flat.props.data[0];
    assert.equal(flat.props.data.length, 1); assert.equal(row.pending, undefined);
    assert.equal(flat.props.keyExtractor(row), key);
    assert.equal(composer(tree).props.text, 'A new draft');
    const savedView = app.row({ ...flat.props.renderItem({ item: row, index: 0 }).props });
    assert.ok(nodes(savedView).some(node => node.type === 'Icon' && node.props.name === 'check'));
    assert.ok(nodes(savedView).some(node => node.props.accessibilityLabel === 'Sent'));
  } finally { app.unmount(); await chat.flushChatWrites(); raw.close(); }
});

test('Quiet receipt keeps failure/retry beside its bubble and reuses the immutable client ID', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), ids: string[] = []; let fail = true;
  const send: typeof request = async <T>(_session: Session, path: string, _method?: string, body?: any): Promise<T> => {
    if (path.endsWith('/chat')) {
      ids.push(body.client_id);
      if (fail) throw Error('Connection lost before confirmation');
      return { ...message('101'), client_id: body.client_id, sender_id: session.userId, text: body.text } as T;
    }
    return { seen: 1 } as T;
  };
  const app = component(db, send);
  try {
    await migrate(db); app.render(); await app.commit(); app.page(page([])); let tree = app.render(); await app.commit();
    const compose = () => nodes(tree).find(node => node.type?.name === 'ChatComposer')!;
    compose().props.onChange('Saved message'); tree = app.render(); await app.commit(); compose().props.onSend();
    await tick(); await chat.flushChatWrites(); await tick(); tree = app.render(); await app.commit();
    const flat = find(tree, 'FlatList'), row = flat.props.data[0], rendered = flat.props.renderItem({ item: row, index: 0 });
    const bubble = app.row(rendered.props);
    assert.ok(nodes(bubble).some(node => node.props.accessibilityLabel === 'Not confirmed'));
    assert.ok(button(bubble, 'Retry'));
    assert.ok(!find(tree, 'BottomSafeArea').children.some((node: any) => node?.type === 'ScrollView'));
    fail = false; rendered.props.onRetry(); await tick(); tree = app.render(); await app.commit();
    assert.deepEqual(ids, ['synthetic-client-uuid', 'synthetic-client-uuid']);
    assert.equal(find(tree, 'FlatList').props.data.length, 1);
    assert.equal(find(tree, 'FlatList').props.data[0].pending, undefined);
  } finally { app.unmount(); await chat.flushChatWrites(); raw.close(); }
});

test('Quiet receipt labels offline and rejected messages without claiming they were sent', () => {
  const raw = new DatabaseSync(':memory:'), app = component(sqliteAdapter(raw), async <T>() => ({}) as T);
  const pending = { id: 'client', text: 'Unsent', error: 'Unknown network outcome' };
  const row = chat.chatMessageRows([], [pending], session.userId)[0];
  try {
    const offline = app.row({ message: row, own: true, active: false, showDate: false, online: false });
    assert.ok(nodes(offline).some(node => node.props.accessibilityLabel === 'Waiting for connection'));
    assert.ok(!nodes(offline).some(node => node.props.title === 'Retry'));
    const rejected = app.row({ message: { ...row, pending: { ...pending, rejected: true } }, own: true, active: true, showDate: false, online: false });
    assert.ok(button(rejected, 'Edit message'));
    assert.ok(nodes(rejected).some(node => node.props.accessibilityLabel === 'Not sent'));
  } finally { app.unmount(); raw.close(); }
});

for (const motion of [true, false]) test(`Chat follows new messages smoothly only when appropriate, motion=${motion}`, async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), scrolls: any[] = [];
  const app = component(db, async <T>() => ({ seen: 1 }) as T, {
    useUI: () => ({ ui: { error: { lineHeight: 22 } }, palette: {}, motion: { enabled: motion } }),
  });
  try {
    await migrate(db); let tree = app.render(); await app.commit();
    let flat = find(tree, 'FlatList'); flat.props.ref.current = { scrollToOffset: (v: any) => scrolls.push(v) };
    flat.props.onContentSizeChange(320, 0);
    app.page(page([message('1')])); tree = app.render(); await app.commit(); flat = find(tree, 'FlatList'); flat.props.onContentSizeChange(320, 100);
    assert.equal(scrolls.at(-1).animated, false, 'initial history is positioned immediately');
    app.page(page([message('2')])); tree = app.render(); await app.commit(); flat = find(tree, 'FlatList'); flat.props.onContentSizeChange(320, 200);
    assert.equal(scrolls.at(-1).animated, motion, 'new incoming message follows smoothly');
    flat.props.onScroll({ nativeEvent: { contentOffset: { y: 180 } } }); const following = scrolls.length;
    app.page(page([message('25')])); tree = app.render(); await app.commit(); flat = find(tree, 'FlatList'); flat.props.onContentSizeChange(320, 240);
    assert.equal(scrolls.length, following + 1, 'messages arriving during programmatic scrolling keep following');
    flat.props.onScrollBeginDrag(); flat.props.onScroll({ nativeEvent: { contentOffset: { y: 300 } } }); const before = scrolls.length;
    app.page(page([message('3')])); tree = app.render(); await app.commit(); flat = find(tree, 'FlatList'); flat.props.onContentSizeChange(320, 200);
    assert.equal(scrolls.length, before, 'incoming message cannot pull the reader away');
    assert.ok(button(tree, 'New messages')); button(tree, 'New messages').props.onPress();
    assert.deepEqual(scrolls.at(-1), { offset: 0, animated: motion });
  } finally { app.unmount(); await chat.flushChatWrites(); raw.close(); }
});

test('initial history shows placeholders, then only confirmed empty history shows suggestions', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    app = component(db, async <T,>() => ({ seen: 1 }) as T);
  const empty = (tree: any) => find(tree, 'FlatList').props.ListEmptyComponent;
  const has = (tree: any, type: string): boolean =>
    !!tree &&
    typeof tree === 'object' &&
    (tree.type === type || tree.type?.name === type || (tree.children ?? []).flat(Infinity).some((child: any) => has(child, type)));
  try {
    await migrate(db);
    assert.ok(has(empty(app.render()), 'ChatLoadingState'));
    await app.commit();
    assert.ok(has(empty(app.render()), 'ChatLoadingState'));
    app.page(page([]));
    const known = app.render();
    assert.equal(has(empty(known), 'ChatLoadingState'), false);
    assert.ok(has(empty(known), 'ChatEmptyState'));
  } finally {
    app.unmount();
    raw.close();
  }
});

test('failed, offline and background history do not claim to still be loading', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    app = component(db, async <T,>() => ({ seen: 1 }) as T);
  const has = (tree: any): boolean =>
    !!tree && typeof tree === 'object' && (tree.type === 'ChatLoadingState' || (tree.children ?? []).flat(Infinity).some(has));
  try {
    await migrate(db);
    app.render();
    await app.commit();
    app.fail(Error('History unavailable'));
    assert.equal(has(find(app.render(), 'FlatList').props.ListEmptyComponent), false);
    assert.equal(has(find(app.render({ online: false }), 'FlatList').props.ListEmptyComponent), false);
    assert.equal(has(find(app.render({ active: false }), 'FlatList').props.ListEmptyComponent), false);
  } finally {
    app.unmount();
    raw.close();
  }
});
