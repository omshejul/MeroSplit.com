import { accountOwner, refreshGroups, retainHistoryWindow, syncOutbox } from '../src/api.ts';
import type { Group, Expense, Session, Command } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://browsing.test', userId: 'one', email: 'one@example.test', token: 'synthetic' };
export const owner = accountOwner(session);

export const bill: Expense = {
  id: 'bill',
  version: 1,
  description: 'Tea',
  total: '900',
  paid: { a: '900', b: '0' },
  shares: { a: '300', b: '600' },
  split: { mode: 'exact', values: { a: '300', b: '600' } },
  date: '2026-10-17',
  category: 'other',
  notes: '',
  deleted: false,
};

export const full: Group = {
  attribution_version: 1,
  simplify_debts: true,
  id: 'g',
  name: 'Trip',
  version: 1,
  participants: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
  expenses: [bill],
  settlements: [],
  activity: [],
  balances: { a: '600', b: '-600' },
  transfers: [{ sender: 'b', recipient: 'a', amount: '600' }],
};

export const summary = (version = 1): Group => ({
  ...full,
  version,
  participants: full.participants.map((person) => ({ ...person, recorded_name: person.name, account_email: null })),
  read_mode: 'summary',
  expenses: [],
  transactions: [],
  totals: { spending: '900', paid: { a: '900', b: '0' }, shares: { a: '300', b: '600' } },
  history: {
    transactions: { next_cursor: null },
    bills: { next_cursor: 'signed' },
    activity: { next_cursor: null },
    settlements: { next_cursor: null },
    attempts: { next_cursor: null },
  },
});
