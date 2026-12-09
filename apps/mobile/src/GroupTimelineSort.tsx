import React, { useState } from 'react';
import { PopoverMenu, PopoverMenuItem } from './PopoverMenu';
import { disclosureLayout } from './theme';
import { Button, Icon, useUI } from './ui';

export default function GroupTimelineSort({
  byAdded,
  iconOnly,
  onSelect,
}: {
  byAdded: boolean;
  iconOnly: boolean;
  onSelect: (added: boolean) => void;
}) {
  const { palette, ui } = useUI();
  const [open, setOpen] = useState(false);
  const sortTitle = byAdded ? 'Date added' : 'Bill date';
  return (
    <PopoverMenu
      width={200}
      visible={open}
      onDismiss={() => setOpen(false)}
      anchor={
        <Button
          kind="text"
          focusRingInset
          icon={({ size }) => <Icon name="sort" size={size} color={palette.muted} />}
          size="regular"
          title={sortTitle}
          iconOnly={iconOnly}
          accessibilityLabel={`Sort bills and payments by ${sortTitle.toLowerCase()}`}
          style={{ paddingHorizontal: disclosureLayout.paddingEnd }}
          labelStyle={[ui.rowSub, { color: palette.muted, fontWeight: '500' }]}
          onPress={() => setOpen(true)}
        />
      }
    >
      {[false, true].map((added) => (
        <PopoverMenuItem
          key={String(added)}
          label={added ? 'Date added' : 'Bill date'}
          selected={byAdded === added}
          onPress={() => { setOpen(false); onSelect(added); }}
        />
      ))}
    </PopoverMenu>
  );
}
