import React from 'react';
import { StyleSheet } from 'react-native';
import type { Text } from 'react-native-paper';
import { appFontFamily } from './typography';
import { useUI } from './ui';

export default function FieldLabel({ nativeID, style, children }: React.ComponentProps<typeof Text>) {
  const { ui } = useUI();
  const text = StyleSheet.flatten([ui.label, style]);
  return React.createElement('label', {
    htmlFor: nativeID,
    style: {
      ...text,
      fontFamily: text?.fontFamily ?? appFontFamily,
      display: 'block',
      lineHeight: String(text?.lineHeight ?? ui.label.lineHeight) + 'px',
    } as React.CSSProperties,
  }, children);
}
