import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { ErrorState, LoadingState } from './UIStates';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import PushSettings, { type PushControls } from './PushSettings';
import { Card } from './Card';
import NotificationSwitch from './NotificationSwitch';
import { channelSummary } from './channelPreferences';
import type { NotificationChannels } from './useNotificationChannels';
import { SettingsRow } from './ui';

export default function AccountNotifications({ push, channels, busy }: { push: PushControls; channels: NotificationChannels; busy: boolean }) {
  const [open, setOpen] = useState(false), row = useRef<React.ComponentRef<typeof View>>(null);
  const { value, pending, saving, error } = channels.state;
  const localFailure = error.startsWith('Could not save on this device');
  function close() { setOpen(false); requestAnimationFrame(() => row.current?.focus()); }
  return (
    <>
      <SettingsRow rowRef={row} icon="notifications" label="Notifications" disabled={busy} onPress={() => setOpen(true)}
        value={value ? channelSummary(push.state.configured, value.email_notifications) : undefined} />
      <KeyboardDialog label="Notifications" visible={open} dismissable={!busy} onDismiss={close}>
        <Dialog.Title aria-level={2}>Notifications</Dialog.Title>
        <DialogScrollBody longList>
          {value ? (
            <Card list>
              <PushSettings push={push} busy={busy} />
              <NotificationSwitch icon="mail" label="Email notifications" checked={value.email_notifications} disabled={busy || !value.email_available}
                description={value.email_available ? undefined : 'Add a verified email address to receive emails.'}
                onChange={email_notifications => void channels.change({ email_notifications }).catch(() => {})} />
            </Card>
          ) : !error && <LoadingState spinner label="Loading notifications…" />}
          {!!error && (!value || pending || localFailure) && <ErrorState error={error} disabled={busy || saving}
            retryLabel={pending && !localFailure ? 'Retry sync' : 'Retry notifications'} onRetry={() => void channels.retry()} />}
          {!!push.state.error && <ErrorState error={push.state.error} disabled={busy} retryLabel="Retry push notifications"
            onRetry={() => void push.refresh().catch(() => {})} />}
        </DialogScrollBody>
        <CloseDialogActions disabled={busy} onClose={close} />
      </KeyboardDialog>
    </>
  );
}
