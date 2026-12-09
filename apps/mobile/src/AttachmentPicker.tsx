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

export function AttachmentOptions({ disabled, onPick, inMenu = false }: {
  disabled: boolean; onPick: (source: MediaSource) => void; inMenu?: boolean;
}) {
  return (
    <>
      {canTakePhoto() && (
        <PickerRow
          label="Take photo"
          icon="camera"
          disabled={disabled}
          style={inMenu && rowShape}
          onPress={() => {
            if (!disabled) onPick('camera');
          }}
        />
      )}
      <PickerRow
        label="Choose photo"
        icon="photo"
        disabled={disabled}
        style={inMenu && rowShape}
        onPress={() => {
          if (!disabled) onPick(true);
        }}
      />
      <PickerRow
        label="Choose file"
        icon="file"
        disabled={disabled}
        style={inMenu && rowShape}
        onPress={() => {
          if (!disabled) onPick(false);
        }}
      />
    </>
  );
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
  return (
    <PopoverMenu visible={visible && !disabled} anchor={anchor} onDismiss={onDismiss}>
      <AttachmentOptions
        inMenu
        disabled={disabled}
        onPick={(source) => {
          if (!disabled) {
            onDismiss();
            onPick(source);
          }
        }}
      />
    </PopoverMenu>
  );
}
