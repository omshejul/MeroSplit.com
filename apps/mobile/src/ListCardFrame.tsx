import React from 'react';
import { View } from 'react-native';
import { CardRowContext, ListCardContext } from './cardRows';
import { radii, useUI } from './ui';

export default function ListCardFrame({ style, children, ...view }: React.ComponentProps<typeof View>) {
  const { palette } = useUI();
  return (
    <ListCardContext.Provider value>
      <CardRowContext.Provider value={0}>
        <View {...view} style={[{ overflow: 'hidden', backgroundColor: palette.surface, borderRadius: radii.surface }, style]}>
          {children}
        </View>
      </CardRowContext.Provider>
    </ListCardContext.Provider>
  );
}
