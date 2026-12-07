import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import RecordSummary, { RecordAttribution } from './RecordSummary';
import { NoticeBanner } from './UIStates';
import { paymentPresentation } from './activityPresentation';
import { participantName } from './groupParticipants';
import { displayDate } from './recordDisplay';
import type { Group, Settlement } from './types';
import { balanceColor, Button, useUI } from './ui';

export default function PaymentDetail({
  onShowInGroup,
  payment,
  group,
  selfId,
  busy,
  canReverse,
  onReverse,
}: {
  onShowInGroup?: () => void;
  payment: Settlement;
  group: Group;
  selfId: string;
  busy: boolean;
  canReverse: boolean;
  onReverse: () => void;
}) {
  const { palette: colors, ui } = useUI();
  const name = (id: string) => participantName(group.participants, selfId, id);
  const row = paymentPresentation(payment, selfId, name);
  return (
    <View role="region" accessibilityLabel={group.name} style={s.content}>
      <RecordSummary
        title={row.title}
        amount={payment.amount}
        amountColor={row.cashflow === '0' ? colors.text : balanceColor(row.cashflow, colors)}
      >
        <Text style={ui.caption}>
          {group.name} · {displayDate(payment.date)}
          {row.status ? ` · ${row.status}` : ''}
        </Text>
        {onShowInGroup && (
          <Button
            title="Show in group"
            kind="tonal"
            size="small"
            style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
            onPress={onShowInGroup}
          />
        )}
        {payment.provenance === 'pending_manual' ? (
          <Text style={ui.caption}>Pending sync</Text>
        ) : (
          <RecordAttribution action="Marked paid" name={payment.recorded_by_name} />
        )}
        {payment.reversed && <RecordAttribution action="Reversed" name={payment.reversal?.actor_name} />}
      </RecordSummary>
      {payment.reversed ? (
        <NoticeBanner>This payment record was reversed.</NoticeBanner>
      ) : (
        <View style={s.section}>
          <Button
            title="Reverse payment"
            kind="destructive"
            disabled={
              busy ||
              !canReverse ||
              group.archived ||
              [payment.sender, payment.recipient].some((id) => group.participants.find((person) => person.id === id)?.removed)
            }
            onPress={onReverse}
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  content: { gap: 10 },
  section: { gap: 10, paddingVertical: 4 },
});
