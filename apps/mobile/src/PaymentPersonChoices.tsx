import React from 'react';
import FieldLabel from './FieldLabel';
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
    <>
      <FieldLabel>{direction}</FieldLabel>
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
