import ResendControls from './ResendControls';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Form from './Form';
import { Text } from 'react-native-paper';
import { EmailField, TextField } from './FormFields';
import { Button, useUI } from './ui';

export function EmailSignIn({
  email,
  busy,
  onEmail,
  onSend,
  sendLabel = 'Send sign-in code',
  children,
  secondary,
}: {
  email: string;
  busy: boolean;
  onEmail: (value: string) => void;
  onSend: () => void;
  sendLabel?: string;
  children?: React.ReactNode;
  secondary?: React.ReactNode;
}) {
  const { palette, ui } = useUI();
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!busy) setSending(false);
  }, [busy]);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const send = () => {
    if (busy) return;
    setSending(true);
    onSend();
  };
  return (
    <Form
      style={{ gap: 24, width: '100%' }}
      label="Email sign in"
      onSubmit={() => {
        if (validEmail) send();
      }}
    >
      <View style={{ gap: 12 }}>{children}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.line }} />
        <Text style={ui.caption}>or</Text>
        <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.line }} />
      </View>
      <View style={{ gap: 12 }}>
        <EmailField label="Email" placeholder="you@example.com" value={email} onChangeText={onEmail} />
        <Button
          title={busy && sending ? 'Sending…' : sendLabel}
          accessibilityLabel={sendLabel}
          kind="primary"
          size="large"
          disabled={busy || !validEmail}
          onPress={send}
        />
        {secondary}
      </View>
    </Form>
  );
}
export function CodeSignIn({
  email,
  code,
  resendSeconds,
  busy,
  onCode,
  onConfirm,
  onResend,
  onChangeEmail,
}: {
  email: string;
  code: string;
  resendSeconds: number;
  busy: boolean;
  onCode: (value: string) => void;
  onConfirm: () => void;
  onResend: () => void;
  onChangeEmail: () => void;
}) {
  const { ui } = useUI();
  const [action, setAction] = useState<'confirm' | 'resend' | null>(null);
  useEffect(() => {
    if (!busy) setAction(null);
  }, [busy]);
  const validCode = /^[0-9]{4}$/.test(code);
  const confirm = () => {
    if (busy) return;
    setAction('confirm');
    onConfirm();
  };
  const resend = () => {
    if (busy) return;
    setAction('resend');
    onResend();
  };
  return (
    <Form
      style={{ gap: 12 }}
      label="Sign-in code"
      onSubmit={() => {
        if (validCode) confirm();
      }}
    >
      <Text style={ui.body}>Enter your four-digit sign-in code for {email.trim()}.</Text>
      <TextField
        label="4-digit code"
        value={code}
        onChangeText={(value) => onCode(value.replace(/\D/g, '').slice(0, 4))}
        maxLength={4}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="one-time-code"
        keyboardType="number-pad"
      />
      <Button
        title={busy && action === 'confirm' ? 'Signing in…' : 'Sign in'}
        accessibilityLabel="Sign in"
        kind="primary"
        size="large"
        disabled={busy || !validCode}
        onPress={confirm}
      />
      <ResendControls
        busy={busy}
        sending={busy && action === 'resend'}
        resendSeconds={resendSeconds}
        onResend={resend}
        onChangeEmail={onChangeEmail}
      />
    </Form>
  );
}
