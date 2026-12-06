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

function matchingGroup(targets: BillTarget[], selected: PersonBillTarget[], userId: string, matches: (group: Group) => boolean): GroupBillTarget | undefined {
  if (!selected.length) return;
  const keys = new Set(selected.map(person => person.key));
  return targets.find((target): target is GroupBillTarget => {
    if (target.kind !== 'group' || !matches(target.row.group)) return false;
    const { group } = target.row, self = selfParticipant(group, userId);
    const members = group.participants.filter(person => !person.removed && person.id !== self?.id);
    const membership = new Set(members.map(billPersonKey));
    return members.length === selected.length && membership.size === keys.size && [...membership].every(key => keys.has(key));
  });
}

export function namedMatch(targets: BillTarget[], selected: PersonBillTarget[], userId: string) {
  return matchingGroup(targets, selected, userId, group => !group.quick_split);
}

export function reusableQuickSplit(rows: CachedGroup[], selected: PersonBillTarget[], userId: string) {
  return matchingGroup(billTargets(rows, userId), selected, userId, group => !!group.quick_split && String(group.owner_id) === userId);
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
