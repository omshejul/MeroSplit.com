import React from 'react';
import PersonRow from './PersonRow';
import { Card } from './Card';
import type { Participant } from './types';

type Person = Pick<Participant, 'id' | 'name' | 'profile_photo'>;

export default function PersonSelectionList({ people, selected, label = (person) => person.name, disabled = false, onSelect }: {
  people: Person[];
  selected?: string;
  label?: (person: Person) => string;
  disabled?: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <Card flush>
      {people.map((person) => (
        <PersonRow key={person.id} name={person.name} photo={person.profile_photo} title={label(person)} accessibilityLabel={label(person)}
          selection={{ role: 'radio', checked: selected === person.id }} disabled={disabled}
          style={{ paddingHorizontal: 0 }} onPress={() => onSelect(person.id)} />
      ))}
    </Card>
  );
}
