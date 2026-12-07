import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { accountOwner } from '../src/api.ts';
import { createPaymentReturn } from '../src/paymentReturn.ts';
import type { PaymentReturn } from '../src/paymentReturn.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Group, Session, Settlement } from '../src/types.ts';

export const session: Session = { token: 'fake-only-token', userId: '17', email: 'payer@example.invalid', baseUrl: 'https://payment-return.invalid' };

export const owner = accountOwner(session);

export const identity = {
  groupId: 'g',
  groupVersion: 7,
  attemptId: 'attempt-original',
  sender: 'self',
  recipient: 'payee',
  amount: '334',
  payeeName: 'Frozen Payee',
  vpa: 'synthetic@invalid',
  yesCommandId: 'yes-original',
  noCommandId: 'no-original',
  settlementId: 'payment-original',
  date: '2026-10-17',
};

export const record = (decision: PaymentReturn['decision'] = 'paid'): PaymentReturn => ({
  ...createPaymentReturn(identity),
  launch: 'opened',
  handoffConfirmed: true,
  leftApp: true,
  returned: true,
  decision,
});

export function fixture() {
  let group: Group = {
    id: 'g',
    name: 'Payment return QA',
    version: 7,
    read_mode: 'summary',
    participants: [{ id: 'self', name: 'Payer', user_id: 17 }, { id: 'payee', name: 'Payee', user_id: 18 }],
    expenses: [],
    settlements: [],
    activity: [],
    transactions: [],
    balances: { self: '-1000', payee: '1000' },
    transfers: [{ sender: 'self', recipient: 'payee', amount: '1000' }],
    totals: { spending: '1000', paid: { self: '0', payee: '1000' }, shares: { self: '1000', payee: '0' } },
    history: {
      bills: { next_cursor: null },
      settlements: { next_cursor: null },
      attempts: { next_cursor: null },
      activity: { next_cursor: null },
      transactions: { next_cursor: null },
    },
  };
  let state = 'prepared', settlement: Settlement | null = null;
  const posts: { path: string; body: Record<string, unknown> }[] = [], accepted = new Map<string, string>();
  let applied = 0, reads = 0, failSummaryAfterPost = false, summaryFailurePending = false, exactStatus = 200;
  let summaryTransform = (value: Group): unknown => value;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input)), path = url.pathname.replace('/api/v1', '');
    assert.equal((options?.headers as Record<string, string>)['X-Session-Token'], session.token);
    if (options?.method === 'POST') {
      const body = JSON.parse(String(options.body));
      posts.push({ path, body });
      const signature = JSON.stringify(body), prior = accepted.get(body.command_id);
      if (prior && prior !== signature) return Response.json({ detail: 'Changed immutable command' }, { status: 409 });
      if (!prior) {
        if (path.endsWith('/settlements')) {
          assert.equal(body.attempt_id, identity.attemptId);
          if (body.expected_group_version !== group.version || state !== 'prepared') return Response.json({ detail: 'Payment changed' }, { status: 409 });
          settlement = {
            id: body.id,
            sender: body.sender,
            recipient: body.recipient,
            amount: body.amount,
            attempt_id: body.attempt_id,
            date: body.date,
            method: 'manual_record',
            reversed: false,
          };
          state = 'recorded';
          group = {
            ...group,
            version: group.version + 1,
            settlements: [settlement],
            balances: { self: '-666', payee: '666' },
            transfers: [{ sender: 'self', recipient: 'payee', amount: '666' }],
          };
        } else {
          assert.equal(path, `/groups/g/payment-attempts/${identity.attemptId}/cancel`);
          if (state !== 'prepared') return Response.json({ detail: 'Not cancellable' }, { status: 409 });
          state = 'cancelled'; group = { ...group, version: group.version + 1 };
        }
        accepted.set(body.command_id, signature);
        applied++;
      }
      if (failSummaryAfterPost) { failSummaryAfterPost = false; summaryFailurePending = true; }
      return Response.json({ id: group.id, version: group.version });
    }
    reads++;
    if (path === '/groups/g/summary') {
      if (summaryFailurePending) { summaryFailurePending = false; throw new TypeError('GET lost after accepted POST'); }
      return Response.json(summaryTransform(structuredClone(group)));
    }
    assert.equal(path, `/groups/g/payment-attempts/${identity.attemptId}`);
    if (exactStatus !== 200) return Response.json({ detail: 'Unavailable attempt' }, { status: exactStatus });
    return Response.json({
      id: identity.attemptId,
      sender: identity.sender,
      recipient: identity.recipient,
      amount: identity.amount,
      state,
      current_group_version: group.version,
      settlement,
    });
  };
  return {
    get group() { return group; }, set group(value: Group) { group = value; },
    get state() { return state; }, set state(value: string) { state = value; },
    get settlement() { return settlement; }, set settlement(value: Settlement | null) { settlement = value; },
    get posts() { return posts; }, get applied() { return applied; }, get reads() { return reads; },
    failNextAcceptedRead() { failSummaryAfterPost = true; },
    changeSummary(transform: typeof summaryTransform) { summaryTransform = transform; },
    denyAttempt(status: number) { exactStatus = status; },
    restore() { globalThis.fetch = original; },
  };
}

export function memory() { const raw = new DatabaseSync(':memory:'); return { raw, db: sqliteAdapter(raw) }; }
