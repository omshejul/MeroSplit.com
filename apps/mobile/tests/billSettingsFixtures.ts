import { harness } from './billSimplificationFixtures.ts';

export function notificationPanel(initial: { expense_updates: boolean; email_reminders: boolean } | null) {
  const changes: any[] = [],
    busy: boolean[] = [];
  const push: any = {
    state: {
      configured: true,
      enabled: true,
      ready: true,
      working: false,
      saving: false,
      pending: false,
      permission: 'granted',
      error: '',
    },
    enable: async () => true,
    disable: async () => {},
    refresh: async () => {},
  };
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
  const props = {
    session: { token: 'synthetic' },
    push,
    channels,
    busy: false,
    onBusyChange: (value: boolean) => busy.push(value),
  };
  return { app, props, changes, busy };
}
