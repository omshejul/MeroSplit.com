import React, { useState } from 'react';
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
  layout?: 'bare' | 'menu';
  icon?: ButtonIcon;
  iconOnly?: boolean;
  size?: ButtonSize;
  compact?: boolean;
  small?: boolean;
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
    disabled = false,
    compact = false,
    small = false,
    size = small ? 'small' : 'regular',
    maxFontSizeMultiplier,
    numberOfLines,
    style,
    labelStyle,
    accessibilityLabel,
    accessibilityRole = 'button',
    accessibilityState,
    onFocus,
    onBlur,
    hitSlop,
    ...props
  },
  ref,
) {
  const { palette, ui } = useUI();
  const [focused, setFocused] = useState(false);
  const bare = layout === 'bare',
    menu = layout === 'menu';
  const color =
    bare || menu || kind === 'text'
      ? palette.text
      : kind === 'primary'
        ? palette.onAccent
        : kind === 'destructive'
          ? palette.negative
          : palette.accent;
  const backgroundColor =
    menu || kind === 'text' ? 'transparent' : kind === 'primary' ? palette.accent : kind === 'destructive' ? palette.negativeSoft : palette.soft;
  const iconSize = size === 'small' ? 16 : 18;
  icon ??= titleIcons[title ?? ''];
  const glyph = typeof icon === 'function' ? icon({ size: iconSize, color }) : icon ? <Icon name={icon} size={iconSize} color={color} /> : null;
  const justifyContent = menu ? 'flex-start' : 'center';
  const minHeight = buttonHeights[size];

  return (
    <Pressable
      {...props}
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
      onPointerDown={(event) => {
        if (Platform.OS === 'web') setFocused(false);
        props.onPointerDown?.(event);
      }}
      hitSlop={hitSlop ?? (!bare && !menu && size === 'small' ? { top: 6, bottom: 6, left: 2, right: 2 } : undefined)}
      onFocus={(event) => {
        const target = event.currentTarget as unknown as { matches?: (selector: string) => boolean };
        setFocused(Platform.OS === 'web' && !!target.matches?.(':focus-visible'));
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={(state) => [
        !bare && {
          minHeight,
          minWidth: iconOnly ? minHeight : compact ? 64 : 80,
          paddingHorizontal: iconOnly ? 0 : size === 'small' ? 12 : 16,
          paddingVertical: size === 'small' ? 4 : 8,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent,
          gap: 8,
          borderRadius: radii.pill,
          backgroundColor,
          opacity: disabled ? 0.4 : state.pressed ? pressedOpacity : 1,
        },
        bare && state.pressed && { opacity: pressedOpacity },
        Platform.OS === 'web' &&
          focused && {
            outlineWidth: 2,
            outlineStyle: 'solid',
            outlineColor: palette.accent,
            outlineOffset: 2,
          },
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      {children ?? (
        <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent, gap: 8, flexShrink: 1 }}>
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
                { color, fontSize: 14, lineHeight: 20, fontWeight: '500', textAlign: menu ? 'left' : 'center', flexShrink: 1 },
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
