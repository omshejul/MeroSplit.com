import React from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useRowDivider } from './rowDividers';
import { Button, Icon, useUI, type IconName } from './ui';

export function SettingsRow({
  icon,
  label,
  value,
  description,
  wrapValue = false,
  minLines,
  reserveValue,
  disabled = false,
  onPress,
  rowRef,
  danger = false,
  chevron = true,
  external = false,
  divider,
}: {
  divider?: boolean;
  icon: IconName;
  label: string;
  value?: string;
  description?: string;
  wrapValue?: boolean;
  minLines?: number;
  reserveValue?: boolean;
  disabled?: boolean;
  onPress: () => void;
  rowRef?: React.Ref<React.ComponentRef<typeof View>>;
  danger?: boolean;
  chevron?: boolean;
  external?: boolean;
}) {
  const { ui, palette } = useUI(),
    separated = useRowDivider(divider);
  return (
    <Button
      ref={rowRef}
      layout="bare"
      accessibilityLabel={[label, description, value].filter(Boolean).join(', ')}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          paddingVertical: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          borderBottomWidth: separated ? StyleSheet.hairlineWidth : 0,
          borderBottomColor: palette.line,
          opacity: disabled ? 0.4 : 1,
        },
        pressed && { backgroundColor: palette.soft },
      ]}
    >
      <Icon name={icon} size={20} color={danger ? palette.error : palette.muted} />
      <View
        style={[
          { flex: 1, minWidth: 0, gap: 3 },
          wrapValue && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 12 },
          minLines ? { minHeight: 23 * minLines * PixelRatio.getFontScale() } : undefined,
        ]}
      >
        <Text style={[ui.body, danger && { color: palette.error }]}>{label}</Text>
        {!!description && <Text style={ui.caption}>{description}</Text>}
        {wrapValue && value !== undefined && <Text style={[ui.caption, { maxWidth: '100%' }]}>{value}</Text>}
      </View>
      {!wrapValue && (value !== undefined || reserveValue) && (
        <Text aria-hidden={value === undefined} numberOfLines={1} style={[ui.caption, { maxWidth: '45%' }]}>
          {value ?? ' '}
        </Text>
      )}
      {chevron && <Icon name={external ? 'external' : 'next'} size={16} color={palette.muted} />}
    </Button>
  );
}
