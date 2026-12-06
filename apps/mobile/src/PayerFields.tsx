import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { formatMoney, integer } from './accounting';
import { paise, payerDifference, usesPayerAmounts, type BillSelectionProps } from './billFormModel';
import { Chip } from './Chip';
import { currencySymbol } from './currency';
import { animateLayout } from './layoutTransition';
import PersonRow from './PersonRow';
import RowGroup from './RowGroup';
import { SelectAllButton } from './SelectAllButton';
import SplitPersonRow from './SplitPersonRow';
import { standardRowHeight } from './ListRow';
import { PickerRow } from './PickerRow';
import { useUI } from './ui';

function PayerAdjustment({ difference, name, onPress }: { difference: bigint; name: string; onPress: () => void }) {
  const adding = difference > 0n;
  const amount = formatMoney((adding ? difference : -difference).toString());
  return (
    <Chip
      label={`${adding ? '+' : '−'}${amount}`}
      accessibilityLabel={`${adding ? 'Add' : 'Subtract'} ${amount} ${adding ? 'to' : 'from'} ${name}`}
      tone={adding ? 'positive' : 'negative'}
      onPress={onPress}
    />
  );
}
export function PayerFields({
  participants,
  draft,
  disabled,
  preserveRemoved,
  label,
  onChange,
  status,
  onToggle,
  onAdjust,
  onDone,
}: BillSelectionProps & { onToggle: (id: string) => void; onAdjust: (id: string) => void; onDone?: () => void }) {
  const { ui, motion } = useUI();
  const difference = payerDifference(draft);
  const people = participants.filter((person) => !person.removed || draft.payerIds.includes(person.id));
  const locked = preserveRemoved && people.some((person) => person.removed && draft.payerIds.includes(person.id));
  const singlePayer =
    draft.payerIds.find((id) => people.some((person) => person.id === id && !person.removed)) ?? people.find((person) => !person.removed)?.id;
  const multiple = usesPayerAmounts(draft);
  const modeSwitch = (multiple || people.length > 1) && (
    <PickerRow
      icon="people"
      style={{ minHeight: standardRowHeight }}
      label={multiple ? 'One person' : 'Multiple people'}
      disabled={disabled || (multiple && (locked || !singlePayer))}
      onPress={() => {
        if (disabled || (multiple && (locked || !singlePayer))) return;
        animateLayout(!!motion?.enabled);
        if (multiple && singlePayer) onChange({ multiplePayers: false, payerIds: [singlePayer] });
        else
          onChange({
            multiplePayers: true,
            payerAmounts: draft.payerIds.length === 1 ? { ...draft.payerAmounts, [draft.payerIds[0]]: draft.amount } : draft.payerAmounts,
          });
      }}
    />
  );
  if (!multiple)
    return (
      <RowGroup style={{ gap: 8 }}>
        {modeSwitch}
        <View accessibilityRole="radiogroup" accessibilityLabel="Choose payer">
          {people.map((person) => (
            <PersonRow
              key={person.id}
              name={person.name}
              photo={person.profile_photo}
              title={label(person.id)}
              accessibilityLabel={label(person.id)}
              selection={{ role: 'radio', checked: draft.payerIds.includes(person.id) }}
              disabled={disabled || locked || !!person.removed}
              onPress={() => {
                if (disabled || locked || person.removed) return;
                onToggle(person.id);
                onDone?.();
              }}
            />
          ))}
        </View>
      </RowGroup>
    );
  return (
    <RowGroup style={{ gap: 8 }}>
      {modeSwitch}
      {locked && <Text style={ui.caption}>Keep removed people's paid amounts unchanged.</Text>}
      <SelectAllButton
        participants={participants}
        selected={draft.payerIds}
        disabled={disabled}
        label="payers"
        onChange={(payerIds) => onChange({ payerIds })}
      />
      <View>
        {people.map((person) => (
          <SplitPersonRow
            key={`payer-${person.id}`}
            person={person}
            title={label(person.id)}
            mode="exact"
            selected={draft.payerIds.includes(person.id)}
            disabled={disabled || (preserveRemoved && !!person.removed)}
            editable={!disabled && !person.removed}
            inputLabel={`Paid by ${label(person.id)} (${currencySymbol()})`}
            value={draft.payerAmounts[person.id] ?? ''}
            onToggle={() => onToggle(person.id)}
            onChange={(value) => onChange({ payerAmounts: { ...draft.payerAmounts, [person.id]: value } })}
            right={
              draft.payerIds.includes(person.id) &&
              !disabled &&
              !person.removed &&
              difference !== null &&
              difference !== 0n &&
              integer(paise(draft.payerAmounts[person.id] || '0')) + difference >= 0n ? (
                <PayerAdjustment difference={difference} name={label(person.id)} onPress={() => onAdjust(person.id)} />
              ) : null
            }
          />
        ))}
      </View>
      {status && (
        <Text style={ui.caption} accessibilityLiveRegion="polite">
          {status}
        </Text>
      )}
    </RowGroup>
  );
}
