import React from 'react';
import { FieldDialog } from './KeyboardDialog';
import type { Feedback } from './memberSettingsTypes';
import { PersonDetailsFields } from './FormFields';
import { Button } from './ui';

export default function AddPersonDialog({
  visible,
  disabled,
  working,
  archived,
  name,
  email,
  onName,
  onEmail,
  onClose,
  onDismissed,
  onSave,
  onLink,
  feedback,
}: {
  visible: boolean;
  disabled: boolean;
  working: boolean;
  archived: boolean;
  name: string;
  email: string;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  onClose: () => void;
  onDismissed?: () => void;
  onSave: () => void;
  onLink: () => void;
  feedback: Feedback;
}) {
  const error = feedback?.section === 'add-person' && feedback.error ? feedback : null;
  return (
    <FieldDialog
      visible={visible}
      title="Add person"
      icon="personAdd"
      disabled={disabled}
      canSave={!!name.trim() && !archived}
      saveLabel={working ? 'Adding…' : 'Add person'}
      onClose={onClose}
      onDismissed={onDismissed}
      onSave={onSave}
      error={error?.field ? undefined : error?.text}
    >
      <PersonDetailsFields
        name={{
          label: 'Name',
          autoFocus: !disabled,
          value: name,
          onChangeText: onName,
          editable: !disabled,
          maxLength: 120,
          error: error?.field === 'name' ? error.text : undefined,
        }}
        email={{
          label: 'Email (optional)',
          value: email,
          onChangeText: onEmail,
          editable: !disabled,
          maxLength: 254,
          error: error?.field === 'email' ? error.text : undefined,
        }}
      />
      <Button title={'Copy group link'} icon="copy" kind="tonal" disabled={disabled || archived} onPress={onLink} />
    </FieldDialog>
  );
}
