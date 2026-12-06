import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Button, Icon, radii, useUI } from './ui';

export default function HomeCreateButton({ direct, disabled, onPress }: { direct: boolean; disabled: boolean; onPress: () => void }) {
  const { palette, ui } = useUI();
  const label = direct ? 'Add person' : 'New group';
  return <Button kind="plain" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.row, { opacity: pressed || disabled ? 0.55 : 1 }]}>
    <View accessible={false} aria-hidden style={[styles.tile, { backgroundColor: palette.soft }]}>
      <Icon name="add" size={18} color={palette.accent} />
    </View>
    <Text style={[ui.body, styles.label, { color: palette.accent }]}>{label}</Text>
  </Button>;
}

const styles = StyleSheet.create({
  row: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radii.control },
  tile: { width: 26, height: 26, borderRadius: radii.button, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
});
