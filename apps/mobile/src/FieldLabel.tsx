import React from 'react';
import { fieldLabelGap } from './fieldSpacing';
import { Text } from 'react-native';
import { useUI } from './ui';

export default function FieldLabel({ children }: { nativeID?: string; children: React.ReactNode }) {
  const { ui } = useUI();
  return <Text style={[ui.label, { marginBottom: fieldLabelGap }]}>{children}</Text>;
}
