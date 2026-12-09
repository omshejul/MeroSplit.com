import { harness } from './billSimplificationFixtures.ts';

export function notificationPanel(initial: { expense_updates: boolean; email_reminders: boolean } | null) {
  const changes: any[] = [];
  const push: any = { state: { configured: true, ready: true, permission: 'granted', error: '' }, refresh: async () => {} };
  const channels: any = {
    state: {
      value: initial
        ? {
            email_notifications: initial.expense_updates && initial.email_reminders,
            email_available: true,
            legacy_muted: !initial.expense_updates,
          }
        : null,
      pending: false,
      saving: false,
      error: '',
    },
    change: async (patch: any) => {
      changes.push(patch);
      channels.state = { ...channels.state, value: { ...channels.state.value, ...patch }, pending: true };
    },
    retry: async () => true,
  };
  const app = harness('src/AccountNotifications.tsx', 'AccountNotifications');
  const props = { push, channels, busy: false };
  return { app, props, changes };
}
