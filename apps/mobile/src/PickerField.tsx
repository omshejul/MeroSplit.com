import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import FieldLabel from './FieldLabel';
import { fieldLabelGap } from './fieldSpacing';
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
    <View style={{ gap: fieldLabelGap }}>
      <FieldLabel style={ui.label}>{label}</FieldLabel>
      <Button
        layout="bare"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        disabled={disabled}
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          ui.field,
          { justifyContent: 'center', borderColor: focused || open ? palette.accent : ui.field.borderColor },
          Platform.OS === 'web' && { outlineWidth: 0 },
        ]}
      >
        <Text style={{ color: ui.field.color, fontFamily: ui.field.fontFamily, fontSize: ui.field.fontSize }}>
          {value}
        </Text>
      </Button>
    </View>
  );
}
