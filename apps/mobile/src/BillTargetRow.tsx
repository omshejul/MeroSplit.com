import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { formatMoney } from './accounting';
import { BillTargetAvatar } from './BillTargetAvatar';
import type { BillTarget } from './billTargets';
import ListRow, { standardRowHeight } from './ListRow';
import { pageGutter } from './pageLayout';
import PersonRow from './PersonRow';
import { concentricRadius } from './theme';
import { balanceColor, Icon, radii, useUI } from './ui';

const rowInset = 12;
const avatarRadius = concentricRadius(radii.surface, rowInset);

function balanceLabel(balance: bigint, currency: string) {
  if (balance === 0n) return 'Settled up';
  const amount = formatMoney((balance > 0n ? balance : -balance).toString(), currency);
  return balance > 0n ? `You are owed ${amount}` : `You owe ${amount}`;
}

type Props = {
  target: BillTarget;
  checked: boolean;
  divider: boolean;
  disabled: boolean;
  targetAccessibility: (target: BillTarget, checked: boolean, label: string) => React.ComponentProps<typeof ListRow>;
  onOpen: (target: BillTarget) => void;
};

export function BillTargetRow({ target, checked, divider, disabled, targetAccessibility, onOpen }: Props) {
  const { palette, ui, currency } = useUI();
  const balance = balanceLabel(target.balance, currency);
  const quickSplit = target.kind === 'group' && target.row.group.quick_split;
  const row = {
    ...targetAccessibility(target, checked, `${target.name}, ${balance}${quickSplit ? ', Quick split' : ''}`),
    disabled,
    divider: false,
    style: [styles.row, checked && { backgroundColor: palette.softPressed }],
    onPress: () => onOpen(target),
  };
  const position = (
    <Text accessible={false} numberOfLines={1} style={[ui.rowSub, { color: balanceColor(target.balance, palette) }]}>
      {balance}
    </Text>
  );
  return (
    <View>
      {target.kind === 'person' ? (
        <PersonRow {...row} name={target.name} photo={target.photo} avatarRadius={avatarRadius} selection={{ role: 'checkbox', checked }}
          accessibilityValue={{ text: balance }}>
          {position}
        </PersonRow>
      ) : (
        <ListRow {...row} leading={<BillTargetAvatar target={target} size={40} radius={avatarRadius} />}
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
      {divider && !checked && <View pointerEvents="none" style={[styles.divider, { backgroundColor: palette.line }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: standardRowHeight, marginHorizontal: pageGutter, paddingHorizontal: rowInset, borderRadius: radii.surface, gap: 12 },
  divider: { position: 'absolute', left: pageGutter, right: pageGutter, bottom: 0, height: StyleSheet.hairlineWidth },
});
