import React, { useEffect, useState } from 'react';
import type { GoogleButtonProps } from './GoogleSignInButton';
import { Button, Icon, useUI } from './ui';

export default function AppleSignInButton({ baseUrl, process, busy, onAuthenticate }: GoogleButtonProps) {
  const { dark } = useUI();
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (process !== 'login' || new URL(baseUrl, location.origin).origin !== location.origin) return;
    const controller = new AbortController();
    void fetch('/auth/apple', { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(config => { if (!controller.signal.aborted) setEnabled(config?.enabled === true); }).catch(() => {});
    return () => controller.abort();
  }, [baseUrl, process]);

  if (!enabled || process !== 'login') return null;
  const color = dark ? '#000' : '#fff', fill = dark ? '#fff' : '#000';
  // Matches the Google pill: same shape and height, 1px edge, 20px mark and label metrics.
  return <Button title="Continue with Apple" size="large" disabled={busy}
    icon={() => <Icon name="apple" size={20} color={color} />}
    labelStyle={{ color }} style={{ width: '100%', maxWidth: 400, borderWidth: 1, borderColor: fill, backgroundColor: fill }}
    onPress={() => onAuthenticate(async stillCurrent => {
      const csrf = document.cookie.split('; ').find(value => value.startsWith('csrftoken='))?.slice(10);
      if (!csrf) throw new Error('Could not prepare Apple sign-in. Reload MeroSplit and try again.');
      if (!stillCurrent()) return null;
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = '/auth/apple';
      form.hidden = true;
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'csrfmiddlewaretoken';
      input.value = decodeURIComponent(csrf);
      form.appendChild(input);
      document.body.appendChild(form);
      try { form.submit(); } finally { form.remove(); }
      return null;
    })} />;
}
