import { StatusSlot } from './UIStates';
import AppIconSettings from './AppIconSettings';
import { syncAppIcon } from './appIcon';
import { useLoading } from './LoadingOverlay';
import RowGroup from './RowGroup';
import FieldDialog from './FieldDialog';
import { TextField, UPIAddressField } from './FormFields';
import ChoiceGroup from './ChoiceGroup';
import { currencies, type Currency } from './currency';
import { Dialog } from './DialogParts';
import { DialogScrollBody } from './DialogParts';
import KeyboardDialog from './KeyboardDialog';
import { validUPIAddress } from './upi';
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, TextInput, useWindowDimensions, View } from 'react-native';

import { colorFamilies, isDarkOnly } from './theme';
import { Button, SettingsRow, useUI, type AppearancePreference, type ColorFamily } from './ui';

const modes = [{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const;
export default function ProfileSettings({ name, vpa, busy, onSaveName, onSaveUPI, onAppearance, onColorFamily, onCurrency }: {
  name: string; vpa: string; busy: boolean; onSaveName: (name: string) => Promise<void>; onSaveUPI: (vpa: string) => Promise<void>; onAppearance: (value: AppearancePreference) => Promise<void>; onColorFamily: (value: ColorFamily) => Promise<void>; onCurrency: (value: Currency) => Promise<void>;
}) {
  const { ui, inputColors, appearance, colorFamily, currency } = useUI();
  const mode = modes.find(value => value.value === appearance)!.label, family = colorFamilies.find(value => value.value === colorFamily)!.label, darkOnly = isDarkOnly(colorFamily);
  const [editing, setEditing] = useState<'name' | 'upi' | 'appearance' | 'currency' | null>(null), [draft, setDraft] = useState(''), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const nameRow = useRef<React.ComponentRef<typeof View>>(null), upiRow = useRef<React.ComponentRef<typeof View>>(null), appearanceRow = useRef<React.ComponentRef<typeof View>>(null), currencyRow = useRef<React.ComponentRef<typeof View>>(null), input = useRef<React.ComponentRef<typeof TextInput>>(null), inFlight = useRef(false);
  const initialChoiceFocused = useRef(false);
  const choices = useRef<React.ComponentRef<typeof View>>(null), doneArea = useRef<React.ComponentRef<typeof View>>(null), { height } = useWindowDimensions();
  const disabled = busy || saving, isName = editing === 'name', isAppearance = editing === 'appearance', isCurrency = editing === 'currency', isChoice = isAppearance || isCurrency;
  useLoading(saving);
  const valid = isName ? !!draft.trim() : validUPIAddress(draft.trim());
  function open(field: NonNullable<typeof editing>) { initialChoiceFocused.current = false; setDraft(field === 'name' ? name : vpa); setError(''); setEditing(field); }
  function close() {
    const row = isName ? nameRow : isAppearance ? appearanceRow : isCurrency ? currencyRow : upiRow;
    Keyboard.dismiss(); setEditing(null); setError(''); requestAnimationFrame(() => row.current?.focus());
    if (isAppearance) void syncAppIcon(colorFamily).catch(() => {});
  }
  useEffect(() => {
    if (Platform.OS !== 'web' || !editing) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !disabled) { event.preventDefault(); event.stopPropagation(); close(); } };
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [editing, disabled]);
  // Web: start on the selected color, keep Tab inside Color, Mode and Done, and
  // return to a group's selected radio after its save re-enables the choices.
  const webNode = (ref: React.RefObject<React.ComponentRef<typeof View> | null>) => ref.current as unknown as HTMLElement | null;
  function choiceStops() {
    const stops = [webNode(choices)?.querySelector<HTMLInputElement>('input[name="currency"]:checked'), webNode(choices)?.querySelector<HTMLInputElement>('input[name="color"]:checked'), webNode(choices)?.querySelector<HTMLInputElement>('input[name="mode"]:checked'), webNode(doneArea)?.querySelector<HTMLElement>('button, [role="button"]')];
    return stops.filter((stop): stop is HTMLElement => !!stop && !(stop as HTMLInputElement).disabled && stop.getAttribute('aria-disabled') !== 'true');
  }
  function focusInitialChoice() {
    if (Platform.OS !== 'web' || initialChoiceFocused.current) return;
    const target = choiceStops()[0];
    if (target) { target.focus(); initialChoiceFocused.current = true; }
  }
  function focusChoice(group: 'color' | 'mode' | 'currency') { if (Platform.OS === 'web') requestAnimationFrame(() => webNode(choices)?.querySelector<HTMLInputElement>(`input[name="${group}"]:checked`)?.focus()); }
  useEffect(() => {
    if (Platform.OS !== 'web' || !isChoice) return;
    const frame = requestAnimationFrame(focusInitialChoice);
    const tab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      event.preventDefault();
      const stops = choiceStops(), active = document.activeElement;
      if (!stops.length) return;
      const at = stops.findIndex(stop => stop === active || !!active && !!stop.closest('[role="radiogroup"]')?.contains(active));
      stops[at < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    };
    document.addEventListener('keydown', tab, true);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('keydown', tab, true); };
  }, [isChoice]);
  // Appearance choices apply at once and keep the dialog open for the other choice.
  async function save(choice?: () => Promise<void>) {
    if (disabled || inFlight.current) return;
    if (!isChoice && !valid) { setError(isName ? 'Enter a name.' : 'Enter a valid UPI ID.'); return; }
    inFlight.current = true; setSaving(true); setError('');
    try { if (choice) await choice(); else { if (isName) await onSaveName(draft.trim()); else await onSaveUPI(draft.trim()); close(); } }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save. Try again.'); requestAnimationFrame(() => input.current?.focus()); }
    finally { inFlight.current = false; setSaving(false); }
  }
  return <>
    <RowGroup><SettingsRow rowRef={nameRow} icon="edit" label="Name" value={name} disabled={busy} onPress={() => open('name')} />
    <SettingsRow rowRef={upiRow} icon="pay" label="UPI ID" value={vpa || 'Not set'} disabled={busy} onPress={() => open('upi')} />
    <SettingsRow rowRef={currencyRow} icon="currency" label="Default currency" value={currency} disabled={busy} onPress={() => open('currency')} />
    <SettingsRow divider rowRef={appearanceRow} icon="appearance" label="Appearance" wrapValue minLines={2} value={darkOnly ? family : colorFamily === 'basic' ? mode : `${family} · ${mode}`} disabled={busy} onPress={() => open('appearance')} />
    <AppIconSettings busy={busy} /></RowGroup>
    <KeyboardDialog visible={!!editing && isChoice} onDismiss={() => { if (!disabled) close(); }} dismissable={!disabled} maxHeight={height}>
      <Dialog.Title aria-level={2}>{isCurrency ? 'Default currency' : 'Appearance'}</Dialog.Title>
      {isChoice && <><DialogScrollBody fixedHeight maxHeight={Platform.OS === 'web' ? Math.min(560, Math.max(0, height - 224)) : 440} gap={0} paddingVertical={0}><View ref={choices} onLayout={focusInitialChoice}>
          {isCurrency ? <ChoiceGroup group="currency" options={currencies.map(option => ({ value: option.value, label: `${option.symbol} ${option.name} (${option.value})` }))} selected={currency} disabled={disabled}
            onChoose={value => void save(() => onCurrency(value)).then(() => focusChoice('currency'))} /> : <>
          <ChoiceGroup label="Color" group="color" options={colorFamilies} selected={colorFamily} disabled={disabled} onChoose={value => void save(() => onColorFamily(value)).then(() => focusChoice('color'))} />
          <ChoiceGroup label="Mode" group="mode" options={modes} selected={appearance} disabled={disabled || darkOnly} note={darkOnly ? 'Obsidian is always dark. Other colors use this mode.' : undefined} onChoose={value => void save(() => onAppearance(value)).then(() => focusChoice('mode'))} />
          </>}
          <StatusSlot error message={error} />
        </View></DialogScrollBody>
        <Dialog.Actions><View ref={doneArea}><Button title={editing === 'currency' ? 'Close currency settings' : 'Close appearance'} kind="text" disabled={disabled} onPress={close} /></View></Dialog.Actions></>}
    </KeyboardDialog>
    {!!editing && !isChoice && <FieldDialog visible title={isName ? 'Name' : 'UPI ID'} disabled={disabled} canSave={valid && draft.trim() !== (isName ? name : vpa)} saveLabel={saving ? 'Saving…' : isName ? 'Save name' : 'Save UPI ID'} onClose={close} onSave={() => void save()} error={error}>
      {React.createElement(isName ? TextField : UPIAddressField, { ref: input, hideLabel: true, autoFocus: true, label: isName ? 'Name' : 'UPI ID', value: draft, maxLength: isName ? 120 : 254, autoCorrect: false, autoCapitalize: isName ? 'words' : 'none', autoComplete: isName ? 'name' : 'off', keyboardType: isName ? 'default' : 'email-address', returnKeyType: 'done', editable: !disabled, onChangeText: (text: string) => { setDraft(text); setError(''); }, onSubmitEditing: () => void save() })}
    </FieldDialog>}
  </>;
}
