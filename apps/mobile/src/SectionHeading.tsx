import React from 'react';
import { Text } from 'react-native-paper';
import { useUI } from './ui';

export function SectionHeading({ style, level = 2, ...props }: React.ComponentProps<typeof Text> & { level?: number }) {
  const { ui } = useUI();
  return <Text {...props} accessibilityRole="header" aria-level={level} style={[ui.section, style]} />;
}
