import { useLoading } from './LoadingOverlay';
import { ConfirmDialog } from './ConfirmDialog';
import React, { useRef, useState } from 'react';
import { accountDeletionInput } from './accountDeletion';
import { EmailField, TextField } from './FormFields';
import { ErrorText, SettingsRow } from './ui';

export default function DeleteAccount({
  email: currentEmail,
  busy,
  onDelete,
}: {
  email: string;
  busy: boolean;
  onDelete: (body: { confirmation: 'delete'; email: string }) => Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [confirmation, setConfirmation] = useState(''),
    [email, setEmail] = useState(''),
    [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const lock = useRef(false),
    disabled = busy || working;
  let valid = false;
  useLoading(working);
  try {
    accountDeletionInput(confirmation, email, currentEmail);
    valid = true;
  } catch {
    /* The button stays disabled until both fields match. */
  }
  async function remove() {
    if (disabled || lock.current) return;
    try {
      const body = accountDeletionInput(confirmation, email, currentEmail);
      lock.current = true;
      setWorking(true);
      setError('');
      await onDelete(body);
      setOpen(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete the account. Try again.');
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  return (
    <>
      <SettingsRow
        label="Delete account"
        icon="remove"
        danger
        chevron={false}
        disabled={busy}
        onPress={() => {
          setConfirmation('');
          setEmail('');
          setError('');
          setOpen(true);
        }}
      />
      <ConfirmDialog
        visible={open}
        title="Delete account?"
        icon="remove"
        action="Delete account"
        disabled={disabled}
        confirmDisabled={!valid}
        onCancel={() => setOpen(false)}
        onConfirm={() => void remove()}
        message="Export first. Your account, files and unsent work will be deleted. Other members keep anonymous amounts and payment history."
      >
        <TextField
          label="Type “delete”"
          value={confirmation}
          onChangeText={setConfirmation}
          autoCorrect={false}
          autoCapitalize="none"
          editable={!disabled}
        />
        <EmailField label="Current email" value={email} onChangeText={setEmail} editable={!disabled} />
        <ErrorText live>{error}</ErrorText>
      </ConfirmDialog>
    </>
  );
}
