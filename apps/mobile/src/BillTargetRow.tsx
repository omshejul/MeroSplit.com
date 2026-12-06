import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { formatMoney } from './accounting';
import { BillTargetAvatar } from './BillTargetAvatar';
import type { BillTarget } from './billTargets';
import ListRow from './ListRow';
import { SelectionIndicator } from './SelectionIndicator';
import { balanceColor, radii, useUI } from './ui';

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
  const trailing =
    target.kind === 'person' ? (
      <SelectionIndicator checked={checked} />
    ) : quickSplit ? (
      <Text numberOfLines={1} style={[ui.caption, styles.caption]}>
        Quick split
      </Text>
    ) : null;
  return (
    <View>
      <ListRow
        {...targetAccessibility(target, checked, `${target.name}, ${balance}${quickSplit ? ', Quick split' : ''}`)}
        disabled={disabled}
        divider={false}
        accessibilityValue={target.kind === 'person' ? { text: balance } : undefined}
        leading={<BillTargetAvatar target={target} size={38} />}
        trailing={trailing}
        style={({ pressed }) => [styles.row, (pressed || checked) && { backgroundColor: `${palette.soft}80` }]}
        onPress={() => onOpen(target)}
      >
        <Text numberOfLines={1} style={ui.rowTitle}>
          {target.name}
        </Text>
        <Text accessible={false} numberOfLines={1} style={[ui.rowSub, { color: balanceColor(target.balance, palette) }]}>
          {balance}
        </Text>
      </ListRow>
      {divider && !checked && <View pointerEvents="none" style={[styles.divider, { backgroundColor: palette.line }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 62, marginHorizontal: 16, paddingHorizontal: 4, borderRadius: radii.surface, gap: 12 },
  divider: { position: 'absolute', left: 16, right: 16, bottom: 0, height: StyleSheet.hairlineWidth },
  caption: { fontSize: 12, maxWidth: '34%', flexShrink: 1 },
});
