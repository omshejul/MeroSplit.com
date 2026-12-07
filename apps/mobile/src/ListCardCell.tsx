import React, { useContext } from 'react';
import { View } from 'react-native';
import { CardRowContext, ListCardContext, RaisedListSurface } from './cardRows';
import { RowDividerContext } from './rowDividers';
import { radii, useUI } from './ui';

// FlatList mounts cells independently. Render one continuous surface with corners only at its ends.
export function ListCardCell({ first, last, style, children }: React.PropsWithChildren<{
  first: boolean; last: boolean; style?: React.ComponentProps<typeof View>['style'];
}>) {
  const { palette } = useUI();
  const surface = useContext(RaisedListSurface) ? palette.surfaceRaised : palette.surface;
  const corners = {
    borderTopLeftRadius: first ? radii.surface : 0,
    borderTopRightRadius: first ? radii.surface : 0,
    borderBottomLeftRadius: last ? radii.surface : 0,
    borderBottomRightRadius: last ? radii.surface : 0,
  };
  return (
    <ListCardContext.Provider value>
      <CardRowContext.Provider value={0}>
        <RowDividerContext.Provider value={!last}>
          <View style={[{ backgroundColor: surface, overflow: 'hidden' }, corners, style]}>{children}</View>
        </RowDividerContext.Provider>
      </CardRowContext.Provider>
    </ListCardContext.Provider>
  );
}
