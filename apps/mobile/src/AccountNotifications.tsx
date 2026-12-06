import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { ErrorState, LoadingState } from './UIStates';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import PushSettings, { PushStatus, type PushControls } from './PushSettings';
import RowGroup from './RowGroup';
import NotificationSwitch from './NotificationSwitch';
import BalanceStatements from './BalanceStatements';
import { channelSummary } from './channelPreferences';
import type { NotificationChannels } from './useNotificationChannels';
import type { Session } from './types';
import { Button, ErrorText, SettingsRow, useUI } from './ui';

export default function AccountNotifications({
  session,
  push,
  channels,
  busy,
}: {
  session: Session;
  push: PushControls;
  channels: NotificationChannels;
  busy: boolean;
}) {
  const { ui } = useUI();
  const [open, setOpen] = useState(false),
    row = useRef<React.ComponentRef<typeof View>>(null);
  const { value, pending, saving, error } = channels.state;
  const localFailure = error.startsWith('Could not save on this device');
  function close() {
    setOpen(false);
    requestAnimationFrame(() => row.current?.focus());
  }
  return (
    <>
      <SettingsRow
        rowRef={row}
        icon="notifications"
        label="Notifications"
        value={value ? channelSummary(push.state.configured, value.email_notifications) : undefined}
        disabled={busy}
        onPress={() => setOpen(true)}
      />
      <KeyboardDialog
        label="Notifications"
        visible={open}
        dismissable={!busy}
        onDismiss={() => {
          if (!busy) close();
        }}
      >
        <Dialog.Title aria-level={2}>Notifications</Dialog.Title>
        <DialogScrollBody longList>
          <Text accessibilityLiveRegion="polite" style={ui.micro}>
            {saving ? 'Saving…' : pending && !localFailure ? 'Saved on this device. Syncing…' : 'Changes save automatically'}
          </Text>
          {value && (
            <>
              <RowGroup>
                <PushSettings push={push} busy={busy} />
                <NotificationSwitch
                  icon="mail"
                  label="Email notifications"
                  checked={value.email_notifications}
                  disabled={busy || !value.email_available}
                  onChange={(email_notifications) => {
                    void channels.change({ email_notifications }).catch(() => {});
                  }}
                />
              </RowGroup>
              <PushStatus push={push} busy={busy} hideSyncFeedback={pending || saving} />
              {!value.email_available && <Text style={ui.caption}>Add a verified email address to receive emails.</Text>}
              {value.email_notifications ? (
                <BalanceStatements session={session} visible={open} channels={channels} busy={busy} />
              ) : (
                <Text style={ui.caption}>Turn on email notifications to receive balance statements.</Text>
              )}
            </>
          )}
          {!!error && (!value || localFailure) && (
            <ErrorState
              error={error}
              disabled={busy}
              retryLabel="Retry notifications"
              onRetry={() => void channels.retry()}
            />
          )}
          <ErrorText live>{pending && !localFailure ? error : ''}</ErrorText>
          {pending && !!error && !localFailure && (
            <Button title="Retry sync" kind="text" disabled={busy} onPress={() => void channels.retry()} />
          )}
          {!value && !error && (
            <LoadingState spinner label="Loading notifications…" style={{ minHeight: 180, justifyContent: 'center' }} />
          )}
        </DialogScrollBody>
        <CloseDialogActions disabled={busy} onClose={close} />
      </KeyboardDialog>
    </>
  );
}
