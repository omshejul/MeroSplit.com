import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { balanceRow } from './theme';
import { Card } from './Card';
import PersonRow from './PersonRow';
import { formatMoney, type Transfer } from './accounting';
import { groupParticipantDisplayName, participantName } from './groupParticipants';
import type { GroupScreenProps as Props } from './groupScreenProps';
import type { Group } from './types';
import { AmountText, balanceColor, Button, useUI } from './ui';

export default function PersonalTransferRow({
  transfer,
  group,
  selfId,
  disabled,
  onSettle,
  onExplain,
}: {
  transfer: Transfer;
  group: Group;
  selfId: string;
  disabled: boolean;
  onSettle: Props['onSettle'];
  onExplain: (transfer: Transfer, restoreFocus: () => void) => void;
}) {
  const { palette, ui } = useUI();
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const outgoing = transfer.sender === selfId,
    counterpart = outgoing ? transfer.recipient : transfer.sender;
  const person = group.participants.find((person) => person.id === counterpart),
    removed = person?.removed;
  const name = participantName(group.participants, selfId, counterpart);
  const displayName = groupParticipantDisplayName(group.participants, counterpart);
  const direction = outgoing ? 'You owe' : 'Owed to you';
  const explanationLabel = `Why ${outgoing ? 'you owe' : 'you are owed'} ${formatMoney(transfer.amount)} ${outgoing ? 'to' : 'by'} ${name}`;
  return (
    <Card insetSurface={{ innerRadius: balanceRow.actionRadius, inset: balanceRow.actionInset }} style={s.card}>
      <PersonRow
        divider={false}
        name={name}
        avatar={false}
        titleContent={<Text numberOfLines={1} style={ui.rowTitle}>{displayName}</Text>}
        ref={row}
        accessibilityRole="button"
        accessibilityLabel={removed ? `${explanationLabel}, removed member` : explanationLabel}
        onPress={() => onExplain(transfer, () => row.current?.focus())}
        style={s.identity}
        bodyStyle={s.identityBody}
        trailing={
          <AmountText
            amount={transfer.amount}
            style={{ color: balanceColor(outgoing ? -BigInt(transfer.amount) : transfer.amount, palette) }}
          />
        }
      >
        <Text numberOfLines={1} style={ui.rowSub}>{direction}{removed ? ' · Removed' : ''}</Text>
      </PersonRow>
      <Button
        title="Settle"
        kind="tonal"
        size="regular"
        numberOfLines={1}
        style={s.action}
        accessibilityLabel={`Settle balance with ${name}, ${formatMoney(transfer.amount)}`}
        disabled={disabled || !!removed}
        onPress={() => onSettle(transfer)}
      />
    </Card>
  );
}

const s = StyleSheet.create({
  card: {
    minHeight: balanceRow.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: balanceRow.amountGap,
  },
  identity: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 0, paddingHorizontal: 0, gap: 8 },
  identityBody: { gap: 1, paddingLeft: balanceRow.leadingInset - balanceRow.actionInset },
  action: { height: balanceRow.height - 2 * balanceRow.actionInset, borderRadius: balanceRow.actionRadius, paddingVertical: 0 },
});
