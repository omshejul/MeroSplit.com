import React from 'react';
import ChoiceGroup from './ChoiceGroup';
import { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import type { NotificationChannels } from './useNotificationChannels';

export default function StatementFrequency({ channels, busy, onClose }: {
  channels: NotificationChannels;
  busy: boolean;
  onClose: () => void;
}) {
  const preferences = channels.state.value;
  return <>
    <Dialog.Title icon="history">Statement frequency</Dialog.Title>
    <DialogScrollBody>
      <ChoiceGroup
        group="statement-frequency"
        options={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'weekly', label: 'Weekly' },
        ]}
        selected={preferences?.statement_enabled ? preferences.statement_frequency : ''}
        disabled={busy}
        onChoose={(value) => {
          const statement_frequency = value === 'weekly' ? 'weekly' : 'monthly';
          void channels.change({ statement_frequency }).catch(() => {});
        }}
      />
    </DialogScrollBody>
    <CloseDialogActions disabled={busy} onClose={onClose} />
  </>;
}
