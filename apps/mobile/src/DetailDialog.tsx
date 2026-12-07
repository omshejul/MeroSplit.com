import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SettingsRow, type IconName } from './ui';

// Details open in a separate surface, leaving the surrounding screen in place.
export default function DetailDialog({ title, children, initialOpen = false, icon = 'info', busy = false, actions, replacement, padding, alignDone }: {
  title: string; children: React.ReactNode; initialOpen?: boolean; icon?: IconName; busy?: boolean;
  padding?: number;
  alignDone?: boolean;
  actions?: (close: () => void) => React.ReactNode;
  replacement?: { title: string; onDismiss: () => void; children: React.ReactNode };
}) {
  const [open, setOpen] = useState(initialOpen);
  const close = () => setOpen(false);
  return <>
    <SettingsRow icon={icon} label={title} disabled={busy} onPress={() => setOpen(true)} />
    <KeyboardDialog visible={open} dismissable={!busy} label={replacement?.title} onDismiss={() => { if (!busy) (replacement?.onDismiss ?? close)(); }}>
      {replacement?.children ?? <>
        <Dialog.Title icon={icon} padding={padding}>{title}</Dialog.Title>
        <DialogScrollBody gap={12} paddingHorizontal={padding}><View style={{ gap: 12 }}>{children}</View></DialogScrollBody>
        {actions ? actions(close) : <CloseDialogActions disabled={busy} onClose={close}
          style={alignDone ? { minWidth: 0, paddingHorizontal: 0 } : undefined} />}
      </>}
    </KeyboardDialog>
  </>;
}
