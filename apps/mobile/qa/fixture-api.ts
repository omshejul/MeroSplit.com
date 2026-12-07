import { emptyGroup } from '../src/ledger.ts';
import { putLocalExpense, recalculateLocal } from '../tests/fixtures.ts';
import type { ActivityItem, Command, Group, Participant } from '../src/types.ts';
import type { ExpenseHistoryPage } from '../src/expenseHistory.ts';

export const fixtureId = (n: number) => `ab1d0000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const account = { id: 99999, display_name: 'Sam Rivera', email: 'sam@example.invalid' };
const names = [account.display_name, 'Ravi Kumar', 'Ana Patel'];
const participants: Participant[] = names.map((name, index) => ({
  id: fixtureId(index + 1), name, recorded_name: name, user_id: account.id + index,
  account_email: `person${index}@example.invalid`,
  payment_profile: { vpa: `person${index}@example.invalid`, version: 1, bank_verified: false },
}));
const timestamp = '2026-12-05T10:30:00Z';
const demo = (index: number, name: string, people: Participant[]) => putLocalExpense({
  ...emptyGroup(fixtureId(100 + index), name, people),
  owner_id: account.id, attribution_version: 1, simplify_debts: true, can_change_simplify: true,
  is_direct: index === 1, invites: [], last_activity_at: timestamp,
}, {
  id: fixtureId(1000 + index), version: 2, description: index === 1 ? 'Train tickets' : 'Beachside dinner',
  total: '360000', paid: { [people[1].id]: '360000' },
  split: { mode: 'equal', values: Object.fromEntries(people.map(p => [p.id, '1'])) },
  date: '2026-12-05', created_at: timestamp, category: 'food', notes: 'December weekend', deleted: false,
});

export const groups = [demo(0, 'Sunshine Villa', participants), demo(1, 'Ravi Kumar', participants.slice(0, 2))];

export function fixtureGroup(group: Group, state: string): Group {
  if (state !== 'timeline') return group;
  const [payer, cash] = group.participants;
  const people = group.participants.map(person => person.id === cash.id ? { ...person, name: 'Cash', recorded_name: 'Cash' } : person);
  const bill = { ...group.expenses[0], total: '89000', paid: { [cash.id]: '89000' } };
  return recalculateLocal(putLocalExpense({
    ...group, participants: people, name: group.is_direct ? 'Cash' : group.name,
    settlements: [{ id: fixtureId(1042), sender: payer.id, recipient: cash.id, amount: '10000', date: '2026-12-04' }],
  }, bill));
}

export function needsReviewCommand(): Command {
  const group = groups[0];
  const bill = group.expenses[0];
  return {
    command_id: fixtureId(900), group_id: group.id, method: 'PUT', path: `/groups/${group.id}/expenses/${bill.id}`,
    body: { ...bill, description: 'Review fixture bill' }, state: 'conflict', error: 'Fixture: this bill needs review',
  };
}


export function summary(group: Group): Group {
  const transactions = [
    ...group.expenses.map(bill => ({ kind: 'bill' as const, date: bill.date, bill })),
    ...group.settlements.map(payment => ({ kind: 'payment' as const, date: payment.date ?? null, payment })),
  ];
  const paid = Object.fromEntries(group.participants.map(p => [p.id, group.expenses[0].paid[p.id] ?? '0']));
  const shares = Object.fromEntries(group.participants.map(p => [p.id, group.expenses[0].shares[p.id] ?? '0']));
  const history = Object.fromEntries(['transactions', 'bills', 'settlements', 'activity', 'attempts'].map(key => [key, { next_cursor: null }]));
  return { ...group, read_mode: 'summary', expenses: [], settlements: [], transactions, history,
    totals: { spending: group.expenses[0].total, paid, shares } };
}

const activity: ActivityItem[] = groups.flatMap(group => group.expenses.map(bill => ({
  id: bill.id, kind: 'bill_added', created_at: timestamp, group: { id: group.id, name: group.name },
  actor: { name: names[1], is_self: false }, bill: { id: bill.id, description: bill.description, deleted: false },
})));

function versions(group: Group, bill: string, state: string): ExpenseHistoryPage {
  return {
    group_id: group.id, expense_id: bill, version: group.version, next_before: null, legacy_gap: false,
    items: state === 'versions-empty' ? [] : [{
      id: fixtureId(500), sequence: 1, created_at: timestamp, actor_name: names[1],
      names: Object.fromEntries(participants.map(person => [person.id, person.name])),
      currency: 'INR', kind: 'edited', labels_recorded: true,
      changes: [{ field: 'description', before: 'Dinner', after: 'Beachside dinner' }],
    }],
  };
}

const channelPreferences = {
  email_notifications: true, email_available: true, legacy_muted: false,
  statement_enabled: true, statement_frequency: 'monthly', muted_push_devices: [],
};

export function createFixtureApi(state: string) {
  const settled = state === 'group-settled' ? putLocalExpense(groups[0], {
    ...groups[0].expenses[0],
    paid: Object.fromEntries(groups[0].participants.map(person => [person.id, '120000'])),
  }) : undefined;
  const attempts = new Map<string, { id: string; sender: string; recipient: string; amount: string; state: string }>();
  return (url: URL, method: string, body: Record<string, unknown> = {}): [unknown, number?] => {
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const [, , groupId, resource, itemId, action] = path.split('/');
    const data = settled?.id === groupId ? settled : groups.find(value => value.id === groupId);
    const stored = data && fixtureGroup(data, state);
    const group = stored && state === 'previous-members'
      ? { ...stored, participants: [...stored.participants, ...['Meera Joshi', 'Maya Shah'].map((name, index) => ({
          id: fixtureId(41 + index), name, recorded_name: name, removed: true,
        }))] }
      : stored;
    const heads = groups.map(value => {
      const data = settled?.id === value.id ? settled : fixtureGroup(value, state);
      return { id: data.id, version: data.version, hidden: false };
    });
    if (path === '/me') return state === 'login' ? [{ detail: 'Signed out fixture' }, 401]
      : [{ ...account, payment_profile: participants[0].payment_profile, avatar: null, profile_photo: null }];
    if (path === '/groups' || path === '/me/ledger-heads') return [{ groups: heads, profile_photos: {} }];
    if (path === '/app-releases') return [{ ios: null, android: null }];
    if (path === '/activity') return [{ read_mode: 'activity', revision: 'qa', items: activity, next_cursor: null }];
    if (path === '/me/bill-email-entry') return [{ needs_invitation: false }];
    if (path === '/me/notifications/channels') return [channelPreferences];
    if (path === '/me/notifications/preferences') return [{ expense_updates: true, email_reminders: true, email_available: true, push_device_ids: [] }];
    if (path === '/me/balance-statements/preferences') return [{ enabled: true, frequency: 'monthly', next_at: null }];
    if (path === '/me/sign-in-methods') return [{ auto_link: true, accounts: [] }];
    if (path === '/me/mcp') return [{ connections: [] }];
    if (path === '/me/chat-conversations') return [{
      conversations: state === 'chat-inbox' ? groups.map(({ id, name, expenses: [bill] }) => ({
        group_id: id, expense_id: bill.id, group: name, bill: bill.description, unread: 2,
      })) : [],
      next_cursor: null,
    }];
    if (path === '/me/notifications' || path === '/me/chat-notifications') return [{ notices: [], has_more: false }];
    if (path === '/expense-icons') return [{ items: [] }];
    if (path === '/group-invite-links/preview') return [{
      id: groups[0].id, name: groups[0].name, version: groups[0].version, people: [], already_member: false,
    }];
    if (group) {
      const page = { read_mode: 'page', group_id: group.id, version: group.version, next_cursor: null };
      if (!resource) return state === 'balance-error' ? [{ detail: 'Synthetic full balance unavailable' }, 503] : [group];
      if (resource === 'photo' && method === 'GET') return [{ group_photo: null }];
      if (resource === 'summary') return [summary(group)];
      if (resource === 'history') return [{
        ...page, items: itemId === 'transactions' ? summary(group).transactions
          : itemId === 'bills' ? group.expenses : itemId === 'attempts' ? [...attempts.values()] : [],
      }];
      if (resource === 'expenses') {
        if (method !== 'GET') return [{ detail: 'Fixture: this bill needs review' }, 409];
        if (action === 'attachments') return [{ attachments: [], can_modify: true }];
        if (action === 'versions') return state === 'versions-error' ? [{ detail: 'Synthetic history error' }, 503] : [versions(group, itemId, state)];
        if (action === 'chat') return url.pathname.endsWith('/status') ? [{ unread: 0 }] : [{
          messages: [{ id: '1', client_id: fixtureId(990), sender_id: String(account.id + 1), sender: names[1],
            text: 'I added the receipt.', hidden: false, created_at: timestamp, seen_token: fixtureId(991) }],
          older_cursor: null, after_cursor: '1', has_more_newer: false, removed_ids: [],
          unread: 0, can_send: true, policy_accepted: true, policy_version: 1, blocked_users: [],
        }];
        const bill = group.expenses.find(value => value.id === itemId);
        if (bill) return [{ ...bill, group_id: group.id, group_version: group.version }];
      }
      if (resource === 'payment-attempts') {
        if (method === 'POST' && !itemId && ['id', 'sender', 'recipient', 'amount'].every(key => typeof body[key] === 'string')) {
          const id = String(body.id);
          attempts.set(id, { id, sender: String(body.sender), recipient: String(body.recipient), amount: String(body.amount), state: 'created' });
          return [{ id, version: group.version }];
        }
        const attempt = attempts.get(itemId);
        if (attempt && state === 'upi-decision') {
          if (action === 'launch') attempt.state = 'prepared';
          if (method === 'GET' && !action) return [{ ...attempt, current_group_version: group.version }];
          if (method === 'POST' && action === 'cancel') {
            attempt.state = 'cancelled';
            return [{ id: group.id, version: group.version }];
          }
        }
        if (attempt && action === 'launch') return [{
          ...attempt, attempt_id: attempt.id, vpa: participants[1].payment_profile?.vpa,
          recipient: names[1], currency: 'INR', group_version: group.version, payee_version: 1,
          bank_verified: false, direct_launch_supported: true, note: 'Synthetic QA only', expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
        }];
      }
    }
    return [{ detail: `Unconfigured synthetic request: ${method} ${path}` }, 501];
  };
}
