import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Icon, IconButton, radii, useUI } from './ui';

export const attachmentDiameter = 64;

export default function AttachmentTile({
  thumbnail,
  count = 0,
  warning = false,
  loading = false,
  canAdd = false,
  label,
  disabled,
  onPress,
  triggerRef,
}: {
  thumbnail?: React.ReactNode;
  count?: number;
  warning?: boolean;
  loading?: boolean;
  canAdd?: boolean;
  label: string;
  disabled: boolean;
  onPress?: () => void;
  triggerRef?: React.Ref<React.ComponentRef<typeof View>>;
}) {
  const { palette, ui } = useUI();
  return (
    <View style={{ width: attachmentDiameter, height: attachmentDiameter }}>
      <IconButton
        ref={triggerRef}
        diameter={attachmentDiameter}
        focusRingInset
        accessibilityLabel={label}
        accessibilityState={{ busy: loading }}
        disabled={disabled}
        onPress={onPress}
        style={{ overflow: 'hidden' }}
        icon={() => (loading ? <ActivityIndicator color={palette.accent} /> : (thumbnail ?? <Icon name="attachment" size={26} />))}
      />
      {!loading && (warning || count > 0 || canAdd) && (
        <View
          pointerEvents="none"
          accessible={false}
          aria-hidden
          style={{
            position: 'absolute',
            top: -2,
            right: -2,
            minWidth: 22,
            height: 22,
            paddingHorizontal: 4,
            borderRadius: radii.pill,
            borderWidth: 2,
            borderColor: palette.background,
            backgroundColor: warning ? palette.warning : count ? palette.text : palette.accent,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {warning || count ? (
            <Text maxFontSizeMultiplier={1.2} style={[ui.micro, { fontWeight: '600', color: palette.background }]}>
              {warning ? '!' : count}
            </Text>
          ) : (
            <Icon name="add" size={12} color={palette.onAccent} />
          )}
        </View>
      )}
    </View>
  );
}
