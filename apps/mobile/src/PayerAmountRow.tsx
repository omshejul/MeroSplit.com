import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useCardRow } from './cardRows';
import { cardTextStart, cardLayout } from './theme';
import { currencySymbol } from './currency';
import PersonRow from './PersonRow';
import { useRowDivider } from './rowDividers';
import { TextField } from './TextField';
import type { Participant } from './types';
import { useUI } from './ui';

export default function PayerAmountRow({
  person, title, selected, disabled, editable, value, onToggle, onChange, right,
}: {
  person: Participant;
  title: string;
  selected: boolean;
  disabled: boolean;
  editable: boolean;
  value: string;
  onToggle: () => void;
  onChange: (value: string) => void;
  right?: React.ReactNode;
}) {
  const { ui, palette } = useUI();
  const { fontScale } = useWindowDimensions();
  const canEdit = selected && editable;
  const currency = currencySymbol();
  const divided = useRowDivider();
  const listed = useCardRow(true)?.listed;
  return (
    <View>
      <PersonRow
        name={person.name} photo={person.profile_photo} title={title} accessibilityLabel={title}
        selection={{ role: 'checkbox', checked: selected }} disabled={disabled} onPress={onToggle} divider={false} style={styles.person}
      />
      <View style={[styles.editor, listed && { paddingLeft: cardTextStart, paddingRight: cardLayout.rowInset }]}>
        <TextField
          hideLabel label={`Paid by ${title} (${currency})`} autoCorrect={false} keyboardType="decimal-pad"
          value={value} editable={canEdit} onChangeText={onChange}
          left={<Text accessible={false} style={ui.caption}>{currency}</Text>}
          containerStyle={{ maxWidth: '100%', width: 108 * Math.min(fontScale, 1.5), opacity: canEdit ? 1 : 0.5 }}
          style={styles.value}
        />
        {right}
      </View>
      {divided && <View pointerEvents="none" style={{
        marginLeft: listed ? cardTextStart : 0,
        height: StyleSheet.hairlineWidth, backgroundColor: listed ? palette.outline : palette.line,
      }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  person: { paddingHorizontal: 0 },
  editor: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingBottom: 8 },
  value: { textAlign: 'right', fontVariant: ['tabular-nums'] },
});
