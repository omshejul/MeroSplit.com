import React from 'react';
import { FieldDialog } from './KeyboardDialog';
import type { Feedback } from './memberSettingsTypes';
import { EmailField } from './FormFields';
import type { Participant } from './types';

export default function PersonEmailDialog({
  person,
  email,
  disabled,
  working,
  unavailable,
  onEmail,
  onClose,
  onDismissed,
  onSave,
  feedback,
}: {
  person?: Participant;
  email: string;
  disabled: boolean;
  working: boolean;
  unavailable: boolean;
  onEmail: (value: string) => void;
  onClose: () => void;
  onDismissed?: () => void;
  onSave: () => void;
  feedback: Feedback;
}) {
  const error = feedback?.section === `email-invite:${person?.id}` && feedback.error ? feedback : null;
  return (
    <FieldDialog
      visible={!!person}
      title={`Add email for ${person?.name}`}
      disabled={disabled}
      canSave={!unavailable && !!email.trim()}
      saveLabel={working ? 'Saving email…' : 'Save email'}
      onClose={onClose}
      onDismissed={onDismissed}
      onSave={onSave}
      error={error?.field ? undefined : error?.text}
    >
      <EmailField
        label="Email"
        value={email}
        onChangeText={onEmail}
        editable={!disabled && !unavailable}
        maxLength={254}
        autoFocus
        error={error?.field ? error.text : undefined}
      />
    </FieldDialog>
  );
}
