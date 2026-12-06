import { EmptyState } from './UIStates';
import KeyboardDialog, { CancelDialogActions, CloseDialogActions, DialogError, DialogScrollBody, Dialog } from './KeyboardDialog';
import OverflowMenu from './OverflowMenu';
import React, { useState } from 'react';
import { Linking } from 'react-native';
import { Text } from 'react-native-paper';
import type { ChatMessage } from './billChat';
import { TextField } from './FormFields';
import PersonRow from './PersonRow';
import RowGroup from './RowGroup';
import { Button, SectionHeading, SettingsRow, useUI } from './ui';

export function ChatMenu({
  own,
  disabled,
  onReport,
  onBlock,
}: {
  own: boolean;
  disabled: boolean;
  onReport: (kind: 'message' | 'user') => void;
  onBlock: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (own) return null;
  return (
    <OverflowMenu open={open} onClose={() => setOpen(false)} onOpen={() => setOpen(true)} disabled={disabled} label="Message options">
      <Button
        layout="menu"
        icon="feedback"
        title="Report message"
        onPress={() => {
          setOpen(false);
          onReport('message');
        }}
      />
      <Button
        layout="menu"
        icon="me"
        title="Report user"
        onPress={() => {
          setOpen(false);
          onReport('user');
        }}
      />
      <Button
        layout="menu"
        icon="privacy"
        title="Block chat user"
        onPress={() => {
          setOpen(false);
          onBlock();
        }}
      />
    </OverflowMenu>
  );
}
export default function ChatControls({
  report,
  blocked,
  policyUrl,
  busy,
  error,
  onClose,
  onReport,
  onUnblock,
}: {
  report: { message: ChatMessage; kind: 'message' | 'user' } | null;
  blocked: { id: string; name: string }[] | null;
  policyUrl: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onReport: (reason: string) => void;
  onUnblock: (id: string) => void;
}) {
  const { ui } = useUI(),
    [reason, setReason] = useState('');
  return (
    <KeyboardDialog visible={!!report || blocked !== null} onDismiss={onClose} dismissable={!busy}>
      <Dialog.Title aria-level={2}>{report ? `Report ${report.kind}` : 'Chat settings'}</Dialog.Title>
      <DialogScrollBody>
        {report ? (
          <>
            <Text style={ui.body}>Tell support what happened. Reports are private.</Text>
            <TextField
              label="Reason"
              autoFocus={!busy}
              multiline
              maxLength={500}
              value={reason}
              onChangeText={setReason}
              editable={!busy}
            />
          </>
        ) : (
          <>
            <SettingsRow icon="privacy" label="Chat policy" external onPress={() => void Linking.openURL(policyUrl)} />
            <SettingsRow icon="help" label="Support" external onPress={() => void Linking.openURL('mailto:mail@merosplit.com')} />
            <SectionHeading level={3}>Blocked chat users</SectionHeading>
            {blocked?.length ? (
              <RowGroup>
                {blocked.map((row) => (
                  <PersonRow
                    key={row.id}
                    name={row.name}
                    trailing={
                      <Button
                        title="Unblock"
                        kind="text"
                        accessibilityLabel={`Unblock ${row.name}`}
                        disabled={busy}
                        onPress={() => onUnblock(row.id)}
                      />
                    }
                  />
                ))}
              </RowGroup>
            ) : (
              <EmptyState message="People you block will appear here." />
            )}
          </>
        )}
        <DialogError message={error} />
      </DialogScrollBody>
      {report ? (
        <CancelDialogActions disabled={busy} onCancel={onClose}>
          <Button
            title={busy ? 'Sending…' : 'Send report'}
            icon="feedback"
            kind="primary"
            numberOfLines={1}
            style={{ width: 148, maxWidth: '60%' }}
            disabled={busy || !reason.trim()}
            onPress={() => onReport(reason)}
          />
        </CancelDialogActions>
      ) : (
        <CloseDialogActions disabled={busy} onClose={onClose} />
      )}
    </KeyboardDialog>
  );
}
