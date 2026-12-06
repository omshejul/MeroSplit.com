import React from 'react';
import { Button } from './ui';
export default function ResendControls({
  busy,
  sending = busy,
  resendSeconds,
  onResend,
  onChangeEmail,
  onAlternative,
  alternativeLabel,
  resendLabel = 'Resend code',
  primary = false,
}: {
  busy: boolean;
  sending?: boolean;
  resendSeconds: number;
  onResend: () => void;
  onChangeEmail: () => void;
  onAlternative?: () => void;
  alternativeLabel?: string;
  resendLabel?: string;
  primary?: boolean;
}) {
  return (
    <>
      <Button
        title={sending ? 'Sending…' : resendSeconds > 0 ? `Resend in ${resendSeconds}s` : resendLabel}
        kind={primary ? 'primary' : 'tonal'}
        disabled={busy || resendSeconds > 0}
        onPress={onResend}
      />
      {onAlternative && <Button title={alternativeLabel} kind="tonal" disabled={busy} onPress={onAlternative} />}
      <Button title="Use another email" kind="tonal" disabled={busy} onPress={onChangeEmail} />
    </>
  );
}
