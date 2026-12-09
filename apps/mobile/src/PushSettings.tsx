import React from 'react';
import NotificationSwitch from './NotificationSwitch';
import type { PushControls } from './usePushNotifications';

export { usePushNotifications, type PushControls } from './usePushNotifications';
export default function PushSettings({ push, busy }: { push: PushControls; busy: boolean }) {
  const { configured, permission, ready } = push.state;
  return <NotificationSwitch icon="phone" label="Push notifications" checked={configured} disabled={busy || !ready}
    description={configured && permission === 'denied' ? 'Blocked in your phone settings.' : undefined}
    onChange={on => void (on ? push.enable() : push.disable()).catch(() => {})} />;
}
