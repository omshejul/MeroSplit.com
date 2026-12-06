import assert from 'node:assert/strict';
import test from 'node:test';
import type { CachedGroup, Group } from '../src/types';
import { billTargetSections } from '../src/billTargets.ts';

const self = { id: 'self', name: 'Asha', user_id: 1 };
const other = { id: 'other', name: 'Priya Shah', user_id: 2 };
function row(id: string, overrides: Partial<Group> = {}, kind: CachedGroup['kind'] = 'shared'): CachedGroup {
  return { kind, group: { id, name: id, version: 1, participants: [self, other], expenses: [], settlements: [], balances: {}, transfers: [], activity: [], ...overrides } };
}

test('Add bill searches eligible groups and direct ledgers by their display names', () => {
  const rows = [
    row('Goa trip'), row('Local house', {}, 'local'), row('Direct ledger', { is_direct: true }),
    row('Archived', { archived: true }), row('Hidden', { hidden: true }), row('Unavailable', {}, 'unavailable'),
    row('Removed', { participants: [{ ...self, removed: true }, other] }),
    row('Missing other', { is_direct: true, participants: [self, { ...other, removed: true }] }),
  ];
  const names = (query: string) => billTargetSections(rows, '1', query).map(section => [section.title, section.data.map(item => item.name)]);
  assert.deepEqual(names(''), [['Groups', ['Goa trip', 'Local house']], ['People', ['Priya Shah']]]);
  assert.deepEqual(names('  PRIYA '), [['People', ['Priya Shah']]]);
  assert.deepEqual(names('goa'), [['Groups', ['Goa trip']]]);
  assert.deepEqual(names('direct ledger'), []);
});
