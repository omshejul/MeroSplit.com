import React, { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusChip } from './StatusChip';
import ListRow from './ListRow';
import PersonRow from './PersonRow';
import { formatMoney, type Transfer } from './accounting';
import { participantName } from './groupParticipants';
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
  const { palette } = useUI();
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const outgoing = transfer.sender === selfId,
    counterpart = outgoing ? transfer.recipient : transfer.sender;
  const person = group.participants.find((person) => person.id === counterpart),
    removed = person?.removed;
  const name = participantName(group.participants, selfId, counterpart);
  const canPay = outgoing && person?.user_id != null && !!person.payment_profile?.vpa;
  const action = canPay ? 'Pay with UPI to' : 'Settle balance with';
  return (
    <ListRow style={s.transferRow} bodyStyle={s.body}>
      <View style={s.transferContent}>
        <PersonRow
          divider={false}
          name={name}
          photo={person?.profile_photo}
          ref={row}
          accessibilityRole="button"
          accessibilityLabel={`Why ${outgoing ? 'you owe' : 'you are owed'} ${formatMoney(transfer.amount)} ${outgoing ? 'to' : 'by'} ${name}`}
          onPress={() => onExplain(transfer, () => row.current?.focus())}
          style={s.transferIdentity}
          trailing={
            <View style={s.transferAmount}>
              <AmountText
                amount={transfer.amount}
                style={{ color: balanceColor(outgoing ? -BigInt(transfer.amount) : transfer.amount, palette) }}
              />
            </View>
          }
        >
          {removed && <StatusChip label="Removed" style={s.status} />}
        </PersonRow>
        <View style={s.transferActions}>
          <Button
            title={canPay ? 'Pay' : 'Settle'}
            kind={canPay ? 'primary' : 'tonal'}
            size="regular"
            icon={canPay ? 'pay' : 'payment'}
            accessibilityLabel={`${action} ${name}, ${formatMoney(transfer.amount)}`}
            disabled={disabled || !!removed}
            onPress={() => onSettle(transfer)}
          />
        </View>
      </View>
    </ListRow>
  );
}

const s = StyleSheet.create({
  transferIdentity: { flex: 1, flexBasis: 160, minWidth: 0, paddingVertical: 0, paddingHorizontal: 0 },
  transferAmount: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  transferActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', minWidth: 112, marginLeft: 'auto' },
  body: { gap: 0 },
  transferRow: { paddingVertical: 0 },
  transferContent: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  status: { alignSelf: 'flex-start' },
});
