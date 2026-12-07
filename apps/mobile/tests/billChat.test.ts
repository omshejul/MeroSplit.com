import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountOwner, ApiError, request } from '../src/api.ts';
import {
  changeChatWork,
  chatPath,
  editRejectedChat,
  flushChatWrites,
  mergeChatMessages,
  queueChatMessage,
  readChatWork,
  sendChatMessage,
  startChatReads,
  visibleChatTokens,
} from '../src/billChat.ts';
import type { ChatMessage, ChatPage } from '../src/billChat.ts';
import { migrate, pendingCommands, wipeAccount } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Session } from '../src/types.ts';
import { message, path, session, tick } from './billChatFixtures.ts';

test('Immutable pending send survives restart and lost accepted response, with one message on the server', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'merosplit-chat-')), filename = join(folder, 'app.db');
  let raw = new DatabaseSync(filename), db = sqliteAdapter(raw), calls = 0;
  const accepted = new Map<string, ChatMessage>();
  const send: typeof request = async <T>(active: Session, endpoint: string, method = 'GET', body?: any): Promise<T> => {
    assert.equal(accountOwner(active), accountOwner(session)); assert.equal(endpoint, path); assert.equal(method, 'POST');
    assert.equal((await readChatWork(db, session, path)).pending[0].id, body.client_id, 'Persist before HTTP');
    accepted.set(body.client_id, { ...message('1', body.client_id), text: body.text }); calls++;
    if (calls === 1) throw Error('Lost accepted response');
    return accepted.get(body.client_id) as T;
  };
  try {
    await migrate(db); await changeChatWork(db, session, path, value => ({ ...value, draft: 'Synthetic text' }));
    await queueChatMessage(db, session, path, 'client', 'Synthetic text');
    await assert.rejects(sendChatMessage(db, session, path, 'client', send), /Lost accepted/);
    raw.close(); raw = new DatabaseSync(filename); db = sqliteAdapter(raw);
    assert.equal((await readChatWork(db, session, path)).pending[0].text, 'Synthetic text');
    assert.equal((await sendChatMessage(db, session, path, 'client', send)).id, '1');
    assert.deepEqual(await readChatWork(db, session, path), { draft: '', pending: [] });
    assert.equal(accepted.size, 1); assert.equal(calls, 2);
    assert.deepEqual(await pendingCommands(db, accountOwner(session)), []);
  } finally { await flushChatWrites(); raw.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('Typing during send, account switch and bill switch never overwrite each other', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw), other = { ...session, userId: '2' };
  let finish!: (value: ChatMessage) => void;
  try {
    await migrate(db); await queueChatMessage(db, session, path, 'client', 'Synthetic text');
    const waiting = sendChatMessage(db, session, path, 'client', async <T>() => new Promise<ChatMessage>(resolve => { finish = resolve; }) as Promise<T>);
    await tick();
    await Promise.all([
      changeChatWork(db, session, path, work => ({ ...work, draft: 'New typing' })),
      changeChatWork(db, other, path, work => ({ ...work, draft: 'Other account' })),
      changeChatWork(db, session, chatPath('group', 'second'), work => ({ ...work, draft: 'Other bill' })),
    ]);
    finish(message()); await waiting;
    assert.deepEqual(await readChatWork(db, session, path), { draft: 'New typing', pending: [] });
    assert.equal((await readChatWork(db, other, path)).draft, 'Other account');
    assert.equal((await readChatWork(db, session, chatPath('group', 'second'))).draft, 'Other bill');
    await wipeAccount(db, accountOwner(session)); assert.equal((await readChatWork(db, other, path)).draft, 'Other account');
  } finally { await flushChatWrites(); raw.close(); }
});

test('Policy/filter rejection retains text and permits explicit editing; unknown outcomes keep immutable IDs', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw);
  try {
    await migrate(db); await queueChatMessage(db, session, path, 'client', 'Synthetic text');
    await assert.rejects(sendChatMessage(db, session, path, 'client', async () => { throw new ApiError(503, 'Unknown outcome'); }));
    assert.equal((await readChatWork(db, session, path)).pending[0].rejected, false);
    await assert.rejects(editRejectedChat(db, session, path, 'client'));
    await assert.rejects(sendChatMessage(db, session, path, 'client', async () => { throw new ApiError(422, 'Policy filter rejection'); }));
    const edited = await editRejectedChat(db, session, path, 'client');
    assert.deepEqual(edited, { draft: 'Synthetic text', pending: [] });
    await assert.rejects(queueChatMessage(db, session, path, 'empty', '  '));
    assert.equal((await readChatWork(db, session, path)).draft, 'Synthetic text');
  } finally { await flushChatWrites(); raw.close(); }
});

test('Replay dedup uses stable server order including large IDs and removes hidden/blocked known rows', () => {
  const first = message('9007199254740992'), next = message('9007199254740993', 'other');
  const merged = mergeChatMessages([next], [first, next]); assert.deepEqual(merged.map(row => row.id), [first.id, next.id]);
  assert.deepEqual(mergeChatMessages(merged, [], [first.id]), [next]);
  assert.deepEqual(visibleChatTokens(merged, [first.id], true), [first.seen_token]);
  assert.deepEqual(visibleChatTokens(merged, [first.id], false), []);
  assert.deepEqual(visibleChatTokens(merged, [], true), []);
});
