import { groupDisplayName, selfParticipant } from './personalBalances.ts';
import type { CachedGroup, Group, Participant, ProfilePhoto } from './types';

type Target = { key: string; name: string; photo?: ProfilePhoto | null; balance: bigint; activity: number };
export type GroupBillTarget = Target & { kind: 'group'; row: CachedGroup };
export type PersonBillTarget = Target & { kind: 'person'; person: Participant; direct?: CachedGroup; added?: true };
export type BillTarget = GroupBillTarget | PersonBillTarget;

export const billPersonKey = (person: Participant) => person.user_id != null ? `account:${person.user_id}`
  : person.email?.trim() ? `email:${person.email.trim().toLowerCase()}` : `person:${person.quick_split_guest_id ?? person.id}`;
export const shortPersonName = (name: string) => name.trim().split(/\s+/)[0];

const stamp = (value?: string | null) => (value ? Date.parse(value) || 0 : 0);
function latestActivity(group: Group) {
  let latest = stamp(group.last_activity_at);
  for (const value of group.activity) {
    if (value && typeof value === 'object' && 'created_at' in value && typeof value.created_at === 'string') latest = Math.max(latest, stamp(value.created_at));
  }
  for (const bill of group.expenses) latest = Math.max(latest, stamp(bill.created_at ?? bill.date));
  for (const payment of group.settlements) latest = Math.max(latest, stamp(payment.created_at ?? payment.date));
  return latest;
}

export function billTargets(rows: CachedGroup[], userId: string): BillTarget[] {
  const groups: GroupBillTarget[] = [], people = new Map<string, PersonBillTarget>();
  for (const row of rows) {
    const { group } = row;
    if (row.kind === 'unavailable' || group.archived || group.hidden) continue;
    const self = selfParticipant(group, userId);
    if (!self) continue;
    const activity = latestActivity(group);
    if (!group.is_direct) groups.push({
      key: group.id, kind: 'group', row, name: groupDisplayName(group, userId), photo: group.group_photo,
      balance: BigInt(group.balances[self.id] ?? '0'), activity,
    });
    const balances = new Map<string, bigint>();
    for (const transfer of group.transfers) {
      if (transfer.sender !== self.id && transfer.recipient !== self.id) continue;
      const other = transfer.sender === self.id ? transfer.recipient : transfer.sender;
      balances.set(other, (balances.get(other) ?? 0n) + (transfer.sender === self.id ? -1n : 1n) * BigInt(transfer.amount));
    }
    for (const person of group.participants) {
      if (person.id === self.id || person.removed) continue;
      const key = billPersonKey(person), existing = people.get(key);
      const balance = (existing?.balance ?? 0n) + (group.is_direct ? BigInt(group.balances[self.id] ?? '0') : balances.get(person.id) ?? 0n);
      const direct = existing?.direct;
      const preferSource = !existing || (group.is_direct && (!direct || activity > latestActivity(direct.group))) || (!direct && activity > existing.activity);
      people.set(key, {
        key, kind: 'person', name: preferSource ? person.name : existing.name, photo: person.profile_photo ?? existing?.photo,
        person: preferSource ? person : existing.person, direct: group.is_direct && preferSource ? row : direct,
        balance, activity: Math.max(activity, existing?.activity ?? 0),
      });
    }
  }
  return [...groups, ...people.values()].sort((a, b) => b.activity - a.activity || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

type GroupMatch = { target: GroupBillTarget; exact: boolean; participantIds: string[]; memberCount: number };

function matchingGroup(targets: BillTarget[], selected: PersonBillTarget[], userId: string, matches: (group: Group) => boolean,
  allowSubset = false): GroupMatch | undefined {
  if (!selected.length) return;
  const keys = new Set(selected.map(person => person.key));
  let best: GroupMatch | undefined;
  for (const target of targets) {
    if (target.kind !== 'group' || !matches(target.row.group)) continue;
    const { group } = target.row, self = selfParticipant(group, userId);
    if (!self) continue;
    const members = group.participants.filter(person => !person.removed && person.id !== self.id);
    const included = members.filter(person => keys.has(billPersonKey(person)));
    if (included.length !== keys.size || new Set(included.map(billPersonKey)).size !== keys.size) continue;
    const exact = members.length === keys.size;
    if (!exact && (!allowSubset || keys.size < 2)) continue;
    // For a fixed selection an exact match always has fewer members than a subset match.
    if (!best || members.length < best.memberCount || (members.length === best.memberCount && target.activity > best.target.activity)) {
      best = { target, exact, participantIds: [self.id, ...included.map(person => person.id)], memberCount: members.length };
    }
  }
  return best;
}

export function namedMatch(targets: BillTarget[], selected: PersonBillTarget[], userId: string) {
  return matchingGroup(targets, selected, userId, group => !group.quick_split, true);
}

export function suggestionSubtitle(exact: boolean, selected: PersonBillTarget[]) {
  if (exact) return 'Split with everyone in this group';
  const names = selected.map(person => shortPersonName(person.name));
  const people = names.length >= 4 ? `${names[0]}, ${names[1]} +${names.length - 2}` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `Split with ${people} only`;
}

export function reusableQuickSplit(rows: CachedGroup[], selected: PersonBillTarget[], userId: string) {
  return matchingGroup(billTargets(rows, userId), selected, userId, group => !!group.quick_split && String(group.owner_id) === userId)?.target;
}

export type QuickSplitPerson = { id: string; participant_id: string } | { id: string; name: string; email?: string };
export type QuickSplitDraft = { group: Group; selfId: string; people: QuickSplitPerson[] };

export function quickSplitDraft(targets: PersonBillTarget[], userId: string, myName: string, uuid: () => string): QuickSplitDraft {
  const selfId = uuid();
  const people = targets.map(({ person, added }): QuickSplitPerson => added
    ? { id: person.id, name: person.name, ...(person.email ? { email: person.email } : {}) }
    : { id: uuid(), participant_id: person.id });
  const names = targets.map(person => shortPersonName(person.name));
  return {
    selfId, people,
    group: {
      id: `quick-${uuid()}`, name: names.length <= 2 ? names.join(' & ') : `${names[0]}, ${names[1]} +${names.length - 2}`,
      version: 0, quick_split: true, participants: [{ id: selfId, name: myName, user_id: Number(userId) },
        ...targets.map((target, index) => ({ ...target.person, id: people[index].id }))],
      expenses: [], settlements: [], balances: {}, transfers: [], activity: [],
    },
  };
}
