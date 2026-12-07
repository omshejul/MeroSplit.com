import type { Group, Session } from './types';
import type { PersonInputError } from './members';

export type MemberSettingsProps = {
  group: Group;
  owner?: string;
  session?: Session | null;
  onPhotoChanged?: () => void | Promise<void>;
  selfId: string;
  busy: boolean;
  addPersonRequest?: number;
  onMembership: (action: 'leave' | 'restore') => void;
  onAction: (suffix: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>;
};
export type Feedback = { section: string; text: string; error: boolean; field?: PersonInputError['field'] } | null;
