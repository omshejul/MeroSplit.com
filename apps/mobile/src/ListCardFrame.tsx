import React, { useContext } from 'react';
import { View } from 'react-native';
import { CardRowContext, ListCardContext, RaisedListSurface } from './cardRows';
import { radii, useUI } from './ui';

export default function ListCardFrame({ style, children, ...view }: React.ComponentProps<typeof View>) {
  const { palette } = useUI();
  const surface = useContext(RaisedListSurface) ? palette.surfaceRaised : palette.surface;
  return (
    <ListCardContext.Provider value>
      <CardRowContext.Provider value={0}>
        <View {...view} style={[{ overflow: 'hidden', backgroundColor: surface, borderRadius: radii.surface }, style]}>
          {children}
        </View>
      </CardRowContext.Provider>
    </ListCardContext.Provider>
  );
}
