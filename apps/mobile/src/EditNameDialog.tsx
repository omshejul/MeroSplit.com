import React from 'react';
import { FieldDialog } from './KeyboardDialog';
import type { Feedback } from './memberSettingsTypes';
import { TextField } from './FormFields';
import type { Participant } from './types';

export default function EditNameDialog({
  person,
  name,
  disabled,
  working,
  unavailable,
  onName,
  onClose,
  onSave,
  feedback,
}: {
  person?: Participant;
  name: string;
  disabled: boolean;
  working: boolean;
  unavailable: boolean;
  onName: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  feedback: Feedback;
}) {
  return (
    <FieldDialog
      visible={!!person}
      title="Edit name"
      disabled={disabled}
      canSave={!unavailable && !!name.trim() && name.trim() !== person?.name}
      saveLabel={working ? 'Saving name…' : 'Save name'}
      onClose={onClose}
      onSave={onSave}
      error={feedback?.section === 'person-name' && feedback.error ? feedback.text : undefined}
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={onName}
        editable={!disabled && !unavailable}
        autoFocus
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={120}
      />
    </FieldDialog>
  );
}
