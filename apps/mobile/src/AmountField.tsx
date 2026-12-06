import React from 'react';
import { StyleSheet } from 'react-native';
import { TextField, type TextFieldProps } from './TextField';

export function AmountField({ style, ...input }: TextFieldProps) {
  return <TextField keyboardType="decimal-pad" {...input} style={[styles.amount, style]} />;
}

const styles = StyleSheet.create({
  amount: { minHeight: 64, fontSize: 34, lineHeight: 42, fontVariant: ['tabular-nums'] },
});
