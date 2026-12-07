import React from 'react';
import { Text } from 'react-native-paper';
import { sectionSpacing } from './theme';
import { useUI } from './ui';

export function SectionHeading({ style, level = 2, spacing = 'section', parentGap = 0, muted = false, ...props }:
  React.ComponentProps<typeof Text> & { level?: number; spacing?: 'section' | 'none'; parentGap?: number; muted?: boolean }) {
  const { ui } = useUI();
  const margins = spacing === 'section'
    ? { marginTop: sectionSpacing.above - parentGap, marginBottom: sectionSpacing.below - parentGap }
    : undefined;
  return <Text {...props} accessibilityRole="header" aria-level={level} style={[muted ? ui.label : ui.section, margins, style]} />;
}
