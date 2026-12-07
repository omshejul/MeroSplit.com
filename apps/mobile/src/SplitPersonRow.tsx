import React, { useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import type { Split } from './accounting';
import { currencySymbol } from './currency';
import { TextField, type FieldInput } from './TextField';
import { standardRowHeight } from './ListRow';
import PersonRow from './PersonRow';
import { selection } from './theme';
import type { Participant } from './types';
import { Button, useUI } from './ui';

const gap = 12;
const nameInset = 40 + gap;
const fieldWidth = 112;
const minimumNameWidth = 88;
const wrappedGap = 8;
const trailingInset = selection.size + gap;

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
  const { fontScale } = useWindowDimensions();
  const [rowWidth, setRowWidth] = useState(0);
  const [nameHeight, setNameHeight] = useState(0);
  const input = useRef<FieldInput>(null);
  const hasField = mode !== 'equal';
  const inlineNameWidth = rowWidth - nameInset - gap - fieldWidth - trailingInset;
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
  const prefix = adjustment ? (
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
  const suffix = mode === 'percent' ? <Text accessible={false} style={ui.caption} maxFontSizeMultiplier={1.4}>%</Text> : undefined;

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
            {self && <Text numberOfLines={1} style={ui.rowTitle}> (you)</Text>}
          </View>
        }
        accessibilityLabel={amount ? `${title}, ${amount}` : title}
        selection={{ role: 'checkbox', checked: selected }}
        disabled={disabled}
        onPress={onToggle}
        divider={false}
        style={styles.person}
        bodyStyle={hasField && !wrapped ? styles.inlineName : undefined}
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
            styles.field,
            wrapped
              ? { marginLeft: nameInset, marginTop: wrappedGap - Math.max(0, (standardRowHeight - nameHeight) / 2), marginBottom: 10 }
              : styles.inlineField,
            !canEdit && styles.disabledField,
          ]}
          style={styles.value}
        />
      )}
      <View pointerEvents="none" style={[styles.divider, { backgroundColor: palette.line }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  person: { paddingHorizontal: 0, paddingVertical: 0, gap },
  name: { flexDirection: 'row' },
  truncatedName: { flexShrink: 1 },
  inlineName: { marginRight: fieldWidth + gap },
  field: { width: fieldWidth },
  inlineField: { position: 'absolute', top: (standardRowHeight - 44) / 2, right: trailingInset },
  value: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  sign: { minHeight: 40, justifyContent: 'center' },
  disabledField: { opacity: 0.4 },
  divider: { position: 'absolute', bottom: 0, left: nameInset, right: 0, height: StyleSheet.hairlineWidth },
});
