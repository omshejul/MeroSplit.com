import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CardRowContext } from './cardRows';
import { ListCard } from './ListCard';
import { ListCardCell } from './ListCardCell';
import RowGroup from './RowGroup';
import { cardLayout, concentricRadius } from './theme';
import { radii, useUI } from './ui';

export type CardInset = { innerRadius: number; inset: number };

export type CardProps = React.ComponentProps<typeof View> & {
  insetSurface?: CardInset;
  flush?: boolean;
  list?: boolean;
  segment?: { first: boolean; last: boolean };
};

export function Card({ style, insetSurface, flush = false, list = false, segment, children, ...view }: CardProps) {
  const { palette } = useUI();
  if (segment) return <ListCardCell {...segment} style={style}>{children}</ListCardCell>;
  if (list) return <ListCard {...view} style={style}>{children}</ListCard>;
  const radius = insetSurface ? concentricRadius(insetSurface.innerRadius, -insetSurface.inset, 0) : radii.surface;
  const padding = insetSurface ? { padding: insetSurface.inset } : { paddingHorizontal: flush ? 0 : cardLayout.textInset };
  const effective = StyleSheet.flatten([padding, style]);
  const horizontal = effective?.paddingHorizontal ?? effective?.padding;
  const rowInset = insetSurface ? undefined : typeof horizontal === 'number' ? horizontal : 0;
  return (
    <CardRowContext.Provider value={rowInset}>
      <RowGroup {...view} style={[{ backgroundColor: palette.surface, borderRadius: radius }, padding, style]}>{children}</RowGroup>
    </CardRowContext.Provider>
  );
}
