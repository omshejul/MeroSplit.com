import React, { useState } from 'react';
import { Menu } from 'react-native-paper';
import { Button, useUI } from './ui';

export default function GroupTimelineSort({
  byAdded,
  iconOnly,
  onSelect,
}: {
  byAdded: boolean;
  iconOnly: boolean;
  onSelect: (added: boolean) => void;
}) {
  const { palette } = useUI();
  const [open, setOpen] = useState(false);
  const sortTitle = byAdded ? 'Date added' : 'Bill date';
  return (
    <Menu
      visible={open}
      onDismiss={() => setOpen(false)}
      anchor={
        <Button
          kind="tonal"
          focusRingInset
          icon="sort"
          size="regular"
          title={sortTitle}
          iconOnly={iconOnly}
          accessibilityLabel={`Sort bills and payments by ${sortTitle.toLowerCase()}`}
          labelStyle={{ color: palette.accent }}
          onPress={() => setOpen(true)}
        />
      }
    >
      {[false, true].map((added) => (
        <Button
          key={String(added)}
          layout="menu"
          accessibilityRole="radio"
          accessibilityState={{ checked: byAdded === added }}
          title={added ? 'Date added' : 'Bill date'}
          icon={byAdded === added ? 'tick' : undefined}
          onPress={() => {
            setOpen(false);
            onSelect(added);
          }}
        />
      ))}
    </Menu>
  );
}
