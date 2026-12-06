import React from 'react';
import { Text } from 'react-native-paper';
import KeyboardDialog, { CancelDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import { Button, useUI, type IconName } from './ui';

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  action: string;
  kind?: 'primary' | 'destructive';
  disabled?: boolean;
  confirmDisabled?: boolean;
  icon?: IconName;
  children?: React.ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  visible,
  title,
  message,
  action,
  kind = 'destructive',
  disabled = false,
  confirmDisabled = false,
  icon,
  children,
  onCancel,
  onConfirm,
}: Props) {
  const { ui } = useUI();
  return (
    <KeyboardDialog visible={visible} dismissable={!disabled} onDismiss={onCancel} label={title}>
      <Dialog.Title icon={icon}>{title}</Dialog.Title>
      {(message || children) && (
        <DialogScrollBody>
          {message && <Text style={ui.body}>{message}</Text>}
          {children}
        </DialogScrollBody>
      )}
      <CancelDialogActions disabled={disabled} onCancel={onCancel}>
        <Button title={action} kind={kind} disabled={disabled || confirmDisabled} onPress={onConfirm} />
      </CancelDialogActions>
    </KeyboardDialog>
  );
}
