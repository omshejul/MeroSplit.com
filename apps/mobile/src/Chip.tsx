import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, Icon, radii, useUI, type IconName } from './ui';
import type { ButtonIcon } from './Button';

type Props = {
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  accessibilityRole?: 'button' | 'radio';
  tone?: 'accent' | 'positive' | 'negative';
  disabled?: boolean;
  singleLine?: boolean;
  leadingIcon?: ButtonIcon;
  trailingIcon?: IconName;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function Chip({
  label,
  accessibilityLabel,
  accessibilityRole = 'button',
  selected,
  tone = 'accent',
  disabled,
  singleLine,
  leadingIcon,
  trailingIcon,
  onPress,
  style,
}: Props) {
  const { palette, ui } = useUI();
  const color = selected ? palette.onAccent : palette[tone];
  const backgroundColor = selected ? palette.accent : tone === 'negative' ? palette.negativeSoft : palette.soft;
  const appearance = [styles.chip, { backgroundColor }, style];
  const content = (
    <>
      {typeof leadingIcon === 'function' ? leadingIcon({ color, size: 18 })
        : leadingIcon && <Icon name={leadingIcon} size={18} color={color} />}
      <Text numberOfLines={singleLine ? 1 : 2} style={[ui.label, { color, flexShrink: 1, textAlign: 'center' }]}>
        {label}
      </Text>
      {trailingIcon && <Icon name={trailingIcon} size={14} color={color} />}
    </>
  );
  return onPress ? (
    <Button
      layout="bare"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityRole === 'radio' ? { checked: selected } : { selected }}
      disabled={disabled}
      onPress={onPress}
      style={appearance}
    >
      {content}
    </Button>
  ) : (
    <View style={appearance}>{content}</View>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
});
