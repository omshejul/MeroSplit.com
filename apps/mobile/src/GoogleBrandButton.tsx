import React, { useState } from 'react';
import { Image, Platform } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, radii, useUI } from './ui';
import { googleFontFamily } from './typography';

// Google brand colors are required for this sign-in control.
const googleColors = {
  dark: { fill: '#131314', border: '#8E918F', text: '#E3E3E3' },
  light: { fill: '#FFFFFF', border: '#747775', text: '#1F1F1F' },
};

export type GoogleBrandButtonProps = { disabled: boolean; onPress: () => void };

export default function GoogleBrandButton({ disabled, onPress }: GoogleBrandButtonProps) {
  const { dark, palette, ui } = useUI(),
    [focused, setFocused] = useState(false);
  const ios = Platform.OS === 'ios',
    web = Platform.OS === 'web';
  const colors = dark ? googleColors.dark : googleColors.light;
  return (
    <Button
      size="large"
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => ({
        width: '100%',
        maxWidth: 400,
        paddingVertical: 10,
        paddingHorizontal: ios ? 16 : 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: ios ? 12 : 10,
        borderRadius: radii.pill,
        borderWidth: 1,
        backgroundColor: colors.fill,
        borderColor: focused && !web ? palette.accent : colors.border,
        outlineWidth: focused ? 2 : 0,
        outlineStyle: 'solid',
        outlineColor: palette.accent,
        outlineOffset: 3,
        opacity: disabled ? 0.5 : pressed ? 0.65 : 1,
      })}
    >
      <Image
        source={
          web
            ? dark
              ? require('../assets/oauth/google-g-dark.svg')
              : require('../assets/oauth/google-g-light.svg')
            : dark
              ? require('../assets/oauth/google-g-dark.png')
              : require('../assets/oauth/google-g-light.png')
        }
        accessible={false}
        importantForAccessibility="no"
        resizeMode="contain"
        style={{ width: 20, height: 20, flexShrink: 0 }}
      />
      <Text
        style={{
          flexShrink: 1,
          textAlign: 'center',
          fontFamily: ui.body.fontFamily ? googleFontFamily : undefined,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: '500',
          color: colors.text,
        }}
      >
        Continue with Google
      </Text>
    </Button>
  );
}
