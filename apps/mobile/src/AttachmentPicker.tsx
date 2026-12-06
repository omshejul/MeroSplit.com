import React, { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { Menu } from 'react-native-paper';
import { radii, useUI } from './ui';
import { concentricRadius } from './theme';
import { PickerRow } from './PickerRow';
import { useDialogRegistration } from './KeyboardDialog';
import { canTakePhoto } from './cameraSupport';
import type { MediaSource } from './media';

const menuInset = 4;
const rowRadius = concentricRadius(radii.surface, menuInset);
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

// Paper Menu measures this exact anchor and expands from it. Its theme also
// disables the transition when the user requests reduced motion.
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
  const { palette } = useUI();
  useDialogRegistration(visible && !disabled);
  useEffect(() => {
    if (!visible || disabled || Platform.OS === 'web') return;
    // Paper dismisses on Back but does not consume it. Keep navigation in place.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onDismiss();
      return true;
    });
    return () => subscription.remove();
  }, [visible, disabled, onDismiss]);
  return (
    <Menu
      visible={visible && !disabled}
      anchor={anchor}
      anchorPosition="bottom"
      onDismiss={onDismiss}
      overlayAccessibilityLabel="Cancel"
      contentStyle={{
        width: 248,
        padding: menuInset,
        borderRadius: radii.surface,
        backgroundColor: palette.surface,
      }}
    >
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
    </Menu>
  );
}
