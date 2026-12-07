import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { accountOwner, ApiError, request } from '../src/api.ts';
import { consentToPush, notificationForAccount, notificationTarget, pushPermission, refreshPushDevice, unregisterPushDevice } from '../src/notifications.ts';
import type { PushPreferences } from '../src/notifications.ts';
import type { Session } from '../src/types.ts';
import { setDefaultCurrency } from '../src/currency.ts';
import { session, installation, device, initial, opted, registered, groupId, expenseId, data, group } from './notificationsTestHelpers.ts';

test('Financial push routes validate account and IDs, deleted bills and payments safely open the authorized group', async () => {
  for (const type of ['bill_updated', 'bill_deleted', 'payment_recorded', 'payment_reminder']) {
    const payload = { ...data, type, event_id: installation };
    assert.equal(notificationForAccount(session, payload), true);
    assert.equal(notificationForAccount(session, { ...payload, recipient_user_id: '2' }), false);
    assert.equal(notificationForAccount(session, { ...payload, event_id: 'invalid' }), false);
    let reads = 0;
    const target = await notificationTarget(session, payload, async <T>(_session: Session, path: string): Promise<T> => {
      reads++; assert.equal(path, `/groups/${groupId}/summary`); return group as T;
    });
    assert.equal(reads, 1);
    assert.equal(target?.expenseId, type === 'bill_updated' ? expenseId : null);
    assert.equal(await notificationTarget(session, payload, async () => { throw new ApiError(404, 'Access revoked'); }), null);
  }
});

test('Registration sends the selected display currency and financial push capability without converting stored amounts', async () => {
  setDefaultCurrency('EUR');
  try {
    await refreshPushDevice(
      session,
      opted,
      'granted',
      async () => device,
      async () => {},
      async <T>(_session: Session, _path: string, _method?: string, body?: unknown): Promise<T> => {
        assert.deepEqual(body, { ...device, bill_chat: true, ledger_updates: true, currency: 'EUR' });
        return { id: installation, enabled: true } as T;
      },
    );
  } finally { setDefaultCurrency('INR'); }
});

test('Reminder retry reuses its command after a lost response and offline never sends', async () => {
  const source = ts.createSourceFile('App.tsx', readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let declaration: ts.FunctionDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'remindPayment') declaration = node;
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(declaration);
  const sent: any[] = [], notices: string[] = [];
  let ids = 0, connected = true;
  const env = {
    perform: (work: () => Promise<void>) => work(),
    activeSessionRef: { current: session },
    selected: { group },
    isOnline: () => connected,
    pending: [],
    groupId,
    reminderRetry: { current: null },
    accountOwner,
    uuid: () => `command-${++ids}`,
    setNotice: (value: string) => notices.push(value),
    request: async (_session: Session, path: string, method: string, body: unknown) => {
      sent.push({ path, method, body });
      if (sent.length === 1) throw new Error('Response lost');
    },
  };
  const code = ts.transpile(`${declaration.getText(source)}; return remindPayment;`, { target: ts.ScriptTarget.ES2022 });
  const remind = new Function('env', `with(env){${code}}`)(env);
  const transfer = { sender: 'person', recipient: 'self', amount: '50000' };
  await assert.rejects(remind(transfer), /Response lost/);
  await remind(transfer);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(ids, 1);
  assert.equal(env.reminderRetry.current, null);
  assert.deepEqual(notices, ['Your reminder will be sent.']);
  connected = false;
  await assert.rejects(remind(transfer), /Reconnect/);
  assert.equal(sent.length, 2);
});

test('Notification permissions interpret iOS granular authorization and Android status', () => {
  for (const status of [2, 3, 4]) assert.equal(pushPermission({ status: 'denied', ios: { status } }), 'granted');
  assert.equal(pushPermission({ status: 'granted', canAskAgain: true, ios: { status: 1 } }), 'denied');
  assert.equal(pushPermission({ status: 'undetermined', ios: { status: 0 } }), 'ask');
  assert.equal(pushPermission({ status: 'granted' }), 'granted');
  assert.equal(pushPermission({ status: 'denied' }), 'denied');
  assert.equal(pushPermission({ status: 'undetermined' }), 'ask');
});

test('Android denial before the first system prompt remains requestable, while a blocked denial opens settings', () => {
  // SDK58 can return denied before POST_NOTIFICATIONS has ever been requested.
  const response = { status: 'denied', granted: false, canAskAgain: true, expires: 'never', android: { importance: 0, interruptionFilter: 1 } };
  assert.equal(pushPermission(response), 'ask');
  assert.equal(pushPermission({ ...response, canAskAgain: false }), 'denied');
});

test('Fresh and switched accounts never obtain a token or inherit another account consent', async () => {
  let tokens = 0, requests = 0, saved: PushPreferences = initial;
  const getDevice = async () => { tokens++; return device; };
  const send: typeof request = async <T>(): Promise<T> => { requests++; throw new Error('Must not contact provider or registry'); };
  const save = async (value: PushPreferences) => { saved = value; };
  await refreshPushDevice(session, initial, 'granted', getDevice, save, send);
  assert.deepEqual(saved, initial);
  await refreshPushDevice({ ...session, userId: '2' }, registered, 'granted', getDevice, save, send);
  assert.deepEqual(saved, initial); assert.equal(tokens, 0); assert.equal(requests, 0);
  await refreshPushDevice({ ...session, baseUrl: 'https://other.test' }, registered, 'granted', getDevice, save, send);
  assert.deepEqual(saved, initial);
});

test('Consent is persisted before registration, and only confirmed current-token registration becomes a binding', async () => {
  const writes: PushPreferences[] = [], calls: string[] = [];
  const save = async (value: PushPreferences) => { writes.push(structuredClone(value)); };
  const consent = await consentToPush(session, initial, save);
  assert.equal(writes[0].opted_in, true);
  assert.equal(writes[0].binding, null);
  const send: typeof request = async <T>(active: Session, path: string, method?: string, body?: unknown): Promise<T> => {
    calls.push(`${method} ${path}`);
    assert.equal(active, session);
    assert.deepEqual(body, { ...device, bill_chat: true, ledger_updates: true, currency: 'INR' });
    assert.equal(writes.length, 1);
    return { id: installation, enabled: true } as T;
  };
  const result = await refreshPushDevice(session, consent, 'granted', async () => device, save, send);
  assert.deepEqual(result.binding, device);
  assert.equal(writes.length, 2);
  assert.deepEqual(calls, [`PUT /me/push-devices/${installation}`]);
  const newer = { ...device, token: 'ExpoPushToken[rotated]' };
  await refreshPushDevice(
    session,
    result,
    'granted',
    async () => newer,
    save,
    async <T>(_active: Session, _path: string, _method?: string, body?: unknown): Promise<T> => {
      assert.deepEqual(body, { ...newer, bill_chat: true, ledger_updates: true, currency: 'INR' });
      return { id: installation, enabled: true } as T;
    },
  );
  assert.deepEqual(writes.at(-1)?.binding, newer);
});

test('A failed registration keeps consent retryable without claiming a confirmed binding', async () => {
  const writes: PushPreferences[] = [], save = async (value: PushPreferences) => { writes.push(value); };
  const failed: typeof request = async <T>(): Promise<T> => { throw new Error('Registry offline'); };
  await assert.rejects(refreshPushDevice(session, opted, 'granted', async () => device, save, failed), /Registry offline/);
  assert.equal(writes.length, 0); assert.equal(opted.binding, null);
  await assert.rejects(refreshPushDevice(session, opted, 'granted', async () => ({ ...device, token: 'raw-apns-token' }), save, failed), /unavailable/);
});

test('Permission revocation preserves confirmed choice until unregister acknowledgment and never fetches another token', async () => {
  const writes: PushPreferences[] = [], save = async (value: PushPreferences) => { writes.push(value); };
  const send: typeof request = async <T>(_active: Session, path: string, method?: string): Promise<T> => {
    assert.equal(path, `/me/push-devices/${installation}`); assert.equal(method, 'DELETE');
    assert.equal(writes[0].opted_in, true); assert.equal(writes[0].pending_off, true); assert.deepEqual(writes[0].binding, device);
    return { removed: true } as T;
  };
  const result = await refreshPushDevice(session, registered, 'denied', async () => { throw new Error('No token call when denied'); }, save, send);
  assert.deepEqual(result, initial); assert.equal(writes.length, 2);
});

test('Offline unregister retains the retry identity, expired session401 safely clears it, and a new account must consent again', async () => {
  let stored: PushPreferences = registered;
  const save = async (value: PushPreferences) => { stored = value; };
  const offline: typeof request = async <T>(): Promise<T> => { throw new Error('Unregister offline'); };
  await assert.rejects(unregisterPushDevice(session, registered, save, offline), /Unregister offline/);
  assert.equal(stored.opted_in, true);
  assert.equal(stored.pending_off, true);
  assert.equal(stored.owner, accountOwner(session));
  assert.deepEqual(stored.binding, device);
  const expired: typeof request = async <T>(): Promise<T> => { throw new ApiError(401, 'Session expired'); };
  assert.deepEqual(await unregisterPushDevice(session, stored, save, expired), initial);
  const other = { ...session, userId: '2' };
  const consent = await consentToPush(other, stored, save);
  assert.equal(consent.owner, accountOwner(other));
  assert.equal(consent.binding, null);
});
