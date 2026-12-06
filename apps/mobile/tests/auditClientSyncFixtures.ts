import { accountOwner, ApiError, syncOutbox } from '../src/api.ts';
import type { Command, Group, Session } from '../src/types.ts';

export const session: Session = { token: 'synthetic-audit', userId: '1', email: 'audit@example.invalid', baseUrl: 'https://audit.invalid' };

export const owner = accountOwner(session);

export const group: Group = {
  id: 'g',
  name: 'Trip',
  version: 1,
  participants: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
  expenses: [],
  settlements: [],
  balances: { a: '0', b: '0' },
  transfers: [],
  activity: [],
};

export const bill = (id: string, description: string): Command => ({
  command_id: id,
  group_id: 'g',
  method: 'POST',
  path: '/groups/g/expenses',
  body: {
    command_id: id,
    id,
    description,
    total: '100',
    paid: { a: '100', b: '0' },
    split: { mode: 'equal', values: { a: '1', b: '1' } },
    date: '2026-11-01',
    category: 'other',
    notes: '',
  },
  state: 'pending',
  error: null,
});

export function gate() { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; }
