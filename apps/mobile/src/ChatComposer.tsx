import React from 'react';
import { View } from 'react-native';
import { buttonHeights } from './Button';
import { Icon, IconButton } from './ui';
import { TextField } from './TextField';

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
        style={{ height: buttonHeights.large, paddingVertical: 12 }}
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
