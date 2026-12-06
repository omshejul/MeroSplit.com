import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, radii, useUI } from './ui';

export function SelectionIndicator({ checked, badge = false }: { checked: boolean; badge?: boolean }) {
  const { palette } = useUI();
  return (
    <View
      accessible={false}
      aria-hidden
      style={[
        styles.check,
        badge && styles.badge,
        {
          borderColor: badge ? palette.background : checked ? palette.accent : palette.outline,
          backgroundColor: checked ? palette.accent : 'transparent',
        },
      ]}
    >
      {checked && <Icon name="tick" size={badge ? 12 : 15} color={palette.onAccent} />}
    </View>
  );
}

const styles = StyleSheet.create({
  check: {
    width: 23,
    height: 23,
    borderWidth: 1.5,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: { position: 'absolute', bottom: -1, right: -1, width: 20, height: 20 },
});
