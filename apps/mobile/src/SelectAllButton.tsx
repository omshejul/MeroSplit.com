import React from 'react';
import { Button } from './ui';
import type { Group } from './types';

export function SelectAllButton({
  participants,
  selected,
  disabled,
  label,
  onChange,
}: {
  participants: Group['participants'];
  selected: string[];
  disabled: boolean;
  label: string;
  onChange: (ids: string[]) => void;
}) {
  const selectable = participants.filter((person) => !person.removed).map((person) => person.id);
  const all = selectable.length > 0 && selectable.every((id) => selected.includes(id));
  const title = all ? 'Clear all' : 'Select all';
  return (
    <Button
      title={title}
      accessibilityLabel={`${title} ${label}`}
      kind="tonal"
      size="small"
      disabled={disabled || !selectable.length}
      numberOfLines={1}
      style={{ alignSelf: 'flex-end', maxWidth: '100%' }}
      onPress={() => {
        if (disabled) return;
        const locked = selected.filter((id) => participants.some((person) => person.id === id && person.removed));
        onChange([...locked, ...(all ? [] : selectable)]);
      }}
    />
  );
}
