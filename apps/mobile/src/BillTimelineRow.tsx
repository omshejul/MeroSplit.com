import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Card } from './Card';
import { StatusChip } from './StatusChip';
import ListRow, { standardRowHeight } from './ListRow';
import TransactionIcon from './TransactionIcon';
import { expenseBalanceChange, formatMoney } from './accounting';
import { paymentPresentation } from './activityPresentation';
import { categoryIcon, categoryMeaning, expenseCategory } from './categoryIcons';
import { participantName } from './groupParticipants';
import type { GroupScreenProps as Props } from './groupScreenProps';
import { billImpact, displayDate } from './recordDisplay';
import type { BillRow, Settlement } from './types';
import { AmountText, balanceColor, useUI } from './ui';
import { VisibleExpense } from './useExpenseNotices';
import { cardLayout } from './theme';

// Month over day, plus the year only when it is not this year. The row's label carries the full date.
function LogDate({ date, compact }: { date?: string | null; compact?: boolean }) {
  const { ui } = useUI();
  const parsed = date ? new Date(`${date}T12:00:00`) : null,
    value = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  return (
    <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" style={s.date}>
      {value && compact ? (
        <>
          <Text numberOfLines={1} style={ui.micro}>{value.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}</Text>
          {value.getFullYear() !== new Date().getFullYear() && <Text style={ui.micro}>{value.getFullYear()}</Text>}
        </>
      ) : value ? (
        <>
          <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowSub}>{value.toLocaleDateString('en-IN', { month: 'short' })}</Text>
          <Text style={ui.rowTitle}>{value.getDate()}</Text>
          {value.getFullYear() !== new Date().getFullYear() && <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowSub}>{value.getFullYear()}</Text>}
        </>
      ) : (
        <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowSub}>–</Text>
      )}
    </View>
  );
}

// One compact log row for bills and payments: date, what happened, and (for bills) your balance effect.
function LogRow({
  leading,
  date,
  label,
  busy,
  onPress,
  onPrefetch,
  children,
  highlighted,
  first,
  last,
  flat,
}: {
  highlighted?: boolean;
  first: boolean;
  last: boolean;
  flat?: boolean;
  leading?: React.ReactNode;
  date?: string | null;
  label: string;
  busy: boolean;
  onPress: () => void;
  onPrefetch?: () => void;
  children: React.ReactNode;
}) {
  const { palette } = useUI();
  const highlight = highlighted && { backgroundColor: palette.accentTint };
  const row = (
    <ListRow
      flat={flat}
      divider={flat ? !last : undefined}
      testID="transaction-row"
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      style={flat ? [s.row, highlight] : s.row}
      onPress={onPress}
      onHoverIn={onPrefetch}
      onFocus={onPrefetch}
      leading={flat ? (
        <View style={s.flatDate}>
          {leading}
          <LogDate date={date} compact />
        </View>
      ) : (
        <>
          <LogDate date={date} />
          {leading}
        </>
      )}
    >
      {children}
    </ListRow>
  );
  return flat ? row : <Card segment={{ first, last }} style={highlight}>{row}</Card>;
}

export function PaymentRow({
  first,
  last,
  flat,
  highlighted,
  addedDate,
  payment,
  accepted,
  group,
  selfId,
  busy,
  onPayment,
  onPrefetchPayment,
}: Pick<Props, 'accepted' | 'group' | 'selfId' | 'busy' | 'onPayment' | 'onPrefetchPayment'> & {
  payment: Settlement;
  first: boolean;
  last: boolean;
  flat?: boolean;
  addedDate?: string;
  highlighted?: boolean;
}) {
  const { palette: colors, ui } = useUI();
  const isAccepted =
    accepted.settlements.some((record) => record.id === payment.id) ||
    accepted.transactions?.some((record) => record.kind === 'payment' && record.payment.id === payment.id);
  if (!isAccepted && payment.provenance !== 'pending_manual') return null;
  const presentation = paymentPresentation(payment, selfId, (id) => participantName(group.participants, selfId, id));
  const status = isAccepted ? presentation.status : 'Pending sync';
  return (
    <LogRow
      first={first}
      last={last}
      flat={flat}
      highlighted={highlighted}
      leading={<TransactionIcon name={payment.reversed ? 'refresh' : 'payment'} />}
      date={payment.date}
      busy={busy}
      onPress={() => onPayment(payment)}
      onPrefetch={() => onPrefetchPayment?.(payment)}
      label={`Payment, ${presentation.title}, ${formatMoney(payment.amount)}${status ? `, ${status}` : ''}, ${displayDate(payment.date)}`}
    >
      <View style={s.paymentLine}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.rowSub, s.paymentSentence, { color: colors.text }]}>
          {presentation.title}{' '}
          <Text style={{ color: presentation.cashflow === '0' ? colors.text : balanceColor(presentation.cashflow, colors) }}>
            {formatMoney(payment.amount)}
          </Text>
          {addedDate && ` · Added ${addedDate}`}
        </Text>
        {!!status && <StatusChip label={status} />}
      </View>
    </LogRow>
  );
}

// Keep your balance effect distinct from the gross "X paid ₹total" amount.
function BillEffect({
  change,
  involved,
  reversed,
}: {
  change: string;
  involved: boolean;
  reversed: boolean;
}) {
  const { palette: colors, ui } = useUI();
  const value = BigInt(change),
    color = value === 0n ? colors.muted : balanceColor(change, colors);
  const label = reversed
    ? 'Reversed'
    : value > 0n
      ? 'You lent'
      : value < 0n
        ? 'You borrowed'
        : involved
          ? 'No balance change'
          : 'Not involved';
  return (
    <View style={s.effect}>
      <Text numberOfLines={1} style={[ui.rowSub, { color, textAlign: 'right' }]}>{label}</Text>
      {value !== 0n && <AmountText numberOfLines={1} amount={(value < 0n ? -value : value).toString()} style={[s.amount, { color }]} />}
    </View>
  );
}

export default function BillTimelineRow({
  first,
  last,
  highlighted,
  addedDate,
  expense,
  group,
  selfId,
  busy,
  onExpense,
  onPrefetchBill,
  noticeVisibility,
  categoryIcons = {},
}: Pick<Props, 'group' | 'selfId' | 'busy' | 'onExpense' | 'noticeVisibility' | 'categoryIcons' | 'onPrefetchBill'> & {
  expense: BillRow;
  first: boolean;
  last: boolean;
  addedDate?: string;
  highlighted?: boolean;
}) {
  const { ui } = useUI();
  const category = expense.deleted ? null : expenseCategory({ ...expense, groupId: group.id, title: expense.description }, categoryIcons);
  const meaning = categoryMeaning(category);
  const change = expenseBalanceChange(expense, selfId),
    name = (id: string) => participantName(group.participants, selfId, id);
  const paidBy = Object.entries(expense.paid).filter(([, amount]) => BigInt(amount) > 0n);
  const involved = BigInt(expense.shares[selfId] ?? '0') > 0n || BigInt(expense.paid[selfId] ?? '0') > 0n;
  const who =
    paidBy.length === 1
      ? name(paidBy[0][0])
      : paidBy.length === 2
        ? `${name(paidBy[0][0])} and ${name(paidBy[1][0])}`
        : `${paidBy.length} people`;
  const payers = paidBy.map(([id, amount]) => `${name(id)} paid ${formatMoney(amount)}`).join(', ');
  return (
    <VisibleExpense groupId={group.id} expense={expense} visibility={noticeVisibility}>
      <LogRow
        flat
        first={first}
        last={last}
        highlighted={highlighted}
        leading={<TransactionIcon name={expense.deleted ? 'refresh' : categoryIcon(category)} />}
        date={expense.date}
        busy={busy}
        onPress={() => onExpense(expense)}
        onPrefetch={() => onPrefetchBill?.(expense)}
        label={[
          'Bill', expense.description, meaning, `total ${formatMoney(expense.total)}`,
          expense.deleted ? 'reversed, no balance impact' : billImpact(change), payers || 'no payer recorded',
          `Your share ${formatMoney(expense.shares[selfId] ?? '0')}`, displayDate(expense.date),
        ].filter(Boolean).join(', ')}
      >
        <View style={s.billLine}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.rowTitle, s.flexText]}>{expense.description}</Text>
          <AmountText numberOfLines={1} amount={expense.total} style={s.amount} />
        </View>
        <View style={s.billDetails}>
          <BillEffect change={change} involved={involved} reversed={!!expense.deleted} />
          <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.rowSub, s.payer]}>
            {paidBy.length ? `${who} paid` : 'Total'}
            {addedDate && ` · Added ${addedDate}`}
          </Text>
        </View>
      </LogRow>
    </VisibleExpense>
  );
}

const rowTextGap = 6;
const s = StyleSheet.create({
  billLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: rowTextGap },
  // The right-aligned balance keeps its intrinsic width. A half-width payer wraps onto a new line when they cannot share one.
  billDetails: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'baseline' },
  effect: { flexDirection: 'row', flexShrink: 0, alignItems: 'baseline', gap: 4 },
  payer: { flexBasis: '50%', flexGrow: 1, minWidth: 0, paddingRight: rowTextGap },
  amount: { flexShrink: 0, textAlign: 'right' },
  flexText: { flexShrink: 1, minWidth: 0 },
  date: { minWidth: 40, flexShrink: 0, alignItems: 'center' },
  flatDate: { width: cardLayout.leadingSize, minHeight: cardLayout.leadingSize, alignItems: 'center', justifyContent: 'center' },
  paymentLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paymentSentence: { flex: 1, minWidth: 0, fontWeight: '400' },
  row: { minHeight: standardRowHeight },
});
