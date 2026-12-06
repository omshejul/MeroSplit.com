import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, request } from '../src/api.ts';
import { dismissReadPushes, notificationForAccount, notificationTarget } from '../src/notifications.ts';
import type { Session } from '../src/types.ts';
import { session, installation, groupId, expenseId, data, group } from './notificationsTestHelpers.ts';

const membership = { type: 'group_membership', recipient_user_id: '1', group_id: groupId, event_id: `membership:${installation}:1` };

test('Push taps fetch only the authorized current-account group and select an existing bill', async () => {
  const send: typeof request = async <T>(active: Session, path: string, method = 'GET'): Promise<T> => {
    assert.equal(active, session); assert.equal(path, `/groups/${groupId}/summary`); assert.equal(method, 'GET'); return group as T;
  };
  assert.deepEqual(await notificationTarget(session, data, send), { group, expenseId });
  const missing = { ...group, expenses: [] };
  assert.deepEqual(await notificationTarget(session, data, async <T>(): Promise<T> => missing as T), { group: missing, expenseId: null });
  const deleted = { ...group, expenses: [{ ...group.expenses[0], deleted: true }] };
  assert.deepEqual(await notificationTarget(session, data, async <T>(): Promise<T> => deleted as T), { group: deleted, expenseId: null });
});

test('Wrong-account, malformed, revoked and unavailable push taps safely fall back without arbitrary navigation', async () => {
  let requests = 0;
  const denied: typeof request = async <T>(): Promise<T> => { requests++; throw new ApiError(403, 'No longer a member'); };
  for (const payload of [
    { ...data, recipient_user_id: '2' },
    { ...data, group_id: '../account' },
    { ...data, expense_id: 'https://untrusted.test' },
    { ...data, type: 'arbitrary-link' },
    null,
  ]) {
    assert.equal(await notificationTarget(session, payload, denied), null);
  }
  assert.equal(requests, 0);
  assert.equal(await notificationTarget(session, data, denied), null);
  assert.equal(requests, 1);
  assert.equal(notificationForAccount(null, data), false);
  assert.equal(notificationForAccount(session, { ...data, recipient_user_id: '2' }), false);
  assert.equal(notificationForAccount(session, data), true);
});

test('Membership taps fetch one authorized summary and never select, fetch or acknowledge a bill', async () => {
  const summary = { ...group, read_mode: 'summary' as const, expenses: [] };
  const paths: string[] = [];
  const send: typeof request = async <T>(active: Session, path: string, method = 'GET', body?: unknown): Promise<T> => {
    assert.equal(active, session); assert.equal(method, 'GET'); assert.equal(body, undefined);
    paths.push(path); return summary as T;
  };
  assert.equal(notificationForAccount(session, membership), true);
  assert.deepEqual(await notificationTarget(session, membership, send), { group: summary, expenseId: null });
  assert.deepEqual(paths, [`/groups/${groupId}/summary`]);
  await dismissReadPushes(session, [{ identifier: 'membership', data: membership }],
    async () => assert.fail('Membership is not a bill-read prompt'),
    async () => assert.fail('Membership must not query any bill/chat read feed'));
});

test('Membership payload account, event, group and shape are validated before any request', async () => {
  const invalid = [null, [], {}, { ...membership, recipient_user_id: '2' }, { ...membership, recipient_user_id: 1 },
    { ...membership, group_id: '../account' }, { ...membership, group_id: null }, { ...membership, event_id: null },
    { ...membership, event_id: `membership:${installation}:2` }, { ...membership, event_id: `membership:${installation}:01` },
    { ...membership, event_id: `membership:${installation}:1:extra` }, { ...membership, event_id: `membership:invalid:1` },
    { ...membership, event_id: `MEMBERSHIP:${installation}:1` }, { ...membership, type: 'membership' },
    { ...membership, expense_id: expenseId }, { ...membership, bank_verified: true }];
  const send: typeof request = async () => assert.fail('Invalid membership payload must not contact the server');
  for (const payload of invalid) {
    assert.equal(notificationForAccount(session, payload), false);
    assert.equal(await notificationTarget(session, payload, send), null);
  }
  assert.equal(notificationForAccount(null, membership), false);
  assert.equal(notificationForAccount({ ...session, userId: '2' }, membership), false);
});

test('Membership taps fail closed when access is revoked, offline or the summary identifies another group', async () => {
  for (const error of [new ApiError(401, 'Expired'), new ApiError(404, 'No membership'), new Error('offline')]) {
    let requests = 0;
    assert.equal(await notificationTarget(session, membership, async () => { requests++; throw error; }), null);
    assert.equal(requests, 1);
  }
  assert.equal(await notificationTarget(session, membership, async <T>() => ({ ...group, id: installation }) as T), null);
});

test('A push for an older bill loads one pinned detail without downloading all history', async () => {
  const summary = { ...group, read_mode: 'summary' as const, version: 7, expenses: [] };
  const detail = { ...group.expenses[0], group_id: groupId, group_version: 7 };
  const paths: string[] = [];
  const send: typeof request = async <T>(_active: Session, path: string): Promise<T> => {
    paths.push(path);
    return (path.endsWith('/summary') ? summary : detail) as T;
  };
  const target = await notificationTarget(session, data, send);
  assert.equal(target?.expenseId, expenseId);
  assert.equal(target?.group.focused_expense?.id, expenseId);
  assert.deepEqual(paths, [`/groups/${groupId}/summary`, `/groups/${groupId}/expenses/${expenseId}?version=7`]);
});

test('Displayed push reconciliation dismisses only current-account read prompts and never acknowledges a bill', async () => {
  const seenId = '11111111-1111-4111-8111-111111111111', unreadId = '22222222-2222-4222-8222-222222222222';
  const shown = [
    { identifier: 'read', data: { ...data, event_id: seenId } },
    { identifier: 'unread', data: { ...data, event_id: unreadId } },
    { identifier: 'other-account', data: { ...data, event_id: seenId, recipient_user_id: '2' } },
    { identifier: 'invalid', data },
  ];
  const dismissed: string[] = [];
  const send: typeof request = async <T>(_active: Session, path: string, method = 'GET'): Promise<T> => {
    assert.equal(method, 'GET'); assert.equal(path, `/me/notifications?limit=100&expense_ids=${expenseId}`);
    return { has_more: false, notices: [{ id: unreadId }] } as T;
  };
  await dismissReadPushes(session, shown, async id => { dismissed.push(id); }, send);
  assert.deepEqual(dismissed, ['read']);
});

test('Displayed prompt reconciliation fails closed on incomplete or malformed feed and query errors', async () => {
  const shown = [{ identifier: 'keep', data: { ...data, event_id: installation } }];
  for (const response of [
    { has_more: true, notices: [] },
    { notices: [] },
    { has_more: false },
    { has_more: false, notices: [{ id: 'bad' }] },
    { has_more: false, notices: [null] },
  ]) {
    await dismissReadPushes(session, shown, async () => assert.fail('Must preserve uncertain prompts'), async <T>() => response as T);
  }
  await assert.rejects(
    dismissReadPushes(session, shown, async () => assert.fail('Must preserve prompts on network error'), async () => { throw Error('offline'); }),
    /offline/,
  );
});

test('Displayed prompt reconciliation never dismisses an expense outside its bounded query', async () => {
  const shown = Array.from({ length: 60 }, (_, n) => ({
    identifier: String(n),
    data: { ...data, event_id: installation, expense_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` },
  }));
  const dismissed: string[] = [];
  await dismissReadPushes(session, shown, async id => { dismissed.push(id); }, async <T>(_active: Session, path: string, method = 'GET'): Promise<T> => {
    assert.equal(method, 'GET'); assert.equal(new URL(`https://example.test${path}`).searchParams.get('expense_ids')?.split(',').length, 50);
    return { has_more: false, notices: [] } as T;
  });
  assert.equal(dismissed.length, 50);
  assert.equal(dismissed.at(-1), '49');
});
