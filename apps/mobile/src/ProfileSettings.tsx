import type { FieldInput } from './TextField';
import KeyboardDialog, { CloseDialogActions, DialogError, FieldDialog, Dialog, DialogScrollBody } from './KeyboardDialog';
import AppIconSettings from './AppIconSettings';
import { syncAppIcon } from './appIcon';
import { useLoading } from './LoadingOverlay';
import RowGroup from './RowGroup';
import { TextField, UPIAddressField } from './FormFields';
import ProfileChoiceOptions, { modes } from './ProfileChoiceOptions';
import type { Currency } from './currency';
import { validUPIAddress } from './upi';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, View } from 'react-native';

import { colorFamilies, isDarkOnly } from './theme';
import { SettingsRow, useUI, type AppearancePreference, type ColorFamily } from './ui';

export default function ProfileSettings({
  name,
  vpa,
  busy,
  onSaveName,
  onSaveUPI,
  onAppearance,
  onColorFamily,
  onCurrency,
}: {
  name: string;
  vpa: string;
  busy: boolean;
  onSaveName: (name: string) => Promise<void>;
  onSaveUPI: (vpa: string) => Promise<void>;
  onAppearance: (value: AppearancePreference) => Promise<void>;
  onColorFamily: (value: ColorFamily) => Promise<void>;
  onCurrency: (value: Currency) => Promise<void>;
}) {
  const { appearance, colorFamily, currency } = useUI();
  const mode = modes.find((value) => value.value === appearance)!.label,
    family = colorFamilies.find((value) => value.value === colorFamily)!.label,
    darkOnly = isDarkOnly(colorFamily);
  const [editing, setEditing] = useState<'name' | 'upi' | 'appearance' | 'currency' | null>(null),
    [draft, setDraft] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const nameRow = useRef<React.ComponentRef<typeof View>>(null),
    upiRow = useRef<React.ComponentRef<typeof View>>(null);
  const appearanceRow = useRef<React.ComponentRef<typeof View>>(null),
    currencyRow = useRef<React.ComponentRef<typeof View>>(null);
  const input = useRef<FieldInput>(null),
    inFlight = useRef(false);
  const initialChoiceFocused = useRef(false);
  const choices = useRef<React.ComponentRef<typeof View>>(null);
  const disabled = busy || saving,
    isName = editing === 'name',
    isAppearance = editing === 'appearance',
    isCurrency = editing === 'currency',
    isChoice = isAppearance || isCurrency;
  useLoading(saving);
  const valid = isName ? !!draft.trim() : validUPIAddress(draft.trim());
  function changeDraft(text: string) {
    setDraft(text);
    setError('');
  }
  function open(field: NonNullable<typeof editing>) {
    initialChoiceFocused.current = false;
    setDraft(field === 'name' ? name : vpa);
    setError('');
    setEditing(field);
  }
  function close() {
    const row = isName ? nameRow : isAppearance ? appearanceRow : isCurrency ? currencyRow : upiRow;
    Keyboard.dismiss();
    setEditing(null);
    setError('');
    requestAnimationFrame(() => row.current?.focus());
    if (isAppearance) void syncAppIcon(colorFamily).catch(() => {});
  }
  // Start on the selected radio, and return there after its save.
  const selectedChoice = (group: 'color' | 'mode' | 'currency') =>
    (choices.current as unknown as HTMLElement | null)?.querySelector<HTMLInputElement>(`input[name="${group}"]:checked`);
  function focusInitialChoice() {
    if (Platform.OS !== 'web' || initialChoiceFocused.current) return;
    const target = selectedChoice(isCurrency ? 'currency' : 'color');
    if (target) {
      target.focus();
      initialChoiceFocused.current = true;
    }
  }
  function focusChoice(group: 'color' | 'mode' | 'currency') {
    if (Platform.OS === 'web') requestAnimationFrame(() => selectedChoice(group)?.focus());
  }
  useEffect(() => {
    if (Platform.OS !== 'web' || !isChoice) return;
    const frame = requestAnimationFrame(focusInitialChoice);
    return () => cancelAnimationFrame(frame);
  }, [isChoice]);
  // Appearance choices apply at once and keep the dialog open for the other choice.
  async function save(choice?: () => Promise<void>) {
    if (disabled || inFlight.current) return;
    if (!isChoice && !valid) {
      setError(isName ? 'Enter a name.' : 'Enter a valid UPI ID.');
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      if (choice) await choice();
      else {
        if (isName) await onSaveName(draft.trim());
        else await onSaveUPI(draft.trim());
        close();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save. Try again.');
      requestAnimationFrame(() => input.current?.focus());
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  return (
    <>
      <RowGroup>
        <SettingsRow rowRef={nameRow} icon="edit" label="Name" value={name} disabled={busy} onPress={() => open('name')} />
        <SettingsRow
          rowRef={upiRow}
          icon="pay"
          label="UPI ID"
          value={vpa || 'Not set'}
          disabled={busy}
          onPress={() => open('upi')}
        />
        <SettingsRow
          rowRef={currencyRow}
          icon="currency"
          label="Default currency"
          value={currency}
          disabled={busy}
          onPress={() => open('currency')}
        />
        <SettingsRow
          divider
          rowRef={appearanceRow}
          icon="appearance"
          label="Appearance"
          wrapValue
          value={darkOnly ? family : colorFamily === 'basic' ? mode : `${family} · ${mode}`}
          disabled={busy}
          onPress={() => open('appearance')}
        />
        <AppIconSettings busy={busy} />
      </RowGroup>
      <KeyboardDialog
        visible={!!editing && isChoice}
        onDismiss={() => {
          if (!disabled) close();
        }}
        dismissable={!disabled}
      >
        <Dialog.Title aria-level={2}>{isCurrency ? 'Default currency' : 'Appearance'}</Dialog.Title>
        {isChoice && (
          <>
            <DialogScrollBody longList gap={0} paddingVertical={0}>
              <View ref={choices} onLayout={focusInitialChoice}>
                <ProfileChoiceOptions
                  currencyOnly={isCurrency}
                  disabled={disabled}
                  onCurrency={(value) => void save(() => onCurrency(value)).then(() => focusChoice('currency'))}
                  onColor={(value) => void save(() => onColorFamily(value)).then(() => focusChoice('color'))}
                  onMode={(value) => void save(() => onAppearance(value)).then(() => focusChoice('mode'))}
                />
                <DialogError message={error} />
              </View>
            </DialogScrollBody>
            <CloseDialogActions disabled={disabled} onClose={close} />
          </>
        )}
      </KeyboardDialog>
      <FieldDialog
        visible={!!editing && !isChoice}
        title={isName ? 'Name' : 'UPI ID'}
        disabled={disabled}
        canSave={valid && draft.trim() !== (isName ? name : vpa)}
        saveLabel={saving ? 'Saving…' : isName ? 'Save name' : 'Save UPI ID'}
        onClose={close}
        onSave={() => void save()}
        error={error}
      >
        {isName ? (
          <TextField
            ref={input}
            hideLabel
            autoFocus
            label="Name"
            value={draft}
            maxLength={120}
            autoCorrect={false}
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="done"
            editable={!disabled}
            onChangeText={changeDraft}
            onSubmitEditing={() => void save()}
          />
        ) : (
          <UPIAddressField
            ref={input}
            hideLabel
            autoFocus
            label="UPI ID"
            value={draft}
            maxLength={254}
            autoCorrect={false}
            autoCapitalize="none"
            autoComplete="off"
            keyboardType="email-address"
            returnKeyType="done"
            editable={!disabled}
            onChangeText={changeDraft}
            onSubmitEditing={() => void save()}
          />
        )}
      </FieldDialog>
    </>
  );
}
