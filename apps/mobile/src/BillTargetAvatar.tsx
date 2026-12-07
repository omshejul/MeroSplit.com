import React from 'react';
import { View } from 'react-native';
import type { BillTarget } from './billTargets';
import { Avatar, Icon, radii, useUI } from './ui';

export function BillTargetAvatar({ target, size, radius }: { target: BillTarget; size: number; radius?: number }) {
  const { palette } = useUI();
  if (target.kind !== 'group' || (!target.row.group.quick_split && target.photo)) {
    return <Avatar name={target.name} photo={target.photo} size={size} radius={radius} />;
  }
  return (
    <View
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', borderRadius: radius ?? radii.pill, backgroundColor: palette.soft }}
    >
      <Icon name={target.row.group.quick_split ? 'bill' : 'groups'} size={Math.round(size * 0.51)} color={palette.accent} />
    </View>
  );
}
