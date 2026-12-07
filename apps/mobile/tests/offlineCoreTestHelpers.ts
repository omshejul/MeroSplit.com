import type { Command } from '../src/types.ts';

export const person: Command = {
  command_id: 'person-command',
  group_id: 'trip',
  base_version: 3,
  method: 'POST',
  path: '/groups/trip/participants',
  body: { command_id: 'person-command', id: 'john', name: 'John', email: '' },
  state: 'pending',
  error: null,
};

export const bill: Command = {
  ...person,
  command_id: 'bill-command',
  path: '/groups/trip/expenses',
  body: {
    command_id: 'bill-command',
    id: 'bill',
    description: 'Lunch',
    total: '10000',
    paid: { self: '10000' },
    split: { mode: 'equal', values: { self: '1', john: '1' } },
    date: '2026-10-24',
    category: '',
    notes: 'Local draft',
  },
};
