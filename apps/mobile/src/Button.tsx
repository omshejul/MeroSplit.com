import React from 'react';
import { Platform, Pressable, View, type PressableProps, type StyleProp, type TextStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { tapHaptic } from './haptics';
import { Icon, type IconName } from './Icon';
import { radii, useUI } from './ui';

export const pressedOpacity = 0.65;
export const buttonHeights = { large: 52, regular: 44, small: 32 } as const;
type ButtonSize = keyof typeof buttonHeights;
export type ButtonIcon = IconName | ((props: { size: number; color: string }) => React.ReactNode);
type ButtonProps = Omit<PressableProps, 'children'> & {
  title?: string;
  children?: React.ReactNode;
  kind?: 'primary' | 'tonal' | 'text' | 'destructive';
  layout?: 'bare';
  icon?: ButtonIcon;
  iconOnly?: boolean;
  focusRingInset?: boolean;
  dismissBackdrop?: boolean;
  size?: ButtonSize;
  maxFontSizeMultiplier?: number;
  numberOfLines?: number;
  labelStyle?: StyleProp<TextStyle>;
};

const titleIcons: Record<string, IconName> = {
  Save: 'check',
  Refresh: 'refresh',
  Retry: 'refresh',
};

export const Button = React.forwardRef<React.ComponentRef<typeof View>, ButtonProps>(function Button(
  {
    title,
    children,
    kind = 'tonal',
    layout,
    icon,
    iconOnly = false,
    focusRingInset = false,
    dismissBackdrop = false,
    disabled = false,
    size = 'regular',
    maxFontSizeMultiplier,
    numberOfLines,
    style,
    labelStyle,
    accessibilityLabel,
    accessibilityRole = 'button',
    accessibilityState,
    hitSlop,
    ...props
  },
  ref,
) {
  const { palette, ui } = useUI();
  const bare = layout === 'bare';
  const color =
    bare || kind === 'text'
      ? palette.text
      : kind === 'primary'
        ? palette.onAccent
        : kind === 'destructive'
          ? palette.negative
          : palette.accent;
  const backgroundColor =
    kind === 'text' ? 'transparent' : kind === 'primary' ? palette.accent : kind === 'destructive' ? palette.negativeSoft : palette.soft;
  const iconSize = size === 'small' ? 16 : 18;
  icon ??= titleIcons[title ?? ''];
  const glyph = typeof icon === 'function' ? icon({ size: iconSize, color }) : icon ? <Icon name={icon} size={iconSize} color={color} /> : null;
  const minHeight = buttonHeights[size];
  const webBackdrop = Platform.OS === 'web' && dismissBackdrop;

  return (
    <Pressable
      {...props}
      {...(Platform.OS === 'web' && (focusRingInset || webBackdrop) ? {
        dataSet: { ...(focusRingInset && { focusInset: '' }), ...(webBackdrop && { dismissBackdrop: '' }) },
      } : {})}
      ref={ref}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      onPress={(event) => {
        if (!disabled && props.onPress) {
          tapHaptic();
          props.onPress(event);
        }
      }}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ ...accessibilityState, disabled }}
      onPressIn={(event) => props.onPressIn?.(event)}
      onPressOut={(event) => props.onPressOut?.(event)}
      hitSlop={hitSlop ?? (!bare && size === 'small' ? { top: 6, bottom: 6, left: 2, right: 2 } : undefined)}
      style={(state) => [
        !bare && {
          minHeight,
          minWidth: iconOnly ? minHeight : size === 'small' ? 64 : 80,
          paddingHorizontal: iconOnly ? 0 : size === 'small' ? 12 : 16,
          paddingVertical: size === 'small' ? 4 : 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: radii.pill,
          backgroundColor,
        },
        { opacity: webBackdrop ? 1 : disabled ? 0.4 : state.pressed ? pressedOpacity : 1 },
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      {children ?? (
        <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexShrink: 1 }}>
          {glyph && (
            <View accessible={false} aria-hidden>
              {glyph}
            </View>
          )}
          {!iconOnly && (
            <Text
              maxFontSizeMultiplier={maxFontSizeMultiplier}
              numberOfLines={numberOfLines}
              style={[
                ui.body,
                { color, fontSize: 14, lineHeight: 20, fontWeight: '500', textAlign: 'center', flexShrink: 1 },
                labelStyle,
              ]}
            >
              {title}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
});
