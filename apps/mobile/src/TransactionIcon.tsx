import React from 'react';
import { View } from 'react-native';
import { Icon, useUI } from './ui';
import type { IconName } from './ui';
import { timeline } from './theme';

export default function TransactionIcon({ name }: { name: IconName }) {
  const { palette } = useUI();
  return <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
    style={{ width: timeline.iconWidth, flexShrink: 0, alignItems: 'center', justifyContent: 'center' }}>
    <Icon name={name} size={timeline.iconSize} color={palette.muted} />
  </View>;
}
