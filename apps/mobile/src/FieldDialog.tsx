import React from 'react';
import KeyboardDialog from './KeyboardDialog';
import { Dialog, DialogScrollBody, CancelDialogActions } from './DialogParts';
import DialogError from './DialogError';
import { View } from 'react-native';
import { Button, type IconName } from './ui';
export default function FieldDialog({ title, icon, visible, disabled, canSave, workingLabel = 'Saving…', saveLabel = 'Save', onClose, onDismissed, onSave, error, children, maxHeight = 280 }: {
  title: string; icon?: IconName; workingLabel?: string; visible: boolean; disabled: boolean; canSave: boolean; saveLabel?: string; onClose: () => void; onDismissed?: () => void; onSave: () => void; error?: string; children: React.ReactNode; maxHeight?: number;
}) {
  return <KeyboardDialog label={title} visible={visible} dismissable={!disabled} onDismiss={() => { if (!disabled) onClose(); }} onDismissed={onDismissed}>
    <Dialog.Title icon={icon}>{title}</Dialog.Title><DialogScrollBody maxHeight={maxHeight}>{children}</DialogScrollBody>
    {!!error && <View style={{ paddingHorizontal: 20 }}><DialogError message={error} /></View>}
    <CancelDialogActions disabled={disabled} onCancel={onClose}><Button title={disabled && !saveLabel.endsWith('…') ? workingLabel : saveLabel} kind="primary" numberOfLines={1} style={{ width: 120, maxWidth: '50%' }} disabled={disabled || !canSave} onPress={onSave} /></CancelDialogActions>
  </KeyboardDialog>;
}
