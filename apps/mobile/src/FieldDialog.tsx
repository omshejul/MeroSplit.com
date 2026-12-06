import React from 'react';
import KeyboardDialog from './KeyboardDialog';
import { Dialog, DialogScrollBody, CancelDialogActions } from './DialogParts';
import { Button } from './ui';
import { StatusSlot } from './UIStates';
export default function FieldDialog({ title, visible, disabled, canSave, saveLabel = 'Save', onClose, onDismissed, onShow, onSave, error, children, maxHeight = 280 }: {
  title: string; visible: boolean; disabled: boolean; canSave: boolean; saveLabel?: string; onClose: () => void; onDismissed?: () => void; onShow?: () => void; onSave: () => void; error?: string; children: React.ReactNode; maxHeight?: number;
}) {
  return <KeyboardDialog label={title} visible={visible} dismissable={!disabled} onDismiss={() => { if (!disabled) onClose(); }} onDismissed={onDismissed} onShow={onShow}>
    <Dialog.Title>{title}</Dialog.Title><DialogScrollBody fixedHeight={error !== undefined} maxHeight={maxHeight} gap={8}>{children}{error !== undefined && <StatusSlot error message={error} />}</DialogScrollBody>
    <CancelDialogActions disabled={disabled} onCancel={onClose}><Button title={saveLabel} kind="primary" numberOfLines={1} style={{ width: 120, maxWidth: '50%' }} disabled={disabled || !canSave} onPress={onSave} /></CancelDialogActions>
  </KeyboardDialog>;
}
