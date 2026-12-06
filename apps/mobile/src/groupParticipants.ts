import type { Participant } from './types';

export const participantName = (participants: Participant[], selfId: string, id: string) =>
  id === selfId ? 'You' : participants.find(person => person.id === id)?.name ?? 'Former member';
