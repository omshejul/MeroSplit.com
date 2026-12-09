import OverflowMenu from './OverflowMenu';
import React from 'react';

import { PopoverMenuItem } from './PopoverMenu';

export default function RemoveMediaMenu({ open, disabled, label, removeLabel, onOpen, onClose, onRemove }: {
  open: boolean; disabled: boolean; label: string; removeLabel: string;
  onOpen: () => void; onClose: () => void; onRemove: () => void;
}) {
  return <OverflowMenu open={open} onClose={onClose} onOpen={onOpen} disabled={disabled} label={label}>
    <PopoverMenuItem icon="remove" label={removeLabel} destructive disabled={disabled} onPress={() => { onClose(); onRemove(); }} />
  </OverflowMenu>;
}
