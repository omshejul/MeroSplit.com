import React from 'react';
import { TextField, type TextFieldProps } from './TextField';

export { TextField, type TextFieldProps } from './TextField';
export { AmountField } from './AmountField';
export { default as RadioChoice } from './RadioChoice';

export function EmailField(input: TextFieldProps) {
  return <TextField autoCorrect={false} autoCapitalize="none" autoComplete="email" keyboardType="email-address" {...input} />;
}

export function UPIAddressField(input: TextFieldProps) {
  return <TextField autoCorrect={false} autoCapitalize="none" autoComplete="off" keyboardType="email-address" maxLength={254} {...input} />;
}

export function PersonDetailsFields({ name, email }: { name: TextFieldProps; email: TextFieldProps }) {
  return (
    <>
      <TextField autoCorrect={false} autoCapitalize="words" {...name} />
      <EmailField {...email} />
    </>
  );
}
