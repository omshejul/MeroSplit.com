import React, { useState } from 'react';
import { PopoverMenu, PopoverMenuItem } from './PopoverMenu';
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
    <PopoverMenu
      width={200}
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
        <PopoverMenuItem
          key={String(added)}
          label={added ? 'Date added' : 'Bill date'}
          selected={byAdded === added}
          onPress={() => {
            setOpen(false);
            onSelect(added);
          }}
        />
      ))}
    </PopoverMenu>
  );
}
