import React from 'react';
import type { View } from 'react-native';
import RowGroup from './RowGroup';

export function ListCard(props: React.ComponentProps<typeof View>) {
  return <RowGroup list {...props} />;
}
