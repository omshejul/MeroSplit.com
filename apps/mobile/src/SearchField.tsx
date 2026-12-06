import React from 'react';
import { Icon, IconButton, useUI } from './ui';
import { TextField, type TextFieldProps } from './TextField';

type Props = Omit<TextFieldProps, 'left' | 'right'> & {
  onClear?: () => void;
  submitAction?: () => void;
  submitAccessibilityLabel?: string;
};

export function SearchField({ onClear, submitAction, submitAccessibilityLabel = 'Search', ...input }: Props) {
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
          <IconButton icon="search" accessibilityLabel={submitAccessibilityLabel} onPress={submitAction} />
        ) : (
          <Icon name="search" size={20} color={palette.muted} />
        )
      }
      right={
        input.value && onClear ? (
          <IconButton icon="close" accessibilityLabel="Clear search" onPress={onClear} disabled={input.editable === false} />
        ) : undefined
      }
    />
  );
}
