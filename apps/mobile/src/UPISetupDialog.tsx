import { useLoading } from './LoadingOverlay';
import KeyboardDialog, { CancelDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import { Text } from 'react-native-paper';
import React, { useEffect, useRef, useState } from 'react';

import { UPIAddressField } from './FormFields';
import { Button, useUI } from './ui';
import { useToast } from './Toast';
import { validUPIAddress } from './upi';
import { NameOnlyForm } from './EmailLinkScreens';

export default function UPISetupDialog({ visible, busy, needsName, afterFirstSplit = false, onSaveName, onSave, onSkip }: {
  visible: boolean; busy: boolean; needsName: boolean; afterFirstSplit?: boolean;
  onSaveName: (name: string) => Promise<void>; onSave: (vpa: string) => Promise<void>; onSkip: () => void;
}) {
  const { ui } = useUI();
  const notify = useToast();
  const [vpa, setVpa] = useState(''), [saving, setSaving] = useState(false);
  const lock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const disabled = busy || saving;
  useLoading(saving);
  function skip() { if (!needsName && !busy && !lock.current) onSkip(); }
  async function save() {
    if (busy || lock.current || !validUPIAddress(vpa.trim())) return;
    lock.current = true; setSaving(true);
    try { await onSave(vpa.trim()); if (mounted.current) onSkip(); }
    catch { if (mounted.current) notify('Could not save your UPI ID. Try again.', true); }
    finally { lock.current = false; if (mounted.current) setSaving(false); }
  }
  return <KeyboardDialog visible={visible} dismissable={!disabled && !needsName} onDismiss={skip}>
    <Dialog.Title>{needsName ? 'Your name' : 'Your UPI ID'}</Dialog.Title>
    <DialogScrollBody>
      {!needsName && afterFirstSplit && <Text style={ui.body}>Add your UPI ID so friends can pay you.</Text>}
      {needsName ? <NameOnlyForm busy={disabled} onSave={onSaveName} /> : (
        <UPIAddressField label="UPI ID (optional)" autoFocus={!disabled} placeholder="name@bank"
          value={vpa} onChangeText={setVpa} editable={!disabled} />
      )}
    </DialogScrollBody>
    {!needsName && <CancelDialogActions disabled={disabled} onCancel={skip}>
      <Button title={saving ? 'Saving UPI ID…' : 'Save UPI ID'} kind="primary" disabled={disabled || !validUPIAddress(vpa.trim())}
        onPress={() => void save()} />
    </CancelDialogActions>}
  </KeyboardDialog>;
}
