import React from 'react';
import { View } from 'react-native';
import RowGroup from './RowGroup';
import { RowDividerContext } from './rowDividers';
import { radii, useUI } from './ui';

type Props = React.ComponentProps<typeof View> & {
  segment?: { first: boolean; last: boolean };
};

export function Card({ style, segment, children, ...view }: Props) {
  const { palette } = useUI();
  const radius = radii.surface;
  const corners = segment ? {
    borderTopLeftRadius: segment.first ? radius : 0,
    borderTopRightRadius: segment.first ? radius : 0,
    borderBottomLeftRadius: segment.last ? radius : 0,
    borderBottomRightRadius: segment.last ? radius : 0,
  } : { borderRadius: radius };
  const appearance = [{ backgroundColor: palette.surface, paddingHorizontal: 12 }, corners, style];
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
