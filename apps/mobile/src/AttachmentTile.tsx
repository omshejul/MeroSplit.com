import React from 'react';
import { ActivityIndicator, Platform, View, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { Icon, IconButton, radii, useUI } from './ui';

export const attachmentDiameter = 64;
const attachmentRadius = attachmentDiameter / 2;
const countDiameter = 20;
const countInset = 8;
const webFocusGeometry: ViewStyle = { outlineOffset: -2 };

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
  const addBadge = canAdd && !warning && count === 0;
  const symbol = <Icon name="attachment" size={26} color={palette.accent} />;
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
        style={[
          { borderRadius: attachmentRadius, backgroundColor: palette.accentTint, overflow: 'hidden' },
          Platform.OS === 'web' && webFocusGeometry,
        ]}
        icon={() => loading ? <ActivityIndicator color={palette.accent} /> : thumbnail ?? (
          <View style={(addBadge || count > 0) && { transform: [{ translateX: -3 }, { translateY: 3 }] }}>{symbol}</View>
        )}
      />
      {!loading && addBadge && (
        <View pointerEvents="none" accessible={false} aria-hidden style={{ position: 'absolute', top: 12, right: 12 }}>
          <Icon name="add" size={14} color={palette.accent} />
        </View>
      )}
      {!loading && (warning || count > 0) && (
        <View
          pointerEvents="none"
          accessible={false}
          aria-hidden
          style={{
            position: 'absolute',
            top: countInset,
            right: countInset,
            width: countDiameter,
            height: countDiameter,
            borderRadius: radii.pill,
            backgroundColor: count > 0 ? palette.accent : palette.warning,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text maxFontSizeMultiplier={1.2} style={[ui.micro, { fontWeight: '600', color: count > 0 ? palette.onAccent : palette.background }]}>
            {count > 0 ? count > 99 ? '99+' : count : '!'}
          </Text>
        </View>
      )}
    </View>
  );
}
