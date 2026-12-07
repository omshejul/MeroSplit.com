import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import FieldLabel from './FieldLabel';
import { Button, useUI } from './ui';

export function PickerField({
  label,
  value,
  disabled,
  open,
  onPress,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  open: boolean;
  onPress: () => void;
}) {
  const { ui, palette } = useUI();
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <Button
        layout="bare"
        focusRingInset
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        disabled={disabled}
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          ui.field,
          { justifyContent: 'center', borderColor: Platform.OS !== 'web' && (focused || open) ? palette.accent : ui.field.borderColor },
        ]}
      >
        <Text style={{ color: ui.field.color, fontFamily: ui.field.fontFamily, fontSize: ui.field.fontSize }}>
          {value}
        </Text>
      </Button>
    </View>
  );
}
