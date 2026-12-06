import React, { useState } from 'react';
import * as Crypto from 'expo-crypto';
import { FieldDialog } from './KeyboardDialog';
import { PersonDetailsFields } from './FormFields';
import type { Participant } from './types';

type Props = {
  visible: boolean;
  disabled: boolean;
  onCancel: () => void;
  onAdd: (person: Participant) => void;
};

export function AddBillPersonDialog({ visible, disabled, onCancel, onAdd }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<{ name?: string; email?: string }>({});

  function clear() {
    setName('');
    setEmail('');
    setError({});
  }

  function add() {
    if (disabled) return;
    const contact = email.trim().toLowerCase();
    if (!name.trim()) {
      setError({ name: 'Enter a name.' });
      return;
    }
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
      setError({ email: 'Enter a valid email.' });
      return;
    }
    onAdd({ id: Crypto.randomUUID(), name: name.trim(), ...(contact ? { email: contact } : {}) });
    clear();
  }

  return (
    <FieldDialog
      visible={visible}
      title="Add person"
      icon="personAdd"
      disabled={disabled}
      canSave={!!name.trim()}
      saveLabel={disabled ? 'Adding…' : 'Add person'}
      onClose={() => {
        onCancel();
        clear();
      }}
      onSave={add}
    >
      <PersonDetailsFields
        name={{
          label: 'Name',
          autoFocus: !disabled,
          value: name,
          maxLength: 120,
          error: error.name,
          onChangeText: (value) => {
            setName(value);
            if (error.name) setError({});
          },
        }}
        email={{
          label: 'Email (optional)',
          value: email,
          maxLength: 254,
          error: error.email,
          onChangeText: (value) => {
            setEmail(value);
            if (error.email) setError({});
          },
        }}
      />
    </FieldDialog>
  );
}
