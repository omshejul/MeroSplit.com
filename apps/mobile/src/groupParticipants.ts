import type { Participant } from './types';

export const participantName = (participants: Participant[], selfId: string, id: string) =>
  id === selfId ? 'You' : participants.find(person => person.id === id)?.name ?? 'Former member';

const firstName = (name: string) => name.trim().split(/\s+/, 1)[0];

export function groupParticipantDisplayName(participants: Participant[], id: string): string {
  const person = participants.find(value => value.id === id);
  if (!person) return 'Former member';
  const first = firstName(person.name);
  const key = first.normalize().toLowerCase();
  const duplicate = participants.some(value => value.id !== id && firstName(value.name).normalize().toLowerCase() === key);
  return first && !duplicate ? first : person.name;
}
