import React, { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { SettingsRow } from './ui';

export default function SignOutRow({
  disabled,
  durable,
  onSignOut,
}: {
  disabled: boolean;
  durable: boolean;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const message = durable
    ? 'Saved changes stay on this device for your next sign-in to this account.'
    : 'Export any temporary unsent changes before leaving. They will end when this tab closes.';
  return (
    <>
      <SettingsRow label="Sign out" icon="back" chevron={false} disabled={disabled} onPress={() => setOpen(true)} />
      <ConfirmDialog
        visible={open}
        title="Sign out?"
        message={message}
        action="Sign out"
        disabled={disabled}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onSignOut();
        }}
      />
    </>
  );
}
