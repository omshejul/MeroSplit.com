import React, { useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import type { Split } from './accounting';
import { useCardRow } from './cardRows';
import { currencySymbol } from './currency';
import { TextField, type FieldInput } from './TextField';
import { standardRowHeight } from './ListRow';
import PersonRow from './PersonRow';
import { cardLayout, cardTextStart, concentricRadius, selection } from './theme';
import { useRowDivider } from './rowDividers';
import type { Participant } from './types';
import { Button, IconButton, useUI } from './ui';

const gap = cardLayout.rowGap;
const nameInset = 40 + gap;
const fieldHeight = 44;
const shareInset = 6;
const stepperDiameter = 32;
const stepperCorner = concentricRadius(fieldHeight / 2, shareInset);
const minimumNameWidth = 88;
const wrappedGap = 8;
const trailingInset = selection.size + gap;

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
  person, title, selected, disabled, editable, amount, mode, value, onToggle, onChange,
}: {
  person: Participant;
  title: string;
  selected: boolean;
  disabled: boolean;
  editable: boolean;
  amount?: string;
  mode: Split['mode'];
  value: string;
  onToggle: () => void;
  onChange: (value: string) => void;
}) {
  const { ui, palette } = useUI();
  const divided = useRowDivider();
  const listed = useCardRow(true)?.listed;
  const outerInset = listed ? cardLayout.rowInset : 0;
  const nameStart = listed ? cardTextStart : nameInset;
  const { fontScale } = useWindowDimensions();
  const [rowWidth, setRowWidth] = useState(0);
  const [nameHeight, setNameHeight] = useState(0);
  const input = useRef<FieldInput>(null);
  const shares = mode === 'shares';
  const fieldWidth = shares ? 132 : 112;
  const hasField = mode !== 'equal';
  const inlineNameWidth = rowWidth - nameStart - gap - fieldWidth - trailingInset - outerInset;
  // Measure this row's actual width and express its name capacity at the current text scale.
  const wrapped = hasField && rowWidth > 0 && inlineNameWidth < minimumNameWidth * Math.max(1, fontScale);
  const canEdit = selected && editable && !disabled;
  const adjustment = mode === 'adjustment', negative = adjustment && value.startsWith('-');
  const currency = currencySymbol();
  const unit = mode === 'percent' ? '%' : mode === 'shares' ? 'shares' : currency;
  const name = `${adjustment ? 'Adjustment for ' : ''}${title} (${unit})`;
  const self = title.endsWith(' (you)');
  const change = (text: string) => {
    if (canEdit) onChange(negative && text && !text.startsWith('-') ? `-${text}` : text);
  };
  const shareButton = (direction: -1 | 1) => {
    const next = stepShare(value, direction);
    return (
      <IconButton
        icon={direction < 0 ? 'subtract' : 'add'}
        diameter={stepperDiameter}
        style={{ borderRadius: stepperCorner, backgroundColor: palette.surface }}
        accessibilityLabel={`${direction < 0 ? 'Decrease' : 'Increase'} shares for ${title}`}
        disabled={!canEdit || next === null || (direction < 0 && !(Number(value) > 0))}
        onPress={() => { if (canEdit && next !== null) onChange(next); }}
      />
    );
  };
  const prefix = shares ? shareButton(-1) : adjustment ? (
    <Button
      layout="bare"
      style={styles.sign}
      accessibilityLabel={`${negative ? 'Switch to add' : 'Switch to subtract'} for ${title}`}
      disabled={!canEdit}
      onPress={() => {
        onChange(negative ? value.slice(1) : `-${value || '0'}`);
        input.current?.focus();
      }}
    >
      <Text accessible={false} style={ui.caption} maxFontSizeMultiplier={1.4}>{negative ? '−' : '+'}{currency}</Text>
    </Button>
  ) : mode === 'exact' ? <Text accessible={false} style={ui.caption} maxFontSizeMultiplier={1.4}>{currency}</Text> : undefined;
  const suffix = shares ? shareButton(1) : mode === 'percent' ? <Text accessible={false} style={ui.caption} maxFontSizeMultiplier={1.4}>%</Text> : undefined;

  return (
    <View onLayout={({ nativeEvent }) => setRowWidth(nativeEvent.layout.width)}>
      <PersonRow
        name={person.name}
        photo={person.profile_photo}
        title={title}
        titleContent={
          <View style={styles.name} onLayout={({ nativeEvent }) => setNameHeight(nativeEvent.layout.height)}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.rowTitle, styles.truncatedName]}>
              {self ? title.slice(0, -6) : title}
            </Text>
            {self && <Text numberOfLines={1} style={ui.rowTitle}>{'\u00a0(you)'}</Text>}
          </View>
        }
        accessibilityLabel={amount ? `${title}, ${amount}` : title}
        selection={{ role: 'checkbox', checked: selected }}
        disabled={disabled}
        onPress={onToggle}
        divider={false}
        style={styles.person}
        bodyStyle={hasField && !wrapped ? { marginRight: fieldWidth + gap } : undefined}
      >
        {!hasField && !!amount && <Text numberOfLines={1} style={ui.caption}>{amount}</Text>}
      </PersonRow>
      {hasField && (
        <TextField
          ref={input}
          size="compact"
          hideLabel
          label={name}
          autoCorrect={false}
          keyboardType="decimal-pad"
          maxFontSizeMultiplier={1.4}
          value={selected ? negative ? value.slice(1) : value : ''}
          editable={canEdit}
          onChangeText={change}
          left={prefix}
          right={suffix}
          containerStyle={[
            { width: fieldWidth },
            wrapped
              ? { marginLeft: nameStart, marginTop: wrappedGap - Math.max(0, (standardRowHeight - nameHeight) / 2), marginBottom: 10 }
              : [styles.inlineField, listed && { right: trailingInset + outerInset }],
            !canEdit && styles.disabledField,
          ]}
          frameStyle={shares ? styles.stepper : undefined}
          style={shares ? styles.shareValue : styles.value}
        />
      )}
      {divided && <View pointerEvents="none" style={[styles.divider, { left: nameStart, backgroundColor: listed ? palette.outline : palette.line }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  person: { paddingHorizontal: 0, paddingVertical: 0, gap },
  name: { flexDirection: 'row' },
  truncatedName: { flexShrink: 1 },
  stepper: { paddingHorizontal: shareInset - 2, gap: 4 },
  shareValue: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  inlineField: { position: 'absolute', top: (standardRowHeight - fieldHeight) / 2, right: trailingInset },
  value: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  sign: { minHeight: 40, justifyContent: 'center' },
  disabledField: { opacity: 0.4 },
  divider: { position: 'absolute', bottom: 0, left: nameInset, right: 0, height: StyleSheet.hairlineWidth },
});
