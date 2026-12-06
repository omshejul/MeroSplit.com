import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import type { Participant } from './types';
import type { Split } from './accounting';
import { currencySymbol } from './currency';
import { Avatar, IconButton, useUI } from './ui';
import PersonRow from './PersonRow';
import { SelectionIndicator } from './SelectionIndicator';
import { TextField } from './FormFields';

// Shares support four decimal places. Step in integers without rounding the fraction.
export function stepShare(value: string, direction: -1 | 1): string | null {
  if (value.length > 40 || !/^(0|[1-9]\d*)(\.\d{0,4})?$/.test(value || '0')) return null;
  const [whole, fraction = ''] = (value || '0').split('.');
  const scaled = BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0')) + BigInt(direction) * 10000n;
  if (scaled <= 0n) return '0';
  const tail = (scaled % 10000n).toString().padStart(4, '0').replace(/0+$/, '');
  const result = `${scaled / 10000n}${tail ? `.${tail}` : ''}`;
  return result.length <= 40 ? result : null;
}

export default function SplitPersonRow({
  person,
  title,
  selected,
  disabled,
  editable,
  amount,
  mode,
  value,
  onToggle,
  onChange,
  inputLabel,
  right,
}: {
  person: Participant;
  title: string;
  selected: boolean;
  disabled: boolean;
  editable: boolean;
  inputLabel?: string;
  right?: React.ReactNode;
  amount?: string;
  mode: Split['mode'];
  value: string;
  onToggle: () => void;
  onChange: (value: string) => void;
}) {
  const { ui, palette } = useUI();
  const { fontScale = 1 } = useWindowDimensions();
  const shares = mode === 'shares',
    adjustment = mode === 'adjustment',
    negative = value.startsWith('-');
  const canEdit = selected && editable;
  const minus = shares ? stepShare(value, -1) : null,
    plus = shares ? stepShare(value, 1) : null;
  const atZero = /^0(?:\.0*)?$/.test(value || '0');
  const controlWidth = (shares ? 172 : adjustment ? 140 : 108) * Math.min(fontScale, 1.5);
  const preview = mode === 'exact' ? undefined : amount;
  const unit = mode === 'exact' || adjustment ? currencySymbol() : mode === 'percent' ? '%' : 'shares';
  const name = `${adjustment ? 'Adjustment for ' : ''}${title} (${unit})`;
  const leading = shares ? (
    <IconButton
      icon="subtract"
      accessibilityLabel={`Decrease shares for ${title}`}
      disabled={!canEdit || minus === null || atZero}
      onPress={() => {
        if (canEdit && !atZero && minus !== null) onChange(minus);
      }}
    />
  ) : adjustment ? (
    <IconButton
      icon={negative ? 'subtract' : 'add'}
      disabled={!canEdit}
      accessibilityLabel={`${negative ? 'Switch to add' : 'Switch to subtract'} for ${title}`}
      onPress={() => {
        if (canEdit) onChange(negative ? value.slice(1) : `-${value || '0'}`);
      }}
    />
  ) : mode === 'exact' ? (
    <Text accessible={false} style={ui.caption}>
      {unit}
    </Text>
  ) : undefined;
  const trailing = shares ? (
    <IconButton
      icon="add"
      accessibilityLabel={`Increase shares for ${title}`}
      disabled={!canEdit || plus === null}
      onPress={() => {
        if (canEdit && plus !== null) onChange(plus);
      }}
    />
  ) : mode === 'percent' ? (
    <Text accessible={false} style={ui.caption}>
      {unit}
    </Text>
  ) : undefined;

  return (
    <View style={[styles.row, { borderBottomColor: palette.line }]}>
      <PersonRow
        name={person.name}
        photo={person.profile_photo}
        title={title}
        accessibilityRole="checkbox"
        accessibilityLabel={`${title}${amount ? `, ${amount}` : ''}`}
        accessibilityState={{ checked: selected, disabled }}
        disabled={disabled}
        onPress={onToggle}
        divider={false}
        leading={
          <View style={styles.personIcons}>
            <SelectionIndicator checked={selected} />
            <Avatar name={person.name} photo={person.profile_photo} size={30} />
          </View>
        }
        style={[styles.person, { opacity: disabled ? 0.5 : 1 }]}
      >
        {!!preview && (
          <Text numberOfLines={1} style={ui.caption}>
            {preview}
          </Text>
        )}
      </PersonRow>
      {mode !== 'equal' && (
        <TextField
          hideLabel
          label={inputLabel ?? name}
          autoCorrect={false}
          keyboardType="decimal-pad"
          value={adjustment && negative ? value.slice(1) : value}
          editable={canEdit}
          onChangeText={(text) => onChange(adjustment && negative && text && !text.startsWith('-') ? `-${text}` : text)}
          left={leading}
          right={trailing}
          containerStyle={[styles.control, { width: controlWidth, opacity: canEdit ? 1 : 0.5 }]}
          style={{ textAlign: shares ? 'center' : 'right', fontVariant: ['tabular-nums'] }}
        />
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    minHeight: 64,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, minWidth: 128, paddingHorizontal: 0, gap: 8 },
  personIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  control: { maxWidth: '100%', marginLeft: 'auto' },
});
