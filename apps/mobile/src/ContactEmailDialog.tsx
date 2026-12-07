import React from 'react';
import { Text } from 'react-native-paper';
import { EmailField } from './FormFields';
import { FieldDialog } from './KeyboardDialog';
import { useUI } from './ui';

export default function ContactEmailDialog({
  visible,
  disabled,
  working,
  archived,
  email,
  changed,
  saved,
  onChange,
  onClose,
  onSave,
  error,
}: {
  visible: boolean;
  disabled: boolean;
  working: boolean;
  archived: boolean;
  email: string;
  changed: boolean;
  saved: boolean;
  onChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  error?: string;
}) {
  const { ui } = useUI();
  return (
    <FieldDialog
      visible={visible}
      title="Contact email"
      icon="mail"
      disabled={disabled}
      canSave={changed && !archived}
      saveLabel={working ? 'Saving…' : 'Save contact'}
      onClose={onClose}
      onSave={onSave}
      error={error}
    >
      <EmailField
        label="Email (optional)"
        value={email}
        onChangeText={onChange}
        editable={!disabled && !archived}
        maxLength={254}
        autoFocus
      />
      <Text style={ui.caption}>
        {archived
          ? 'Reopen this group to change the email or send an invite.'
          : changed
            ? 'Save before sending an invite.'
            : saved
              ? 'Only this email can accept the invite.'
              : 'Add an email to invite them later.'}
      </Text>
    </FieldDialog>
  );
}
