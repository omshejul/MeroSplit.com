import assert from 'node:assert/strict';
import { accountOwner, ApiError, claimLegacyGroup, request, syncOutbox } from '../src/api.ts';
import { emptyGroup, previewPending } from '../src/ledger.ts';
import { putLocalExpense, recalculateLocal } from './fixtures.ts';
import type { Command, Group, Session } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://example.test', userId: '1', email: 'qa@example.test', token: 'synthetic' }, owner = accountOwner(session);

export const legacy = putLocalExpense(
  emptyGroup('g', 'Trip', [
    { id: 'A', name: 'A' },
    { id: 'B', name: 'B' },
  ]),
  {
    id: 'e',
    version: 1,
    description: 'Lunch',
    total: '10000',
    paid: { A: '10000' },
    split: { mode: 'equal', values: { A: '1', B: '1' } },
    date: '2026-10-16',
    category: 'general',
    notes: '',
    deleted: false,
  },
);

export const canonical: Group = {
  ...legacy,
  version: 4,
  owner_id: 1,
  participants: legacy.participants.map((person) => ({ ...person, user_id: person.id === 'A' ? 1 : null })),
};

export const missing: typeof request = async <T>(): Promise<T> => { throw new ApiError(404, 'Group not found'); };

export const server =
  (group: Group): typeof request =>
  async <T,>(active: Session, path: string, method = 'GET'): Promise<T> => {
    assert.equal(active, session);
    assert.equal(path, '/groups/g');
    assert.equal(method, 'GET');
    return group as T;
  };

export const ids = () => { let id = 0; return () => `synthetic-command-${++id}`; };
