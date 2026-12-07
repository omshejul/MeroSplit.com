import React from 'react';
import { Text } from 'react-native-paper';
import ListRow from './ListRow';
import { radioLayout } from './theme';
import { SelectionIndicator } from './SelectionIndicator';
import { useUI } from './ui';

export type RadioChoiceProps = {
  label: string;
  value: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  group?: string;
};

export default function RadioChoice({ label, selected, disabled, onPress, accessibilityLabel = label }: RadioChoiceProps) {
  const { ui } = useUI();
  return (
    <ListRow
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: radioLayout.minHeight, paddingHorizontal: 0 }}
      trailing={<SelectionIndicator checked={selected} role="radio" />}
    >
      <Text numberOfLines={1} ellipsizeMode="tail" style={ui.body}>{label}</Text>
    </ListRow>
  );
}
