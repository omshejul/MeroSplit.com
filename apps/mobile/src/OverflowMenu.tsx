import React from 'react';
import { PopoverMenu } from './PopoverMenu';
import { Button } from './ui';

export default function OverflowMenu({ open, disabled, label, onOpen, onClose, children }: {
  open: boolean; disabled: boolean; label: string; onOpen: () => void; onClose: () => void; children: React.ReactNode;
}) {
  return <PopoverMenu visible={open} onDismiss={onClose} anchor={<Button iconOnly icon="more" kind="tonal" accessibilityLabel={label} disabled={disabled}
    onPress={onOpen} />}>{children}</PopoverMenu>;
}
