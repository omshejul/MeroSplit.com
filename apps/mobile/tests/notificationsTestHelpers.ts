import { accountOwner } from '../src/api.ts';
import { emptyPushPreferences } from '../src/notifications.ts';
import type { PushDevice } from '../src/notifications.ts';
import type { Group, Session } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://example.test', userId: '1', email: 'qa@example.test', token: 'synthetic' };

export const installation = '4b8f5680-c7c4-45ec-8a2f-842fb5854090';

export const device: PushDevice = { provider: 'expo', platform: 'ios', token: 'ExpoPushToken[synthetic-private-token]' };

export const initial = emptyPushPreferences(installation);

export const opted = { ...initial, owner: accountOwner(session), opted_in: true };

export const registered = { ...opted, binding: device };

export const groupId = 'e8ba5bee-0f17-42a5-b46f-0e4f27b07260', expenseId = '13dc400e-268e-4ab3-a905-08b357ca7850';

export const data = { type: 'new_bill', recipient_user_id: '1', group_id: groupId, expense_id: expenseId, event_id: 'synthetic-event' };

export const group: Group = {
  id: groupId,
  name: 'Synthetic trip',
  version: 1,
  participants: [],
  expenses: [
    {
      id: expenseId,
      version: 1,
      description: 'Dinner',
      total: '100',
      paid: {},
      shares: {},
      split: { mode: 'equal', values: {} },
      date: '2026-10-17',
      category: 'general',
      notes: '',
      deleted: false,
    },
  ],
  settlements: [],
  balances: {},
  transfers: [],
  activity: [],
};
