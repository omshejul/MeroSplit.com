import React from 'react';
import { PopoverMenu, popoverMenuInset } from './PopoverMenu';
import { radii } from './ui';
import { concentricRadius } from './theme';
import { PickerRow } from './PickerRow';
import { canTakePhoto } from './cameraSupport';
import type { MediaSource } from './media';

const rowRadius = concentricRadius(radii.surface, popoverMenuInset);
const rowInset = 8;
const rowShape = { borderRadius: rowRadius, minHeight: 52, paddingHorizontal: rowInset };

const choices = [
  { icon: 'camera', label: 'Take photo', source: 'camera' },
  { icon: 'photo', label: 'Choose photo', source: true },
  { icon: 'file', label: 'Choose file', source: false },
] as const;

export function AttachmentOptions({ disabled, onPick, inMenu = false }: {
  disabled: boolean; onPick: (source: MediaSource) => void; inMenu?: boolean;
}) {
  return <>{choices.slice(canTakePhoto() ? 0 : 1).map(({ icon, label, source }) => (
    <PickerRow key={icon} label={label} icon={icon} disabled={disabled} style={inMenu && rowShape}
      onPress={() => { if (!disabled) onPick(source); }} />
  ))}</>;
}

export default function AttachmentPicker({
  visible,
  disabled,
  anchor,
  onDismiss,
  onPick,
}: {
  visible: boolean;
  disabled: boolean;
  anchor: React.ReactNode;
  onDismiss: () => void;
  onPick: (source: MediaSource) => void;
}) {
  return <PopoverMenu visible={visible && !disabled} anchor={anchor} onDismiss={onDismiss}>
    <AttachmentOptions inMenu disabled={disabled} onPick={source => { onDismiss(); onPick(source); }} />
  </PopoverMenu>;
}
