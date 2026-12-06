import { EmptyState } from './UIStates';
import KeyboardDialog, { CloseDialogActions, DialogScrollBody, Dialog } from './KeyboardDialog';
import { ErrorText } from './ui';
import OverflowMenu from './OverflowMenu';
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Text } from 'react-native-paper';
import type { ChatMessage } from './billChat';
import { TextField } from './FormFields';
import { Icon, Button, SettingsRow, useUI } from './ui';

export function ChatMenu({ own, disabled, onReport, onBlock }: { own: boolean; disabled: boolean; onReport: (kind: 'message' | 'user') => void; onBlock: () => void }) {
  const [open, setOpen] = useState(false);
  if (own) return null;
  return <OverflowMenu open={open} onClose={() => setOpen(false)} onOpen={() => setOpen(true)} disabled={disabled} label="Message options">
    <Button layout="menu" icon="feedback" title="Report message" onPress={() => { setOpen(false); onReport('message'); }} />
    <Button layout="menu" icon="me" title="Report user" onPress={() => { setOpen(false); onReport('user'); }} />
    <Button layout="menu" icon="privacy" title="Block chat user" onPress={() => { setOpen(false); onBlock(); }} />
  </OverflowMenu>;
}
export default function ChatControls({ report, blocked, policyUrl, busy, error, onClose, onReport, onUnblock }: {
  report: { message: ChatMessage; kind: 'message' | 'user' } | null;
  blocked: { id: string; name: string }[] | null; policyUrl: string; busy: boolean; error: string;
  onClose: () => void; onReport: (reason: string) => void; onUnblock: (id: string) => void;
}) {
  const { ui } = useUI(), [reason, setReason] = useState('');
  return <KeyboardDialog visible={!!report || blocked !== null} onDismiss={onClose} dismissable={!busy}>
    <Dialog.Title aria-level={2}>{report ? `Report ${report.kind}` : 'Chat settings'}</Dialog.Title>
    <DialogScrollBody>
      {report ? <><Text style={ui.body}>Tell support what happened. Reports are private.</Text><TextField label="Reason" autoFocus={!busy} multiline maxLength={500} value={reason} onChangeText={setReason} editable={!busy} /></> : <>
        <SettingsRow icon="privacy" label="Chat policy" external onPress={() => void Linking.openURL(policyUrl)} />
        <SettingsRow icon="help" label="Support" external onPress={() => void Linking.openURL('mailto:mail@merosplit.com')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8 }}><Icon name="privacy" size={18} /><Text style={ui.label}>Blocked chat users</Text></View>
        {!blocked?.length && <EmptyState message="People you block will appear here." style={{ paddingLeft: 26, paddingBottom: 12 }} />}
        {blocked?.map(row => <SettingsRow key={row.id} label={row.name} value="Unblock" icon="people" chevron={false} disabled={busy} onPress={() => onUnblock(row.id)} />)}
      </>}
      {!!error && <ErrorText live>{error}</ErrorText>}
    </DialogScrollBody>
    {report ? (
      <Dialog.Actions>
        <Button title="Cancel" kind="text" disabled={busy} onPress={onClose} />
        <Button
          title={busy ? 'Sending…' : 'Send report'}
          icon="feedback"
          kind="primary"
          numberOfLines={1} style={{ width: 148, maxWidth: '60%' }}
          disabled={busy || !reason.trim()}
          onPress={() => onReport(reason)}
        />
      </Dialog.Actions>
    ) : <CloseDialogActions disabled={busy} onClose={onClose} />}
  </KeyboardDialog>;
}
