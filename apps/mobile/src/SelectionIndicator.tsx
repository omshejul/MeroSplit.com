import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radii, selection } from './theme';
import { Icon, useUI } from './ui';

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
    width: selection.size,
    height: selection.size,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: { borderRadius: radii.checkbox },
  radio: { borderRadius: radii.pill },
  dot: { borderRadius: radii.pill, width: selection.dot, height: selection.dot },
  badge: { position: 'absolute', bottom: 0, right: 0, width: selection.badge, height: selection.badge, borderRadius: selection.badge / 2 },
});
