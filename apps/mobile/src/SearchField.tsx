import React from 'react';
import { View } from 'react-native';
import { Icon, IconButton, useUI } from './ui';
import { TextField, type TextFieldProps } from './TextField';

type Props = Omit<TextFieldProps, 'left' | 'right'> & {
  onClear?: () => void;
  submitAction?: () => void;
};

export function SearchField({ onClear, submitAction, ...input }: Props) {
  const { palette } = useUI();
  return (
    <TextField
      hideLabel
      autoCorrect={false}
      autoCapitalize="none"
      returnKeyType="search"
      {...input}
      left={
        submitAction ? (
          <IconButton icon="search" accessibilityLabel="Run bill search" onPress={submitAction} />
        ) : (
          <Icon name="search" size={20} color={palette.muted} />
        )
      }
      right={
        <View style={{ width: 44 }}>
          {onClear && <IconButton icon="close" accessibilityLabel="Clear search" onPress={onClear} disabled={input.editable === false} />}
        </View>
      }
    />
  );
}
