import { groupDisplayName, selfParticipant } from './personalBalances.ts';
import type { CachedGroup, ProfilePhoto } from './types';

type BillTarget = { row: CachedGroup; name: string; photo?: ProfilePhoto | null };

export function billTargetSections(rows: CachedGroup[], userId: string, query: string) {
  const search = query.trim().toLowerCase();
  const groups: BillTarget[] = [], people: BillTarget[] = [];
  for (const row of rows) {
    const { group } = row;
    if (row.kind === 'unavailable' || group.archived || group.hidden) continue;
    const self = selfParticipant(group, userId);
    if (!self) continue;
    const other = group.is_direct ? group.participants.find(person => person.id !== self.id && !person.removed) : undefined;
    if (group.is_direct && !other) continue;
    const name = other?.name ?? groupDisplayName(group, userId);
    if (!name.toLowerCase().includes(search)) continue;
    const photo = group.is_direct ? other?.profile_photo : group.group_photo;
    (group.is_direct ? people : groups).push({ row, name, photo });
  }
  return [{ title: 'Groups', data: groups }, { title: 'People', data: people }].filter(section => section.data.length);
}
