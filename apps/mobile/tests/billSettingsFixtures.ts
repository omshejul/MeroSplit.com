import { harness } from './billSimplificationFixtures.ts';

export function notificationPanel(email: boolean | null) {
  const changes: any[] = [];
  const push: any = { state: { configured: true, ready: true, permission: 'granted', error: '' }, refresh: async () => {} };
  const channels: any = { state: { pending: false, saving: false, error: '',
    value: email === null ? null : { email_notifications: email, email_available: true, legacy_muted: false } },
  change: async (patch: any) => { changes.push(patch); channels.state = { ...channels.state, value: { ...channels.state.value, ...patch }, pending: true }; },
  retry: () => {} };
  return { app: harness('src/AccountNotifications.tsx', 'AccountNotifications'), props: { push, channels, busy: false }, changes };
}
