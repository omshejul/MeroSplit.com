import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { BillIconButton } from './BillIconPicker';
import BillSummary from './BillSummary';
import { categoryMeaning } from './categoryIcons';
import { SectionHeading, useUI } from './ui';

export default function RecordSummary({
  title,
  amount,
  amountColor,
  children,
  category,
  categoryText = false,
  showHeading = true,
  reversed,
  onIconPress,
  iconDisabled,
  trailing,
}: {
  trailing?: React.ReactNode;
  onIconPress?: () => void;
  iconDisabled?: boolean;
  categoryText?: boolean;
  showHeading?: boolean;
  reversed?: boolean;
  category?: string | null;
  title: string;
  amount: string;
  amountColor?: string;
  children: React.ReactNode;
}) {
  return (
    <BillSummary
      trailing={trailing}
      title={title}
      amount={amount}
      amountColor={amountColor}
      prominent={category !== undefined}
      showHeading={showHeading}
      leading={
        category !== undefined ? (
          <BillIconButton category={category} reversed={reversed} disabled={iconDisabled} onPress={onIconPress} />
        ) : undefined
      }
      heading={
        <SectionHeading
          level={category !== undefined ? 1 : 2}
          spacing="none"
          style={category !== undefined ? { fontSize: 22, lineHeight: 28, flexShrink: 1, paddingTop: 2 } : undefined}
          accessibilityLabel={
            !categoryText && categoryMeaning(category) ? `${title}, ${categoryMeaning(category)}` : title
          }
        >
          {title}
        </SectionHeading>
      }
    >
      {children}
    </BillSummary>
  );
}

export function RecordAttribution({ action, name }: { action: string; name?: string | null }) {
  const { ui } = useUI();
  return (
    <Text style={ui.caption}>
      {name === undefined
        ? `${action === 'Added' ? 'Creator' : action === 'Marked paid' ? 'Recorder' : 'Reversal'} details not downloaded`
        : `${action} by ${name || 'unknown'}`}
    </Text>
  );
}
