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
            statement_enabled: initial.email_reminders,
            statement_frequency: 'monthly',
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

export function statementPanel() {
  let saved = { enabled: false, frequency: 'monthly', next_at: null, delivery: null } as any;
  const writes: any[] = [],
    busy: boolean[] = [],
    feedback: string[] = [],
    timers = new Map<number, () => void>();
  let reads = 0,
    nextTimer = 0;
  let failSend = false;
  const app = harness('src/BalanceStatements.tsx', 'BalanceStatements', {
    setInterval: (fn: () => void) => {
      timers.set(++nextTimer, fn);
      return nextTimer;
    },
    clearInterval(id: number) {
      timers.delete(id);
    },
    useToast: () => (message: string) => feedback.push(message),
    AppState: { currentState: 'active' },
    accountOwner: () => 'owner',
    getDatabase: async () => ({}),
    sendStatementRequest: async (_db: any, _owner: string, createId: () => string, send: (id: string) => Promise<any>) =>
      send(createId()),
    request: async (_session: any, path: string, method = 'GET', value?: any) => {
      if (method === 'GET') {
        reads++;
        return structuredClone(saved);
      }
      writes.push({ path, method, value });
      if (path.endsWith('/send')) {
        if (failSend) throw new Error('Unknown response. Try again.');
        saved.delivery = { id: 'statement', state: 'pending', error: '' };
        return saved.delivery;
      }
      saved = { ...saved, ...value, next_at: value.enabled ? '2026-11-01T00:00:00Z' : null };
      return saved;
    },
  });
  const channels: any = {
    state: {
      value: { email_notifications: true, statement_enabled: false, statement_frequency: 'monthly' },
      pending: false,
      saving: false,
      error: '',
    },
    change: async (patch: any) => {
      channels.state.value = { ...channels.state.value, ...patch, statement_enabled: true };
    },
    retry: async () => true,
  };
  const props = {
    session: { token: 'session' },
    visible: true,
    channels,
    busy: false,
    onBusyChange: (value: boolean) => busy.push(value),
  };
  return {
    app,
    props,
    writes,
    busy,
    feedback,
    timers,
    reads: () => reads,
    fail: (value: boolean) => {
      failSend = value;
    },
  };
}
