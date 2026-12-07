import React from 'react';
import { Linking, Text, View } from 'react-native';
import { ErrorState } from './UIStates';
import NotificationSwitch from './NotificationSwitch';
import { Button, useUI } from './ui';
import type { PushControls } from './usePushNotifications';

export { usePushNotifications, type PushControls } from './usePushNotifications';
export default function PushSettings({
  push,
  busy,
}: {
  push: PushControls;
  busy: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { state } = push;
  const disabled = busy || !state.ready;
  return (
    <NotificationSwitch
      icon="phone"
      label="Push notifications"
      checked={state.configured}
      disabled={disabled}
      onChange={(value) => {
        if (!disabled) void (value ? push.enable() : push.disable()).catch(() => {});
      }}
    />
  );
}
export function PushStatus({
  push,
  busy,
  hideSyncFeedback = false,
}: {
  push: PushControls;
  busy: boolean;
  hideSyncFeedback?: boolean;
}) {
  const { ui } = useUI(),
    { state } = push;
  const localFailure = state.error.startsWith('Could not save on this device');
  return (
    <View style={{ gap: 8 }}>
      {state.pending && !localFailure && !hideSyncFeedback && state.permission !== 'denied' && (
        <Text accessibilityLiveRegion="polite" style={ui.caption}>
          {state.saving
            ? 'Saving…'
            : state.error
              ? 'Saved on this device. Will sync when connected.'
              : 'Saved on this device. Syncing…'}
        </Text>
      )}
      {state.permission === 'denied' && state.configured && (
        <>
          <Text style={ui.caption}>Notifications are blocked in your phone settings.</Text>
          <Button
            title="Open phone settings"
            kind="tonal"
            disabled={busy}
            onPress={() => void Linking.openSettings().catch(() => {})}
          />
        </>
      )}
      {!!state.error && (!state.pending || localFailure) && (
        <ErrorState
          error={state.error}
          retryLabel="Retry push notifications"
          disabled={busy}
          onRetry={() => void push.refresh().catch(() => {})}
        />
      )}
    </View>
  );
}
