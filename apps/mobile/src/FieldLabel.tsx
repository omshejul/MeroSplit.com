import React from 'react';
import { Text } from 'react-native';
import { useUI } from './ui';

export default function FieldLabel({ nativeID: _id, style, ...props }: React.ComponentProps<typeof Text>) {
  const { ui } = useUI();
  return <Text {...props} style={[ui.label, style]} />;
}
