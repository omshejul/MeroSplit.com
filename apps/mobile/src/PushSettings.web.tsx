import React from 'react';
import NotificationSwitch from './NotificationSwitch';
import type { NotificationChannels } from './useNotificationChannels';
import type { Session } from './types';
import type { PushTarget } from './notifications';
export function usePushNotifications(_session: Session | null, _callbacks: { onOpen: (target: PushTarget | null) => Promise<void>;
  onForeground: () => Promise<void>; shouldSuppress?: (data: unknown) => boolean }, _channels?: NotificationChannels) {
  const noop = async () => {};
  return { state: { ready: true, enabled: false, configured: false, optedIn: false, pendingOff: false,
    permission: 'denied' as const, working: false, error: '' }, enable: async () => false, disable: noop, refresh: noop,
    clear: noop, clearReadPrompts: noop };
}
export type PushControls = ReturnType<typeof usePushNotifications>;
export default function PushSettings(_props: { push: PushControls; busy: boolean }) {
  return <NotificationSwitch icon="phone" label="Push notifications" description="Available in the mobile app." checked={false} disabled onChange={() => {}} />;
}
