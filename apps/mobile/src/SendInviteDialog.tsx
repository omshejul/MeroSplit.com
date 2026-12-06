import React from 'react';
import { Text } from 'react-native-paper';
import FieldDialog from './FieldDialog';
import { useUI } from './ui';

export default function SendInviteDialog({ visible, email, busy, error, onSend, onCancel }: {
  visible: boolean; email: string; busy: boolean; error: string; onSend: () => void; onCancel: () => void;
}) {
  const { ui } = useUI();
  return <FieldDialog visible={visible} title="Send invite?" icon="mail" disabled={busy} canSave error={error}
    saveLabel="Send" workingLabel="Sending…" onClose={onCancel} onSave={onSend}>
    <Text style={ui.body}>Send an invite to {email}?</Text>
  </FieldDialog>;
}
