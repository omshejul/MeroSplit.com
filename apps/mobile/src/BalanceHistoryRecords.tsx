import React, { useContext, useState } from 'react';
import { Card } from './Card';
import ListRow from './ListRow';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import DateHeader from './DateHeader';
import InlineDetails, { HistoryOpen } from './BalanceInlineDetails';
import { PrefetchTrigger } from './ScrollPrefetch';
import { formatMoney } from './accounting';
import { absolute, balanceText, dateText, nameFor, type Explanation } from './balanceExplanationDisplay';
import { categoryIcon, expenseCategory, type ExpenseIcons } from './categoryIcons';
import { useRowBoundary } from './rowDividers';
import type { Expense, Group } from './types';
import { balanceColor, Button, useUI } from './ui';

type HistoryRow = Explanation['history']['entries'][number] | Explanation['history']['excluded'][number];

export function RecordRow({
  row,
  group,
  selfId,
  current = false,
  compact = false,
  categoryIcons = {},
  onOpenBill,
}: {
  compact?: boolean;
  categoryIcons?: ExpenseIcons;
  row: HistoryRow;
  group: Group;
  selfId: string;
  current?: boolean;
  onOpenBill?: (bill: Expense) => void;
}) {
  const { ui, palette } = useUI();
  const bill = row.kind === 'bill' ? row.bill : null,
    payment = row.kind === 'payment' ? row.payment : null;
  const paid = bill
    ? Object.entries(bill.paid)
        .filter(([, amount]) => BigInt(amount) > 0n)
        .map(([id, amount]) => `${nameFor(group, selfId, id)} paid ${formatMoney(amount)}`)
        .join(', ')
    : '';
  const title = bill
    ? bill.description
    : payment!.sender === selfId
      ? `You paid ${nameFor(group, selfId, payment!.recipient)}`
      : `${nameFor(group, selfId, payment!.sender)} paid you`;
  if (compact)
    return (
      <InlineDetails
        title={title}
        icon={bill ? categoryIcon(expenseCategory({ ...bill, groupId: group.id, title: bill.description }, categoryIcons)) : 'payment'}
        amount={row.effect}
        amountEffect={row.effect}
        groupEffect
        onOpenBill={bill && onOpenBill ? () => onOpenBill(bill) : undefined}
      >
        <Text style={ui.caption}>
          {bill
            ? `${paid}. Your share ${formatMoney(bill.shares[selfId] ?? '0')}.`
            : `Recorded payment of ${formatMoney(payment!.amount)}.`}
        </Text>
        <Text style={ui.caption}>
          {row.excluded
            ? 'Reversed. No effect on balances.'
            : BigInt(row.effect) === 0n
              ? 'No change to your group balance.'
              : `Your group balance ${BigInt(row.effect) > 0n ? 'increases' : 'decreases'} by ${formatMoney(absolute(row.effect))}.`}
        </Text>
      </InlineDetails>
    );
  return (
    <ListRow bodyStyle={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.body, { flexShrink: 1 }]}>{title}</Text>
        <Text style={ui.caption}>{dateText(row.date)}</Text>
      </View>
      <Text style={ui.caption}>
        {bill ? `${paid}. Your share ${formatMoney(bill.shares[selfId] ?? '0')}.` : `Recorded payment of ${formatMoney(payment!.amount)}.`}
      </Text>
      {row.excluded ? (
        <Text style={ui.caption}>Reversed. No effect on balances.</Text>
      ) : 'balance' in row && row.balance !== null ? (
        <Text style={[ui.body, { color: balanceColor(row.balance, palette) }]}>{balanceText(group, selfId, row.balance, !current)}</Text>
      ) : (
        <Text style={ui.caption}>
          Balance effect: {BigInt(row.effect) < 0n ? '−' : '+'}
          {formatMoney(absolute(row.effect))}
        </Text>
      )}
      {bill && onOpenBill && (
        <Button
          title="Open bill"
          icon="bill"
          kind="tonal"
          accessibilityLabel={`Open bill: ${bill.description}`}
          onPress={() => onOpenBill(bill)}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
    </ListRow>
  );
}

export default function HistoryRecords({
  rows,
  group,
  selfId,
  onOpenBill,
  categoryIcons = {},
}: {
  categoryIcons?: ExpenseIcons;
  rows: HistoryRow[];
  group: Group;
  selfId: string;
  onOpenBill: (bill: Expense) => void;
}) {
  const { ui, palette } = useUI(),
    [limit, setLimit] = useState(20),
    open = useContext(HistoryOpen);
  const boundary = useRowBoundary();
  const compact = group.participants.length > 2 && group.simplify_debts !== false;
  if (!rows.length) return <Text style={ui.caption}>No bills or recorded payments changed your balance.</Text>;
  return (
    <>
      <Card>
        {rows.slice(0, limit).map((row, index) => (
          <React.Fragment key={row.key}>
            {compact && (index === 0 || row.date !== rows[index - 1].date) && <DateHeader>{dateText(row.date)}</DateHeader>}
            <RecordRow
              row={row}
              group={group}
              selfId={selfId}
              current={index === rows.length - 1}
              compact={compact}
              categoryIcons={categoryIcons}
              onOpenBill={onOpenBill}
            />
            {compact && 'balance' in row && row.balance !== null && (
              <View style={[{ gap: 4, paddingVertical: 8 }, boundary]}>
                <Text style={ui.caption}>Your balance after this day</Text>
                <Text style={[ui.body, { color: balanceColor(row.balance, palette) }]}>
                  {balanceText(group, selfId, row.balance, index !== rows.length - 1)}
                </Text>
              </View>
            )}
          </React.Fragment>
        ))}
      </Card>
      {rows.length > limit && (
        <PrefetchTrigger enabled={open} key={limit} onApproach={() => setLimit((value) => Math.min(value + 20, rows.length))} />
      )}
    </>
  );
}
