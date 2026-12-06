import KeyboardDialog, {
  DialogError,
  Dialog,
  CancelDialogActions,
  CloseDialogActions,
  DialogScrollBody,
} from './KeyboardDialog';
import { useLoading } from './LoadingOverlay';
import React, { useEffect, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';

import { TextField } from './FormFields';
import { Button } from './ui';
import { useToast } from './Toast';

export type FeedbackSubmission = { id: string; text: string };

export default function FeedbackDialog({
  visible,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  onClose: () => void;
  onSubmit: (body: FeedbackSubmission) => Promise<void>;
}) {
  const notify = useToast();
  const [text, setText] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [sent, setSent] = useState(false);
  const pending = useRef<FeedbackSubmission | null>(null),
    lock = useRef(false),
    mounted = useRef(true);
  useLoading(busy);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function close() {
    if (lock.current) return;
    if (sent) {
      pending.current = null;
      setText('');
      setSent(false);
    }
    onClose();
  }
  async function submit() {
    if (lock.current || sent || !text.trim()) return;
    lock.current = true;
    setBusy(true);
    setError('');
    pending.current ??= { id: Crypto.randomUUID(), text: text.trim() };
    try {
      await onSubmit(pending.current);
      if (mounted.current) {
        setSent(true);
        notify('Feedback sent.');
      }
    } catch {
      if (mounted.current) setError('Could not confirm it was sent. Submit again to retry this message.');
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <KeyboardDialog visible={visible} dismissable={!busy} onDismiss={close}>
      <Dialog.Title aria-level={2}>Feedback</Dialog.Title>
      <DialogScrollBody>
        <TextField
          label="Your feedback"
          autoFocus={!sent && !busy}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={2000}
          editable={!sent && !busy && !pending.current}
        />
        <DialogError message={error} />
      </DialogScrollBody>
      {sent ? (
        <CloseDialogActions onClose={close} />
      ) : (
        <CancelDialogActions disabled={busy} onCancel={close}>
          <Button
            title={busy ? 'Sending…' : 'Send feedback'}
            kind="primary"
            icon="feedback"
            numberOfLines={1}
            style={{ width: 148, maxWidth: '60%' }}
            disabled={busy || !text.trim()}
            onPress={() => void submit()}
          />
        </CancelDialogActions>
      )}
    </KeyboardDialog>
  );
}
