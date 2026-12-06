import React from 'react';
import { Text } from 'react-native-paper';
import KeyboardDialog, { CancelDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import { Button, useUI } from './ui';

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  action: string;
  kind?: 'primary' | 'destructive';
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({ visible, title, message, action, kind = 'destructive', disabled = false, onCancel, onConfirm }: Props) {
  const { ui } = useUI();
  return (
    <KeyboardDialog visible={visible} dismissable={!disabled} onDismiss={onCancel} label={title}>
      <Dialog.Title>{title}</Dialog.Title>
      {message && (
        <DialogScrollBody>
          <Text style={ui.body}>{message}</Text>
        </DialogScrollBody>
      )}
      <CancelDialogActions disabled={disabled} onCancel={onCancel}>
        <Button title={action} kind={kind} disabled={disabled} onPress={onConfirm} />
      </CancelDialogActions>
    </KeyboardDialog>
  );
}
