import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, radii, useUI } from './ui';

export function SelectionIndicator({
  checked, badge = false, role = 'checkbox',
}: { checked: boolean; badge?: boolean; role?: 'checkbox' | 'radio' }) {
  const { palette } = useUI();
  const radio = role === 'radio';
  return (
    <View
      accessible={false}
      aria-hidden
      style={[
        styles.check,
        badge ? styles.badge : radio ? styles.radio : styles.checkbox,
        {
          borderColor: badge ? palette.background : checked ? palette.accent : palette.outline,
          backgroundColor: checked && !radio ? palette.accent : 'transparent',
        },
      ]}
    >
      {checked && (radio ? (
        <View style={[styles.dot, { backgroundColor: palette.accent }]} />
      ) : (
        <Icon name="tick" size={badge ? 12 : 15} color={palette.onAccent} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  check: {
    width: 23,
    height: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: { borderRadius: radii.badge / 2 },
  radio: { borderRadius: radii.pill },
  dot: { borderRadius: radii.pill, width: 11, height: 11 },
  badge: { position: 'absolute', bottom: -1, right: -1, width: 20, height: 20, borderRadius: radii.pill },
});
