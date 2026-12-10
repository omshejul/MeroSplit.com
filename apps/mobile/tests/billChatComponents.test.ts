import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, request } from '../src/api.ts';
import * as chat from '../src/billChat.ts';
import { migrate } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { ChatPage, ChatMessage } from '../src/billChat.ts';
import type { Session } from '../src/types.ts';
import { button, component, find, message, nodes, page } from './billChatComponentsFixtures.ts';

test('the bill chat banner limits the linked bill title to two lines', () => {
  const billTitle = 'Beachside dinner with everyone after the long drive';
  const tree = component(null, request).render({ billTitle, onOpenBill() {} });
  const title = nodes(tree).find(node => node.type === 'Text' && node.children.includes(billTitle))!;
  assert.equal(title.props.numberOfLines, 2);
  assert.equal(title.props.ellipsizeMode, 'tail');
});

test('Production screen acknowledges actual foreground viewable rows, never the page fetch or background callbacks', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    calls: { path: string; body: any; signal?: AbortSignal }[] = [];
  const send: typeof request = async <T,>(
    _active: Session,
    path: string,
    _method?: string,
    body?: unknown,
    _type?: 'json' | 'text',
    signal?: AbortSignal,
  ): Promise<T> => {
    calls.push({ path, body, signal });
    return { seen: 1 } as T;
  };
  const app = component(db, send);
  try {
    await migrate(db);
    const empty = app.render();
    assert.equal(find(empty, 'FlatList').props.inverted, false);
    await app.commit();
    app.page(page([message('1'), message('2')]));
    let tree = app.render();
    await app.commit();
    assert.equal(calls.length, 0);
    const flat = find(tree, 'FlatList');
    assert.equal(flat.props.inverted, true);
    assert.equal(flat.props.viewabilityConfig.minimumViewTime, 500);
    flat.props.onViewableItemsChanged({ viewableItems: [{ isViewable: true, item: message('1') }] });
    tree = app.render();
    await app.commit();
    assert.deepEqual(calls[0].body, { tokens: ['visible-token-1'] });
    app.render({ active: false });
    await app.commit();
    flat.props.onViewableItemsChanged({ viewableItems: [{ isViewable: true, item: message('2') }] });
    app.render({ active: false });
    await app.commit();
    assert.equal(calls.length, 1);
    assert.equal(app.counts().stops, 1);
    app.render();
    await app.commit();
    assert.equal(app.counts().starts, 2);
    assert.deepEqual(calls[1].body, { tokens: ['visible-token-2'] });
  } finally {
    app.unmount();
    await chat.flushChatWrites();
    raw.close();
  }
});

test('Older-history reader receives a New messages action and keeps rendered data stable until choosing it', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    app = component(db, async <T,>() => ({ seen: 1 }) as T);
  try {
    await migrate(db);
    app.render();
    await app.commit();
    app.page(page([message('1'), message('2')]));
    let tree = app.render();
    await app.commit();
    const flat = find(tree, 'FlatList');
    flat.props.onScroll({
      nativeEvent: { contentOffset: { y: 200 }, contentSize: { height: 1000 }, layoutMeasurement: { height: 500 } },
    });
    app.page(page([message('3')]));
    tree = app.render();
    await app.commit();
    assert.ok(button(tree, 'New messages'));
    assert.deepEqual(
      find(tree, 'FlatList').props.data.map((row: ChatMessage) => row.id),
      ['2', '1'],
    );
    button(tree, 'New messages').props.onPress();
    tree = app.render();
    await app.commit();
    assert.deepEqual(
      find(tree, 'FlatList').props.data.map((row: ChatMessage) => row.id),
      ['3', '2', '1'],
    );
    app.page(page([message('0')]), true);
    tree = app.render();
    await app.commit();
    assert.deepEqual(
      find(tree, 'FlatList').props.data.map((row: ChatMessage) => row.id),
      ['3', '2', '1', '0'],
    );
  } finally {
    app.unmount();
    await chat.flushChatWrites();
    raw.close();
  }
});
