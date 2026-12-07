import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CardRowContext } from './cardRows';
import RowGroup from './RowGroup';
import { cardLayout, concentricRadius } from './theme';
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
  const padding = insetSurface ? { padding: insetSurface.inset } : { paddingHorizontal: flush ? 0 : cardLayout.textInset };
  const effective = StyleSheet.flatten([padding, style]);
  const horizontal = effective?.paddingHorizontal ?? effective?.padding;
  const rowInset = insetSurface ? undefined : typeof horizontal === 'number' ? horizontal : 0;
  const appearance = [{ backgroundColor: palette.surface }, padding, corners, style];
  // Virtualized and anchored lists need each row to remain independently keyed.
  return (
    <CardRowContext.Provider value={rowInset}>
      {segment ? (
        <View {...view} style={appearance}>
          <RowDividerContext.Provider value={!segment.last}>{children}</RowDividerContext.Provider>
        </View>
      ) : (
        <RowGroup {...view} style={appearance}>{children}</RowGroup>
      )}
    </CardRowContext.Provider>
  );
}
