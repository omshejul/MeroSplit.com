import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import KeyboardDialog, { Dialog, DialogScrollBody, CancelDialogActions } from './KeyboardDialog';
import { Button, radii, useUI } from './ui';
import FieldLabel from './FieldLabel';
import { SwitchRow } from './SwitchRow';

const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const timeText = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
function selectedDate(value: string, time?: string | null) {
  const now = new Date(),
    parsed = new Date(`${value}T${time || timeText(now)}:00`);
  return !Number.isNaN(parsed.getTime()) && dateText(parsed) === value ? parsed : now;
}
const dateLabel = (date: Date) => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeLabel = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
type Props = { label: string; value: string; time?: string | null; onChange: (date: string, time: string | null) => void; disabled?: boolean };

export function DateDialog({ label, value, time, onChange, onDismiss }: Props & { onDismiss: () => void }) {
  const { palette, dark } = useUI();
  const [draft, setDraft] = useState(() => selectedDate(value, time));
  const [includeTime, setIncludeTime] = useState(!!time);
  const [mode, setMode] = useState<'date' | 'time' | null>(Platform.OS === 'ios' ? 'date' : null);
  const changeDate = (date: Date) =>
    setDraft((previous) => {
      const next = new Date(previous);
      if (mode === 'time') next.setHours(date.getHours(), date.getMinutes(), 0, 0);
      else next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
      return next;
    });
  const inputStyle = {
    minHeight: 52,
    padding: '0 20px',
    borderRadius: radii.field,
    border: '2px solid transparent',
    backgroundColor: palette.soft,
    color: palette.text,
    fontSize: 17,
    colorScheme: dark ? 'dark' : 'light',
  };
  return (
    <KeyboardDialog visible onDismiss={onDismiss} label={includeTime ? 'Date and time' : label}>
      <Dialog.Title>{includeTime ? 'Date and time' : label}</Dialog.Title>
      <DialogScrollBody>
        {Platform.OS === 'web' ? (
          React.createElement('input', {
            type: 'date',
            'aria-label': label,
            value: dateText(draft),
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
              const next = new Date(`${event.target.value}T${timeText(draft)}:00`);
              if (!Number.isNaN(next.getTime()) && dateText(next) === event.target.value) setDraft(next);
            },
            style: inputStyle,
          })
        ) : (
          <Button title={dateLabel(draft)} accessibilityLabel="Choose date" kind="tonal" onPress={() => setMode('date')} />
        )}
        <SwitchRow
          label="Add time"
          value={includeTime}
          onValueChange={(enabled) => {
            setIncludeTime(enabled);
            if (!enabled && mode === 'time') setMode(Platform.OS === 'ios' ? 'date' : null);
          }}
        />
        {includeTime &&
          (Platform.OS === 'web' ? (
            React.createElement('input', {
              type: 'time',
              'aria-label': 'Time',
              value: timeText(draft),
              step: 60,
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(event.target.value)) return;
                const [hours, minutes] = event.target.value.split(':').map(Number),
                  next = new Date(draft);
                next.setHours(hours, minutes, 0, 0);
                setDraft(next);
              },
              style: inputStyle,
            })
          ) : (
            <Button title={timeLabel(draft)} accessibilityLabel="Choose time" kind="tonal" onPress={() => setMode('time')} />
          ))}
        {Platform.OS !== 'web' && mode && (
          <DateTimePicker
            value={draft}
            mode={mode}
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            accentColor={palette.accent}
            textColor={palette.text}
            themeVariant={dark ? 'dark' : 'light'}
            onChange={(event, date) => {
              if (Platform.OS !== 'ios') setMode(null);
              if (event.type === 'set' && date) changeDate(date);
            }}
          />
        )}
      </DialogScrollBody>
      <CancelDialogActions disabled={false} onCancel={onDismiss}>
        <Button
          title="Save date"
          kind="primary"
          onPress={() => {
            onChange(dateText(draft), includeTime ? timeText(draft) : null);
            onDismiss();
          }}
        />
      </CancelDialogActions>
    </KeyboardDialog>
  );
}

export default function DateField({ label, value, time, onChange, disabled = false }: Props) {
  const { ui, palette } = useUI();
  const [open, setOpen] = useState(false);
  const date = selectedDate(value, time);
  const shown = `${dateLabel(date)}${time ? `, ${timeLabel(date)}` : ''}`;
  return (
    <View style={{ gap: 7 }}>
      <FieldLabel style={ui.label}>{label}</FieldLabel>
      <Button
        kind="tonal"
        size="large"
        accessibilityLabel={`${label}: ${shown}`}
        disabled={disabled}
        onPress={() => setOpen(true)}
        title={shown}
        style={{ alignItems: 'center', justifyContent: 'flex-start', paddingHorizontal: 20 }}
        labelStyle={{ fontFamily: ui.field.fontFamily, fontSize: ui.field.fontSize, color: palette.text, fontWeight: '400' }}
      />
      {open && !disabled && <DateDialog label={label} value={value} time={time} onChange={onChange} onDismiss={() => setOpen(false)} />}
    </View>
  );
}
