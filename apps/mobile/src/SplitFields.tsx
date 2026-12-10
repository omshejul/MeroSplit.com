import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { adjustmentToPaise, formatMoney, rupeesToPaise, validateExpense, type Split } from './accounting';
import { paise, type BillSelectionProps } from './billFormModel';
import { Card } from './Card';
import { Chip } from './Chip';
import { SectionHeading } from './SectionHeading';
import { animateLayout } from './layoutTransition';
import RowGroup from './RowGroup';
import { SelectAllButton } from './SelectAllButton';
import SplitPersonRow from './SplitPersonRow';
import { sectionSpacing } from './theme';
import { ErrorText, useUI, type IconName } from './ui';

const methods: { mode: Split['mode']; label: string; icon: IconName }[] = [
  { mode: 'equal', label: 'Equally', icon: 'equal' },
  { mode: 'exact', label: 'Amounts', icon: 'currency' },
  { mode: 'percent', label: 'Percent', icon: 'percent' },
  { mode: 'shares', label: 'Shares', icon: 'shares' },
  { mode: 'adjustment', label: 'Adjust', icon: 'adjustment' },
];
export function SplitFields({
  participants,
  draft,
  disabled,
  preserveRemoved,
  label,
  onChange,
  status,
  hideBulkAction = false,
  inline = false,
}: BillSelectionProps & { hideBulkAction?: boolean; inline?: boolean }) {
  const { ui, motion } = useUI();
  let shares: Record<string, string> = {},
    previewError = '';
  try {
    const total = rupeesToPaise(draft.amount);
    const values = Object.fromEntries(
      draft.participantIds.map((id) => [
        id,
        draft.mode === 'equal'
          ? '1'
          : draft.mode === 'exact'
            ? paise(draft.splitValues[id] ?? '')
            : draft.mode === 'adjustment'
              ? adjustmentToPaise(draft.splitValues[id] || '0')
              : (draft.splitValues[id] ?? ''),
      ]),
    );
    shares = validateExpense(
      total,
      { [draft.participantIds[0]]: total },
      { mode: draft.mode, values },
      participants.map((person) => person.id),
    ).shares;
  } catch (error) {
    if (draft.mode === 'adjustment' && draft.amount && draft.participantIds.length)
      previewError = error instanceof Error ? error.message : 'Review the adjustments.';
  }
  return (
    <RowGroup style={{ gap: 8 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Split method">
        <SectionHeading muted style={inline && { marginTop: 0 }}>Split method</SectionHeading>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: sectionSpacing.below }}>
          {methods.map(({ mode, label, icon }) => (
            <Chip
              key={mode}
              label={label}
              singleLine
              accessibilityRole="radio"
              disabled={disabled}
              selected={draft.mode === mode}
              leadingIcon={icon}
              onPress={() => {
                if (draft.mode === mode) return;
                animateLayout(!!motion?.enabled, 200);
                const splitValues = Object.fromEntries(draft.participantIds.map((id) => [id, mode === 'shares' ? '1' : '']));
                onChange({ mode, splitValues });
              }}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <Text style={ui.caption} accessibilityLiveRegion="polite">
          {!draft.participantIds.length
            ? 'Choose who to include.'
            : draft.mode === 'equal'
              ? `Split equally between ${draft.participantIds.length} ${draft.participantIds.length === 1 ? 'person' : 'people'}.`
              : draft.mode === 'exact'
                ? 'Enter what each person owes.'
                : draft.mode === 'percent'
                  ? 'Enter each person’s percentage.'
                  : draft.mode === 'adjustment'
                    ? 'Add or subtract an amount per person. The rest is split equally.'
                    : 'Enter each person’s number of shares.'}
        </Text>
        {!hideBulkAction && <SelectAllButton
          participants={participants}
          selected={draft.participantIds}
          disabled={disabled}
          label="people to split"
          onChange={(participantIds) => onChange({ participantIds })}
        />}
      </View>
      <Card list>
        {participants
          .filter((person) => !person.removed || draft.participantIds.includes(person.id))
          .map((person) => (
            <SplitPersonRow
              key={`share-${person.id}`}
              person={person}
              title={label(person.id)}
              selected={draft.participantIds.includes(person.id)}
              disabled={disabled || (preserveRemoved && !!person.removed)}
              editable={!disabled && !person.removed}
              amount={
                !draft.participantIds.includes(person.id)
                  ? 'Not included'
                  : shares[person.id] !== undefined
                    ? formatMoney(shares[person.id])
                    : undefined
              }
              mode={draft.mode}
              value={draft.splitValues[person.id] ?? ''}
              onToggle={() => {
                onChange({
                  participantIds: draft.participantIds.includes(person.id)
                    ? draft.participantIds.filter((id) => id !== person.id)
                    : [...draft.participantIds, person.id],
                });
              }}
              onChange={(value) => onChange({ splitValues: { ...draft.splitValues, [person.id]: value } })}
            />
          ))}
      </Card>
      {previewError ? (
        <ErrorText live>{previewError}</ErrorText>
      ) : (
        status && (
          <Text style={ui.caption} accessibilityLiveRegion="polite">
            {status}
          </Text>
        )
      )}
    </RowGroup>
  );
}
