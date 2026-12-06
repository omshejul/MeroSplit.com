import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner, ApiError, request } from '../src/api.ts';
import * as chat from '../src/billChat.ts';
import { migrate } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Session } from '../src/types.ts';
import { button, component, find, message, nodes, page, session, tick } from './billChatComponentsFixtures.ts';

test('First-post consent stays explicit and repeated Send taps queue only one immutable message', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    posts: any[] = [];
  const send: typeof request = async <T,>(_active: Session, path: string, method?: string, body?: any): Promise<T> => {
    if (method === 'POST' && path.endsWith('/chat')) {
      posts.push(body);
      return { ...message('3'), client_id: body.client_id, sender_id: '1', text: body.text } as T;
    }
    return { accepted: true } as T;
  };
  const app = component(db, send);
  try {
    await migrate(db);
    app.render();
    await app.commit();
    app.page({ ...page([]), policy_accepted: false });
    let tree = app.render();
    await app.commit();
    const composer = nodes(tree).find((node) => typeof node.type === 'function' && node.type.name === 'ChatComposer')!;
    composer.props.onChange('My preserved draft');
    tree = app.render();
    await app.commit();
    const input = nodes(tree).find((node) => typeof node.type === 'function' && node.type.name === 'ChatComposer')!;
    input.props.onSend();
    input.props.onSend();
    tree = app.render();
    await app.commit();
    assert.equal(posts.length, 0);
    assert.equal((await chat.readChatWork(db, session, chat.chatPath('group', 'bill'))).draft, 'My preserved draft');
    assert.ok(button(tree, 'Agree'));
    button(tree, 'Agree').props.onPress();
    button(tree, 'Agree').props.onPress();
    await tick();
    tree = app.render();
    await app.commit();
    assert.equal(posts.length, 1);
    assert.deepEqual((await chat.readChatWork(db, session, chat.chatPath('group', 'bill'))).pending, []);
  } finally {
    app.unmount();
    await chat.flushChatWrites();
    raw.close();
  }
});

test('A native foreground reader recovering connection retries the saved message without relying on browser online events', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  let online = false,
    posts = 0;
  const send: typeof request = async <T,>(_session: Session, path: string, method?: string, body?: any): Promise<T> => {
    if (method === 'POST' && path.endsWith('/chat')) {
      posts++;
      if (!online) throw Error('Offline');
      return { ...message('3'), client_id: body.client_id, sender_id: '1', text: body.text } as T;
    }
    return { seen: 1 } as T;
  };
  const app = component(db, send);
  try {
    await migrate(db);
    await chat.queueChatMessage(db, session, chat.chatPath('group', 'bill'), 'retry-id', 'Saved offline text');
    app.render();
    await app.commit();
    app.page(page([]));
    app.render();
    await app.commit();
    await tick();
    assert.equal(posts, 1);
    assert.equal((await chat.readChatWork(db, session, chat.chatPath('group', 'bill'))).pending.length, 1);
    app.fail(Error('Read connection lost'));
    app.render();
    await app.commit();
    online = true;
    app.page(page([]));
    app.render();
    await app.commit();
    await tick();
    assert.equal(posts, 2);
    assert.deepEqual((await chat.readChatWork(db, session, chat.chatPath('group', 'bill'))).pending, []);
  } finally {
    app.unmount();
    await chat.flushChatWrites();
    raw.close();
  }
});

test('A failed visible ACK retries on foreground refresh with the same visible IDs and deduplicates after success', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), calls: any[] = []; let fail = true;
  const send: typeof request = async <T>(_active: Session, path: string, _method?: string, body?: unknown): Promise<T> => {
    if (path.endsWith('/seen')) { calls.push(body); if (fail) throw Error('Transient ACK failure'); }
    return { seen: 1 } as T;
  };
  const app = component(db, send);
  try {
    await migrate(db); app.render(); await app.commit(); app.page(page([message('1'), message('2')]));
    let tree = app.render(); await app.commit();
    find(tree, 'FlatList').props.onViewableItemsChanged({ viewableItems: [{ isViewable: true, item: message('1') }] });
    app.render(); await app.commit(); assert.equal(calls.length, 1);
    fail = false; app.page(page([])); app.render(); await app.commit();
    assert.deepEqual(calls, [{ tokens: ['visible-token-1'] }, { tokens: ['visible-token-1'] }]);
    app.page(page([])); app.render(); await app.commit(); assert.equal(calls.length, 2);
    // A failed ACK that is no longer visible must not be retried by a refresh.
    fail = true; tree = app.render();
    find(tree, 'FlatList').props.onViewableItemsChanged({ viewableItems: [{ isViewable: true, item: message('2') }] });
    app.render(); await app.commit(); assert.equal(calls.length, 3);
    find(tree, 'FlatList').props.onViewableItemsChanged({ viewableItems: [] });
    app.render(); await app.commit(); fail = false; app.page(page([])); app.render(); await app.commit();
    assert.equal(calls.length, 3);
  } finally { app.unmount(); await chat.flushChatWrites(); raw.close(); }
});

test('Temporary browser chat warns only for unsent text and removes its beforeunload guard after clearing or leaving', async () => {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw),
    listeners = new Set<(event: any) => void>(),
    changed: boolean[] = [];
  const app = component(db, async <T,>() => ({ seen: 1 }) as T, {
    Platform: { OS: 'web' },
    storageIsDurable: () => false,
    window: {
      addEventListener: (name: string, fn: any) => {
        assert.equal(name, 'beforeunload');
        listeners.add(fn);
      },
      removeEventListener: (_name: string, fn: any) => listeners.delete(fn),
    },
  });
  try {
    await migrate(db);
    app.render({ online: false, onUnsentChange: (unsent: boolean) => changed.push(unsent) });
    await app.commit();
    let tree = app.render({ online: false, onUnsentChange: (unsent: boolean) => changed.push(unsent) });
    await app.commit();
    assert.equal(listeners.size, 0);
    const composer = () => nodes(tree).find((node) => typeof node.type === 'function' && node.type.name === 'ChatComposer')!;
    composer().props.onChange('Temporary unsent text');
    tree = app.render({ online: false, onUnsentChange: (unsent: boolean) => changed.push(unsent) });
    await app.commit();
    assert.equal(listeners.size, 1);
    assert.ok(nodes(tree).some((node) => node.children.includes('Unsent text lasts only in this tab.')));
    assert.ok(!nodes(tree).some((node) => node.children.includes('Offline. Your draft stays here.')));
    let prevented = false;
    const event = {
      preventDefault: () => {
        prevented = true;
      },
      returnValue: undefined as unknown,
    };
    [...listeners][0](event);
    assert.equal(prevented, true);
    assert.equal(event.returnValue, '');
    composer().props.onChange('');
    tree = app.render({ online: false, onUnsentChange: (unsent: boolean) => changed.push(unsent) });
    await app.commit();
    assert.equal(listeners.size, 0);
    composer().props.onChange('Another draft');
    app.render({ online: false, onUnsentChange: (unsent: boolean) => changed.push(unsent) });
    await app.commit();
    assert.equal(listeners.size, 1);
    app.unmount();
    assert.equal(listeners.size, 0);
    assert.deepEqual(changed, [false, true, false, true]);
  } finally {
    app.unmount();
    await chat.flushChatWrites();
    raw.close();
  }
});
