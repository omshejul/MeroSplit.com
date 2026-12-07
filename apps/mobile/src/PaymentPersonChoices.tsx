import React from 'react';
import { View } from 'react-native';
import { SectionHeading } from './SectionHeading';
import PersonSelectionList from './PersonSelectionList';
import type { Group } from './types';

export default function PaymentPersonChoices({
  people,
  selected,
  label,
  direction,
  disabled,
  onSelect,
}: {
  people: Group['participants'];
  selected: string;
  label: (id: string) => string;
  direction: 'From' | 'To';
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <View>
      <SectionHeading muted>{direction}</SectionHeading>
      <PersonSelectionList
        people={people}
        selected={selected}
        label={(person) => label(person.id)}
        disabled={disabled}
        onSelect={onSelect}
      />
    </View>
  );
}
