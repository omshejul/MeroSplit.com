import React from 'react';
import { Text } from 'react-native-paper';
import { formatMoney } from './accounting';
import { BillTargetAvatar } from './BillTargetAvatar';
import type { BillTarget } from './billTargets';
import ListRow from './ListRow';
import PersonRow from './PersonRow';
import { cardTileRadius } from './theme';
import { balanceColor, Icon, useUI } from './ui';

function balanceLabel(balance: bigint, currency: string) {
  if (balance === 0n) return 'Settled up';
  const amount = formatMoney((balance > 0n ? balance : -balance).toString(), currency);
  return balance > 0n ? `You are owed ${amount}` : `You owe ${amount}`;
}

type Props = {
  target: BillTarget;
  checked: boolean;
  disabled: boolean;
  targetAccessibility: (target: BillTarget, checked: boolean, label: string) => React.ComponentProps<typeof ListRow>;
  onOpen: (target: BillTarget) => void;
};

export function BillTargetRow({ target, checked, disabled, targetAccessibility, onOpen }: Props) {
  const { palette, ui, currency } = useUI();
  const balance = balanceLabel(target.balance, currency);
  const quickSplit = target.kind === 'group' && target.row.group.quick_split;
  const row = {
    ...targetAccessibility(target, checked, `${target.name}, ${balance}${quickSplit ? ', Quick split' : ''}`),
    disabled,
    onPress: () => onOpen(target),
  };
  const position = (
    <Text accessible={false} numberOfLines={1} style={[ui.rowSub, { color: balanceColor(target.balance, palette) }]}>
      {balance}
    </Text>
  );
  return (
    <>
      {target.kind === 'person' ? (
        <PersonRow {...row} name={target.name} photo={target.photo} avatarRadius={cardTileRadius} selection={{ role: 'checkbox', checked }}
          accessibilityValue={{ text: balance }}>
          {position}
        </PersonRow>
      ) : (
        <ListRow {...row} leading={<BillTargetAvatar target={target} size={40} radius={cardTileRadius} />}
          trailing={
            <>
              {quickSplit && <Text numberOfLines={1} style={ui.caption}>Quick split</Text>}
              <Icon name="next" size={18} color={palette.muted} />
            </>
          }>
          <Text numberOfLines={1} style={ui.rowTitle}>{target.name}</Text>
          {position}
        </ListRow>
      )}
    </>
  );
}
