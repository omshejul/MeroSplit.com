import React from 'react';
import { Text } from 'react-native-paper';
import { PersonSelectionList } from './PersonChoice';
import { useUI } from './ui';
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
  const { ui } = useUI();
  return (
    <>
      <Text style={ui.label}>{direction}</Text>
      <PersonSelectionList
        people={people}
        selected={selected}
        label={(person) => label(person.id)}
        disabled={disabled}
        onSelect={onSelect}
      />
    </>
  );
}
