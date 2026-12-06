import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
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
import { notificationTarget, dismissReadPushes } from '../src/notifications.ts';
import { parseNativeLink, APP_ORIGIN } from '../src/appLinks.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Session } from '../src/types.ts';
import { message, path, session, tick } from './billChatFixtures.ts';

test('Chat deeplink lands in exact conversation without accepting untrusted URL variants', () => {
  const group = 'd2c160d0-847c-4ea1-b4f7-60d06d5994c6',
    bill = '13dc400e-268e-4ab3-a905-08b357ca7850';
  assert.deepEqual(parseNativeLink(`${APP_ORIGIN}/app/groups/${group}/bills/${bill}/chat`), {
    kind: 'app',
    target: { groupId: group, expenseId: bill, chat: true },
  });
  assert.equal(parseNativeLink(`${APP_ORIGIN}/app/groups/${group}/chat`), null);
  assert.equal(parseNativeLink(`${APP_ORIGIN}.evil.test/app/groups/${group}/bills/${bill}/chat`), null);
});

test('Chat notification reconciliation never uses financial seen status or acknowledges merely displayed pushes', async () => {
  const group = 'd2c160d0-847c-4ea1-b4f7-60d06d5994c6', bill = '13dc400e-268e-4ab3-a905-08b357ca7850', event = '4b8f5680-c7c4-45ec-8a2f-842fb5854090';
  const data = { type: 'bill_chat', group_id: group, expense_id: bill, event_id: event, recipient_user_id: session.userId };
  const paths: string[] = [], dismissed: string[] = [];
  const send: typeof request = async <T>(_session: Session, path: string): Promise<T> => { paths.push(path); return { notices: [{ id: event }] } as T; };
  await dismissReadPushes(session, [{ identifier: 'chat', data }], async id => { dismissed.push(id); }, send);
  assert.ok(paths[0].startsWith('/me/chat-notifications?notice_ids=')); assert.deepEqual(dismissed, []);
  const target = await notificationTarget(session, data, async <T>() => ({ id: group, expenses: [{ id: bill, deleted: true }] }) as T);
  assert.equal(target?.expenseId, bill); assert.equal(target?.chat, true);
});

test('Account cleanup waits for an already-started send before wiping its saved text', async () => {
  const raw = new DatabaseSync(':memory:'), db = sqliteAdapter(raw); let finish!: (row: ChatMessage) => void, wiped = false;
  try {
    await migrate(db); await queueChatMessage(db, session, path, 'client', 'Synthetic text');
    const sending = sendChatMessage(db, session, path, 'client', async <T>() => new Promise<ChatMessage>(resolve => { finish = resolve; }) as Promise<T>);
    await tick();
    const deleting = flushChatWrites().then(async () => { await wipeAccount(db, accountOwner(session)); wiped = true; });
    await tick(); assert.equal(wiped, false);
    finish(message()); await sending; await deleting;
    assert.equal(wiped, true); assert.equal(await db.getFirstAsync('SELECT body FROM drafts WHERE owner=?', accountOwner(session)), null);
  } finally { raw.close(); }
});

test('update restart checkpoint blocks a failed chat write only for its account until the same work is saved', async () => {
 const raw=new DatabaseSync(':memory:'), db=sqliteAdapter(raw), active={...session,userId:'ota-write-test'}, other={...session,userId:'ota-other'};
 try {
  await migrate(db);
  const broken={...db,withExclusiveTransactionAsync:async()=>{throw Error('Synthetic disk failure');}};
  await assert.rejects(changeChatWork(broken,active,path,work=>({...work,draft:'Keep this draft'})),/disk failure/);
  await assert.rejects(flushChatWrites(accountOwner(active)),/Save your chat work/);
  await flushChatWrites(accountOwner(other));
  await changeChatWork(db,active,path,work=>({...work,draft:'Keep this draft'}));
  await flushChatWrites(accountOwner(active));
  assert.equal((await readChatWork(db,active,path)).draft,'Keep this draft');
 } finally {await flushChatWrites();raw.close();}
});

// Optimistic rows belong only to the display; confirmed server rows remain authoritative.
test('Quiet receipt merges pending bubbles without duplicating a confirmed own client ID', async () => {
  const { chatMessageRows } = await import('../src/billChat.ts');
  const own = {
    id: '91',
    client_id: 'client-a',
    sender_id: '1',
    sender: 'You',
    text: 'Hello',
    hidden: false,
    created_at: '2026-10-28T10:00:00Z',
    seen_token: 'real-token',
  };
  const pending = [
    { id: 'client-a', text: 'Hello' },
    { id: 'client-b', text: 'Next', created_at: '2026-10-28T10:01:00Z' },
  ];
  const displayed = chatMessageRows([own], pending, '1');
  assert.equal(displayed.length, 2);
  assert.equal(displayed[0].pending?.id, 'client-b');
  assert.equal(displayed[0].created_at, pending[1].created_at);
  assert.equal(displayed[0].seen_token, '');
  assert.equal(displayed[1], own);
  assert.equal(chatMessageRows([{ ...own, sender_id: '2' }], pending, '1').length, 3);
  assert.equal(chatMessageRows([], [{ id: 'legacy', text: 'Saved before this update' }], '1')[0].created_at, '');
});
