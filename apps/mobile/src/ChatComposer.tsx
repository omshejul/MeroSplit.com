import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { buttonHeights } from './Button';
import { Icon, IconButton, useUI } from './ui';
import { TextField } from './TextField';

const paddingVertical = 12;
const fieldBorders = 4;

export function ChatComposer({
  text,
  disabled,
  sendDisabled,
  onChange,
  onSend,
}: {
  text: string;
  disabled: boolean;
  sendDisabled?: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
}) {
  const { ui } = useUI();
  const { fontScale = 1 } = useWindowDimensions();
  const fieldHeight = Math.max(buttonHeights.large, Math.ceil((ui.body?.lineHeight ?? 23) * fontScale) + 2 * paddingVertical + fieldBorders);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <TextField
        hideLabel
        label="Message"
        placeholder="Message…"
        multiline
        compactMultiline
        scrollEnabled
        maxLength={2000}
        value={text}
        onChangeText={onChange}
        editable={!disabled}
        containerStyle={{ flex: 1, minWidth: 0 }}
        style={{ height: fieldHeight, paddingVertical }}
      />
      <IconButton
        diameter={buttonHeights.large}
        icon={({ color }) => <Icon name="send" size={22} color={color} />}
        accessibilityLabel="Send message"
        kind="primary"
        disabled={disabled || sendDisabled || !text.trim()}
        onPress={onSend}
      />
    </View>
  );
}
