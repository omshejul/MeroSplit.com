import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatMoney, integer } from './accounting';
import PersonRow from './PersonRow';
import type { SplitwisePreview } from './splitwiseImport';
import { radii, SectionHeading, useUI } from './ui';

const balanceText = (value: string) =>
  integer(value, true) > 0n
    ? `Is owed ${formatMoney(value)}`
    : integer(value, true) < 0n
      ? `Owes ${formatMoney((-integer(value, true)).toString())}`
      : 'Settled up';

function ImportChoice({
  member,
  index,
  selected,
  disabled,
  label,
  balance,
  onSelect,
}: {
  member: string;
  index: number;
  selected: boolean;
  disabled: boolean;
  label: string;
  balance?: string;
  onSelect: (index: number) => void;
}) {
  const { ui } = useUI();
  return (
    <PersonRow
      name={member}
      accessibilityLabel={balance ? label + ', ' + balance : label}
      selection={{ role: 'radio', checked: selected }}
      disabled={disabled}
      onPress={() => onSelect(index)}
    >
      {!!balance && <Text style={ui.caption}>{balance}</Text>}
    </PersonRow>
  );
}

export function ImportIdentity({
  members,
  balances,
  selected,
  disabled,
  onSelect,
}: {
  members: string[];
  balances: string[];
  selected: number | null;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Which person are you?" style={styles.form}>
      <SectionHeading parentGap={12}>Which person are you?</SectionHeading>
      {members.map((member, index) => (
        <ImportChoice
          key={index}
          member={member}
          index={index}
          selected={selected === index}
          disabled={disabled}
          onSelect={onSelect}
          label={'I am ' + member}
          balance={balanceText(balances[index])}
        />
      ))}
    </View>
  );
}

export function ImportPayer({
  row,
  members,
  selected,
  disabled,
  onSelect,
}: {
  row: SplitwisePreview['unresolved'][number];
  members: string[];
  selected: number | undefined;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  const { palette, ui } = useUI();
  const title = `Who paid ${formatMoney(row.amount)}?`;
  const date = new Date(`${row.date}T12:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <View style={[styles.review, { borderColor: palette.line }]}>
      <View style={styles.reviewSummary}>
        <SectionHeading parentGap={10}>{title}</SectionHeading>
        <Text style={ui.body}>{row.description}</Text>
        <Text style={ui.caption}>{date}</Text>
        <Text style={ui.caption}>Choose who paid and used this bill. Balances stay unchanged.</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.reviewChoices}>
        {members.map((member, index) => (
          <ImportChoice
            key={index}
            member={member}
            index={index}
            selected={selected === index}
            disabled={disabled}
            onSelect={onSelect}
            label={`${member} paid CSV row ${row.row}`}
          />
        ))}
      </View>
    </View>
  );
}

const reviewStroke = 1;
const styles = StyleSheet.create({
  form: { gap: 12 },
  review: { gap: 10, paddingVertical: 12, borderWidth: reviewStroke, borderRadius: radii.surface },
  reviewSummary: { gap: 10, paddingHorizontal: 12 },
  // The review border encloses the choices while their avatars align with the identity list.
  reviewChoices: { gap: 10, marginHorizontal: -reviewStroke },
});
