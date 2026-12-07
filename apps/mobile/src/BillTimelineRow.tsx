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
import { groupParticipantDisplayName, participantName } from './groupParticipants';
import type { GroupScreenProps as Props } from './groupScreenProps';
import { billImpact, displayDate } from './recordDisplay';
import type { BillRow, Settlement } from './types';
import { AmountText, balanceColor, useUI } from './ui';
import { VisibleExpense } from './useExpenseNotices';

// Month over day, plus the year only when it is not this year. The row's label carries the full date.
function LogDate({ date }: { date?: string | null }) {
  const { ui } = useUI();
  const parsed = date ? new Date(`${date}T12:00:00`) : null,
    value = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  return (
    <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" style={s.date}>
      {value ? (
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
}: {
  highlighted?: boolean;
  first: boolean;
  last: boolean;
  leading?: React.ReactNode;
  date?: string | null;
  label: string;
  busy: boolean;
  onPress: () => void;
  onPrefetch?: () => void;
  children: React.ReactNode;
}) {
  const { palette } = useUI();
  return (
    <Card
      segment={{ first, last }}
      style={
        highlighted && {
          backgroundColor: palette.accentTint,
          boxShadow: [
            { inset: true, offsetX: 0, offsetY: 0, spreadDistance: 1, color: palette.accent },
            { offsetX: 0, offsetY: 3, blurRadius: 8, color: palette.scrim },
          ],
        }
      }
    >
      <ListRow
        testID="transaction-row"
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={busy}
        style={s.row}
        onPress={onPress}
        onHoverIn={onPrefetch}
        onFocus={onPrefetch}
        leading={
          <>
            <LogDate date={date} />
            {leading}
          </>
        }
      >
        {children}
      </ListRow>
    </Card>
  );
}

export function PaymentRow({
  first,
  last,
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
  addedDate?: string;
  highlighted?: boolean;
}) {
  const { palette: colors, ui } = useUI();
  const isAccepted =
    accepted.settlements.some((record) => record.id === payment.id) ||
    accepted.transactions?.some((record) => record.kind === 'payment' && record.payment.id === payment.id);
  if (!isAccepted && payment.provenance !== 'pending_manual') return null;
  const presentation = paymentPresentation(payment, selfId, (id) => participantName(group.participants, selfId, id));
  const { title } = paymentPresentation(payment, selfId, (id) => groupParticipantDisplayName(group.participants, id));
  const status = isAccepted ? presentation.status : 'Pending sync';
  return (
    <LogRow
      first={first}
      last={last}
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
          {title}{' '}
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
  const change = expenseBalanceChange(expense, selfId);
  const name = (id: string) => id === selfId ? 'You' : groupParticipantDisplayName(group.participants, id);
  const paidBy = Object.entries(expense.paid).filter(([, amount]) => BigInt(amount) > 0n);
  const involved = BigInt(expense.shares[selfId] ?? '0') > 0n || BigInt(expense.paid[selfId] ?? '0') > 0n;
  const who =
    paidBy.length === 1
      ? name(paidBy[0][0])
      : paidBy.length === 2
        ? `${name(paidBy[0][0])} and ${name(paidBy[1][0])}`
        : `${paidBy.length} people`;
  const payers = paidBy.map(([id, amount]) => `${participantName(group.participants, selfId, id)} paid ${formatMoney(amount)}`).join(', ');
  return (
    <VisibleExpense groupId={group.id} expense={expense} visibility={noticeVisibility}>
      <LogRow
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
  paymentLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paymentSentence: { flex: 1, minWidth: 0, fontWeight: '400' },
  row: { minHeight: standardRowHeight },
});
