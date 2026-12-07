import React from 'react';
import { View } from 'react-native';
import RowGroup from './RowGroup';
import { concentricRadius } from './theme';
import { RowDividerContext } from './rowDividers';
import { radii, useUI } from './ui';

export type CardInset = { innerRadius: number; inset: number };

export type CardProps = React.ComponentProps<typeof View> & {
  insetSurface?: CardInset;
  flush?: boolean;
  segment?: { first: boolean; last: boolean };
};

export function Card({ style, segment, insetSurface, flush = false, children, ...view }: CardProps) {
  const { palette } = useUI();
  const radius = insetSurface ? concentricRadius(insetSurface.innerRadius, -insetSurface.inset, 0) : radii.surface;
  const corners = segment ? {
    borderTopLeftRadius: segment.first ? radius : 0,
    borderTopRightRadius: segment.first ? radius : 0,
    borderBottomLeftRadius: segment.last ? radius : 0,
    borderBottomRightRadius: segment.last ? radius : 0,
  } : { borderRadius: radius };
  const padding = insetSurface ? { padding: insetSurface.inset } : { paddingHorizontal: flush ? 0 : 12 };
  const appearance = [{ backgroundColor: palette.surface }, padding, corners, style];
  // Virtualized and anchored lists need each row to remain independently keyed.
  return segment ? (
    <View {...view} style={appearance}>
      <RowDividerContext.Provider value={!segment.last}>{children}</RowDividerContext.Provider>
    </View>
  ) : (
    <RowGroup {...view} style={appearance}>
      {children}
    </RowGroup>
  );
}
