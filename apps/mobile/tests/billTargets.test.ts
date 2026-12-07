import assert from 'node:assert/strict';
import test from 'node:test';
import type { CachedGroup, Group } from '../src/types';
import { billTargets, namedMatch, quickSplitDraft, reusableQuickSplit, suggestionSubtitle } from '../src/billTargets.ts';

const self = { id: 'self', name: 'Asha', user_id: 1 };
const other = { id: 'other', name: 'Priya Shah', user_id: 2 };
function row(id: string, overrides: Partial<Group> = {}, kind: CachedGroup['kind'] = 'shared'): CachedGroup {
  return {
    kind,
    group: {
      id,
      name: id,
      version: 1,
      participants: [self, other],
      expenses: [],
      settlements: [],
      balances: {},
      transfers: [],
      activity: [],
      ...overrides,
    },
  };
}

test('Add bill searches eligible groups and direct ledgers by their display names', () => {
  const rows = [
    row('Goa trip'), row('Local house', {}, 'local'), row('Direct ledger', { is_direct: true }),
    row('Archived', { archived: true }), row('Hidden', { hidden: true }), row('Unavailable', {}, 'unavailable'),
    row('Removed', { participants: [{ ...self, removed: true }, other] }),
    row('Missing other', { is_direct: true, participants: [self, { ...other, removed: true }] }),
  ];
  const targets = billTargets(rows, '1');
  assert.deepEqual(targets.map(item => item.name), ['Goa trip', 'Local house', 'Priya Shah']);
  const priya = targets.find(value => value.kind === 'person');
  assert.equal(priya?.kind === 'person' && priya.direct?.group.id, 'Direct ledger');
});

test('cached activity orders a mixed list and people from shared groups can seed a draft', () => {
  const guest = { id: 'guest', name: 'Dev Singh' };
  const targets = billTargets(
    [
      row('Flat 402', {
        participants: [self, other, guest],
        activity: [{ created_at: '2026-12-04T10:00:00Z' }],
        transfers: [{ sender: 'guest', recipient: 'self', amount: '500' }],
      }),
      row('Goa', { activity: [{ created_at: '2026-12-01T10:00:00Z' }] }),
    ],
    '1',
  );
  const people = targets.filter((value) => value.kind === 'person');
  assert.deepEqual(
    people.map((value) => [value.name, value.balance]),
    [
      ['Dev Singh', 500n],
      ['Priya Shah', 0n],
    ],
  );
  assert.equal(namedMatch(targets, people, '1')?.target.row.group.id, 'Flat 402');
  assert.equal(namedMatch(targets, people.slice(0, 1), '1'), undefined);
  let id = 0;
  const draft = quickSplitDraft(people, '1', 'Asha', () => String(++id));
  assert.equal(draft.group.name, 'Dev & Priya');
  assert.deepEqual(
    draft.people.map((person) => 'participant_id' in person && person.participant_id),
    ['guest', 'other'],
  );
  assert.deepEqual(
    draft.group.participants.map((person) => person.id),
    ['1', '2', '3'],
  );
});

test('only a visible quick split owned by the current user can be reused', () => {
  const own = row('Own', { quick_split: true, owner_id: 1 });
  const elsewhere = row('Other owner', { quick_split: true, owner_id: 3 });
  const archived = row('Archived', { quick_split: true, owner_id: 1, archived: true });
  const hidden = row('Hidden', { quick_split: true, owner_id: 1, hidden: true });
  const rows = [elsewhere, archived, hidden, row('Named group'), own];
  const people = billTargets(rows, '1').filter(target => target.kind === 'person');
  assert.equal(reusableQuickSplit(rows, people, '1')?.row.group.id, 'Own');
  assert.equal(reusableQuickSplit(rows.slice(0, -1), people, '1'), undefined);
});

test('an email-less guest and their quick-split copies appear once and match either ledger', () => {
  const guest = { id: 'original', name: 'Dev' };
  const copy = { id: 'copy', name: 'Dev', quick_split_guest_id: guest.id };
  const different = { id: 'different', name: 'Dev' };
  const rows = [
    row('Original group', { participants: [self, guest] }),
    row('Quick split', { quick_split: true, owner_id: 1, participants: [self, copy], last_activity_at: '2026-12-06T10:00:00Z' }),
    row('Unrelated', { participants: [self, different] }),
  ];
  const targets = billTargets(rows, '1');
  const people = targets.filter(value => value.kind === 'person');
  assert.deepEqual(people.map(value => value.key), ['person:original', 'person:different']);
  assert.equal(namedMatch(targets, people.slice(0, 1), '1')?.target.row.group.id, 'Original group');
  assert.equal(reusableQuickSplit(rows, people.slice(0, 1), '1')?.row.group.id, 'Quick split');
  const [reference] = quickSplitDraft(people.slice(0, 1), '1', 'Asha', () => 'tmp').people;
  assert.equal('participant_id' in reference && reference.participant_id, 'copy');
});

test('older responses without canonical IDs keep distinct guests with the same name selectable', () => {
  const rows = [row('Old API', { participants: [self, { id: 'guest', name: 'Dev' }, { id: 'other-guest', name: 'Dev' }] })];
  const targets = billTargets(rows, '1');
  const people = targets.filter(value => value.kind === 'person');
  assert.deepEqual(people.map(person => person.key), ['person:guest', 'person:other-guest']);
  assert.equal(namedMatch(targets, people, '1')?.target.row.group.id, 'Old API');
});

const guests = [
  { id: 'bismay', name: 'Bismay Das', user_id: 3 }, { id: 'saswat', name: 'Saswat Roy', user_id: 4 },
  { id: 'ravi', name: 'Ravi Shah', user_id: 5 }, { id: 'ada', name: 'Ada Bell', user_id: 6 },
];

test('suggestions prefer exact membership, then fewer active members, then recent activity', () => {
  const [bismay, saswat, ravi, ada] = guests;
  const targets = billTargets([
    row('Single exact', { participants: [self, bismay], last_activity_at: '2026-12-01' }),
    row('Exact', { participants: [self, { ...bismay, id: 'bismay-local' }, saswat, { ...ravi, removed: true }] }),
    row('Older subset', { participants: [self, bismay, saswat, ada], last_activity_at: '2026-12-05' }),
    row('Recent subset', { participants: [self, bismay, saswat, ravi], last_activity_at: '2026-12-06' }),
    row('Large subset', { participants: [self, ...guests], last_activity_at: '2026-12-07' }),
    row('Quick split', { participants: [self, bismay, saswat], quick_split: true, last_activity_at: '2026-12-08' }),
    row('Removed member', { participants: [self, bismay, { ...saswat, removed: true }] }),
  ], '1');
  const people = targets.filter(target => target.kind === 'person').filter(target => ['Bismay Das', 'Saswat Roy'].includes(target.name));
  const one = people.slice(0, 1);
  assert.equal(namedMatch(targets, [], '1'), undefined);
  assert.equal(namedMatch(targets, one, '1')?.target.name, 'Single exact');
  const exact = namedMatch(targets, people, '1');
  assert.equal(exact?.target.name, 'Exact');
  assert.equal(exact?.exact, true);
  assert.deepEqual(exact?.participantIds, ['self', 'bismay-local', 'saswat']);
  const remaining = targets.filter(target => !['Exact', 'Single exact', 'Removed member'].includes(target.name));
  const subset = namedMatch(remaining, people, '1');
  assert.equal(subset?.target.name, 'Recent subset');
  assert.equal(subset?.exact, false);
  assert.deepEqual(subset?.participantIds, ['self', 'bismay', 'saswat']);
  assert.equal(namedMatch(remaining, one, '1'), undefined);
  assert.equal(namedMatch(targets.filter(target => target.name === 'Quick split'), people, '1'), undefined);
  assert.equal(namedMatch(targets.filter(target => target.name === 'Removed member'), people, '1'), undefined);
});

test('the suggestion subtitle uses first names in selection order and counts the remaining people', () => {
  const targets = billTargets([row('Trip', { participants: [self, ...guests] })], '1');
  const people = guests.map(guest => targets.filter(target => target.kind === 'person').find(target => target.person.id === guest.id)!);
  assert.equal(suggestionSubtitle(true, people.slice(0, 1)), 'Split with everyone in this group');
  assert.equal(suggestionSubtitle(false, people.slice(0, 2)), 'Split with Bismay and Saswat only');
  assert.equal(suggestionSubtitle(false, people.slice(0, 3)), 'Split with Bismay, Saswat and Ravi only');
  assert.equal(suggestionSubtitle(false, people), 'Split with Bismay, Saswat +2 only');
});
