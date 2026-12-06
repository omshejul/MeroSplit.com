import React from 'react';
import { View } from 'react-native';
import RowGroup from './RowGroup';
import { radii, useUI } from './ui';

export function Card({ style, ...view }: React.ComponentProps<typeof View>) {
  const { palette } = useUI();
  return <RowGroup {...view} style={[{ backgroundColor: palette.surface, borderRadius: radii.surface, paddingHorizontal: 12 }, style]} />;
}
