import React, { useRef } from 'react';
import { ScrollView } from 'react-native';
import { Text } from 'react-native-paper';
import { PaymentRow } from './BillTimelineRow';
import PaginationFooter from './PaginationFooter';
import type { GroupScreenProps as Props } from './groupScreenProps';
import { personalSettlements } from './personalBalances';
import type { Group } from './types';
import { useScrollPagination } from './useScrollPagination';

export default function LegacyPayments({
  group,
  selfId,
  accepted,
  busy,
  onPayment,
  onPrefetchPayment,
  onPage,
  scope,
  enabled,
}: {
  group: Group;
  selfId: string;
  accepted: Group;
  busy: boolean;
  onPayment: Props['onPayment'];
  onPrefetchPayment?: Props['onPrefetchPayment'];
  onPage: Props['onHistoryPage'];
  scope: string;
  enabled: boolean;
}) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null),
    payments = personalSettlements(group, selfId);
  const paging = useScrollPagination({
    scope: scope + '|payments',
    cursor: group.history?.settlements?.next_cursor,
    automatic: true,
    enabled: enabled && !busy,
    load: (signal) => onPage?.('settlements', 'next', undefined, signal, accepted) ?? Promise.resolve(false),
  });
  return (
    <ScrollView ref={ref} {...paging.events} nestedScrollEnabled scrollEventThrottle={100} style={{ maxHeight: 320 }}>
      {payments.map((payment, index) => (
        <PaymentRow
          inDialog
          key={payment.id}
          first={index === 0}
          last={index === payments.length - 1}
          payment={payment}
          accepted={accepted}
          group={group}
          selfId={selfId}
          busy={busy}
          onPayment={onPayment}
          onPrefetchPayment={onPrefetchPayment}
        />
      ))}
      {!payments.length && <Text>{group.history?.settlements?.next_cursor ? 'No payments on this page.' : 'No payments recorded.'}</Text>}
      <PaginationFooter automatic paging={paging} />
    </ScrollView>
  );
}
