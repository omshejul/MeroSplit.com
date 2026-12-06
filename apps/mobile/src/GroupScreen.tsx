import BillHistoryButton, { type BillHistoryCue } from './BillHistoryButton';
import MarkdownNotes from './MarkdownNotes';
import KeyboardScrollView from './KeyboardScrollView';
import TextInput from './KeyboardInput';
import { useLoading } from './LoadingOverlay';
import { BillIconButton } from './BillIconPicker';
import { useRowDivider } from './rowDividers';
import RowGroup from './RowGroup';
import { EmptyState } from './UIStates';
import { NoticeBanner, StatusSlot } from './UIStates';
import { animateLayout } from './layoutTransition';
import PaginationFooter from './PaginationFooter';
import PersonRow, { PersonAmountRow } from './PersonRow';
import BillSummary from './BillSummary';
import ListRow from './ListRow';
import StaggerItem, { type ListEntry } from './StaggerItem';
import DetailDialog from './DetailDialog';
import TransactionIcon from './TransactionIcon';
import { categoryIcon, categoryMeaning, expenseCategory } from './categoryIcons';
import type { ExpenseIcons } from './categoryIcons';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import BillPeople from './BillPeople';
import BalanceExplanation, { type BalanceSelection } from './BalanceExplanationDialog';
import { balanceKey } from './balanceExplanation';
import type { BalanceSource } from './balanceExplanationStorage';
import { Animated, Keyboard, Platform, FlatList, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useListAnchor } from './useListAnchor';
import { useScrollPagination } from './useScrollPagination';
import { pageContentStyle } from './AppNavigation';
import { expenseBalanceChange, formatMoney } from './accounting';
import { Menu, Text, useTheme } from 'react-native-paper';
import { useTransactionReveal } from './useTransactionReveal';
import { previewPending } from './ledger';
import { personalSettlements, personalTransfers } from './personalBalances';
import LoadingSpinner from './LoadingSpinner';
import { cachedTimeline, orderTimeline } from './groupTimeline';
import { paymentPresentation } from './activityPresentation';
import { VisibleExpense } from './useExpenseNotices';
import type { NoticeVisibility } from './useExpenseNotices';
import type { BillRow, Command, Expense, Group, GroupTransaction, Participant, Settlement, HistoryResource, Session } from './types';
import { SectionHeading, AmountText, balanceColor, Button, Icon, radii, useUI } from './ui';

type Transfer = { sender: string; recipient: string; amount: string };
type Props = {
  revealRecord?: string; revealRequest?: string; session?: Session | null; iconsActive?: boolean; bottomClearance?: number;
  categoryIcons?: ExpenseIcons; noticeVisibility?: NoticeVisibility; header?: React.ReactNode;
  revision?: number; liveRevision?: number; onUpdatesAvailable?: (available: boolean) => void; previewError?: string;
  group: Group; accepted: Group; pending: Command[]; busy: boolean; selfId: string;
  onLoadBalanceGroup?: (expected: Group) => Promise<BalanceSource>;
  onHistoryPage?: (resource: HistoryResource, direction: 'next' | 'previous' | 'search', query?: string, signal?: AbortSignal, target?: Group) => Promise<boolean>;
  pagingScope?: string; active?: boolean; online?: boolean; onRefresh?: () => void; refreshing?: boolean; onVisibleBills?: (ids: string[]) => void; onPrefetchBill?: (bill: BillRow) => void; onPrefetchPayment?: (payment: Settlement) => void;
  onExpense: (expense: BillRow) => void; onPayment: (payment: Settlement) => void; onSettle: (transfer?: Transfer) => void;
  onReverse: (settlement: Settlement) => void;
};
export const position = (name: string, value: string) => BigInt(value) > 0n ? `${name} ${name === 'You' ? 'are' : 'is'} owed ${formatMoney(value)}` : BigInt(value) < 0n ? `${name} ${name === 'You' ? 'owe' : 'owes'} ${formatMoney((-BigInt(value)).toString())}` : `${name} ${name === 'You' ? 'are' : 'is'} settled up`;
const displayDate = (value?: string | null) => {
  if (!value) return 'Date unavailable';
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const billImpact = (value: string) => BigInt(value) === 0n ? 'No balance impact' : `Balance ${BigInt(value) > 0n ? '+' : '−'}${formatMoney((BigInt(value) < 0n ? -BigInt(value) : BigInt(value)).toString())}`;
const participantName = (participants: Participant[], selfId: string, id: string) => id === selfId ? 'You' : participants.find(person => person.id === id)?.name ?? 'Former member';

function GroupBalances({ group, transfers }: { group: Group; transfers: Group['transfers'] }) {
  const { palette, ui, motion } = useUI();
  const [expanded, setExpanded] = useState(false);
  const name = (id: string) => group.participants.find(person => person.id === id)?.name ?? 'Former member';
  return <View>
    <Button kind="plain" accessibilityLabel="Group balances" accessibilityState={{ expanded }}
      onPress={() => { animateLayout(motion.enabled); setExpanded(value => !value); }} style={({ pressed }) => [s.groupBalanceButton, pressed && s.pressed]}>
      <Text style={[ui.caption, s.groupBalanceLabel]}>Group balances</Text>
      <View aria-hidden style={!expanded && s.closedChevron}><Icon name="down" size={16} color={palette.muted} /></View>
    </Button>
    {expanded && transfers.map(({ sender, recipient, amount }) =>
      <View key={`${sender}:${recipient}`} style={s.groupBalanceRow}>
        <Text style={[ui.body, s.flex]}>{name(sender)} owes {name(recipient)}</Text>
        <AmountText amount={amount} style={[ui.body, s.groupBalanceAmount]} />
      </View>
    )}
  </View>;
}

function LegacyPayments({ group, selfId, accepted, busy, onPayment, onPrefetchPayment, onPage, scope, enabled }: {
  group: Group; selfId: string; accepted: Group; busy: boolean; onPayment: Props['onPayment']; onPrefetchPayment?: Props['onPrefetchPayment']; onPage: Props['onHistoryPage']; scope: string; enabled: boolean;
}) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null), payments = personalSettlements(group, selfId);
  const paging = useScrollPagination({ scope: scope + '|payments', cursor: group.history?.settlements?.next_cursor,
    automatic: true, enabled: enabled && !busy, load: signal => onPage?.('settlements', 'next', undefined, signal, accepted) ?? Promise.resolve(false) });
  return <ScrollView ref={ref} {...paging.events} nestedScrollEnabled scrollEventThrottle={100} style={{ maxHeight: 320 }}>
    {payments.map(payment => <PaymentRow key={payment.id} payment={payment} accepted={accepted} group={group} selfId={selfId} busy={busy} onPayment={onPayment} onPrefetchPayment={onPrefetchPayment} />)}
    {!payments.length && <Text>{group.history?.settlements?.next_cursor ? 'No payments on this page.' : 'No payments recorded.'}</Text>}
    <PaginationFooter automatic paging={paging} />
  </ScrollView>;
}

function PersonalTransferRow({ transfer, group, selfId, disabled, onSettle, onExplain }: { transfer: Transfer; group: Group; selfId: string; disabled: boolean; onSettle: Props['onSettle']; onExplain: (transfer: Transfer, restoreFocus: () => void) => void }) {
  const { palette: colors, ui } = useUI();
  const row = useRef<React.ComponentRef<typeof View>>(null);
  const divider = useRowDivider();
  const outgoing = transfer.sender === selfId, counterpart = outgoing ? transfer.recipient : transfer.sender;
  const person = group.participants.find(person => person.id === counterpart), removed = person?.removed;
  const name = participantName(group.participants, selfId, counterpart);
  const canPay = outgoing && person?.user_id != null && !!person.payment_profile?.vpa;
  const action = canPay ? 'Pay with UPI to' : 'Settle balance with';
  return <View style={[ui.row, s.transferRow, { borderBottomWidth: divider ? StyleSheet.hairlineWidth : 0 }]}>
    <PersonRow divider={false} name={name} avatar={false} titleStyle={s.transferName} ref={row} accessibilityRole="button" accessibilityLabel={`Why ${outgoing ? 'you owe' : 'you are owed'} ${formatMoney(transfer.amount)} ${outgoing ? 'to' : 'by'} ${name}`} onPress={() => onExplain(transfer, () => row.current?.focus())} style={s.transferIdentity} trailing={<View style={s.transferAmount}><AmountText amount={transfer.amount} style={[s.balanceAmount, { color: outgoing ? colors.negative : colors.positive }]} /></View>}>
      {removed && <Text style={[ui.rowSub, s.logCaption]}>Removed</Text>}
    </PersonRow>
    <View style={s.transferActions}>
    <Button title={canPay ? 'Pay' : 'Settle'} kind={canPay ? 'primary' : 'secondary'} icon={canPay ? 'pay' : 'payment'} compact accessibilityLabel={`${action} ${name}, ${formatMoney(transfer.amount)}`} disabled={disabled || !!removed} onPress={() => onSettle(transfer)} />
    </View>
  </View>;
}

// Month over day, plus the year only when it is not this year. The row's label carries the full date.
function LogDate({ date }: { date?: string | null }) {
  const { ui } = useUI();
  const parsed = date ? new Date(`${date}T12:00:00`) : null, value = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  return <View aria-hidden accessible={false} importantForAccessibility="no-hide-descendants" style={s.date}>
    {value ? <><Text style={[ui.rowSub, s.dateMonth]}>{value.toLocaleDateString('en-IN', { month: 'short' })}</Text><Text style={[ui.rowTitle, s.dateDay]}>{value.getDate()}</Text>
      {value.getFullYear() !== new Date().getFullYear() && <Text style={[ui.rowSub, s.dateMonth]}>{value.getFullYear()}</Text>}</> : <Text style={[ui.rowSub, s.dateDay]}>–</Text>}
  </View>;
}

// One compact log row for bills and payments: date, what happened, and (for bills) your balance effect.
function LogRow({ leading, date, label, busy, onPress, onPrefetch, trailing, children, payment = false, highlighted = false }: { highlighted?: boolean; leading?: React.ReactNode; date?: string | null; label: string; busy: boolean; onPress: () => void; onPrefetch?: () => void; trailing?: React.ReactNode; children: React.ReactNode; payment?: boolean }) {
  const { ui, palette } = useUI();
  const { colors } = useTheme();
  return <ListRow testID="transaction-row" accessibilityRole="button" accessibilityLabel={label} disabled={busy} style={({ pressed }) => [
    ui.row, s.edgeRow, { borderBottomColor: `${palette.line}80` }, payment && { backgroundColor: palette.soft },
    highlighted && {
      backgroundColor: colors.elevation.level4,
      borderRadius: 0,
      borderBottomColor: 'transparent',
      boxShadow: [
        { inset: true, offsetX: 0, offsetY: 0, spreadDistance: 1, color: `${palette.accent}80` },
        { offsetX: 0, offsetY: 3, blurRadius: 8, color: '#0000002B' },
      ],
    },
    pressed && s.pressed,
  ]} onPress={onPress} onHoverIn={onPrefetch} onFocus={onPrefetch} leading={<><LogDate date={date} />{leading}</>} trailing={trailing}>
    {children}
  </ListRow>;
}

function PaymentRow({ highlighted, addedDate, payment, accepted, group, selfId, busy, onPayment, onPrefetchPayment }: Pick<Props, 'accepted' | 'group' | 'selfId' | 'busy' | 'onPayment' | 'onPrefetchPayment'> & { payment: Settlement; addedDate?: string; highlighted?: boolean }) {
  const { palette: colors, ui } = useUI();
  const isAccepted = accepted.settlements.some(record => record.id === payment.id) || accepted.transactions?.some(record => record.kind === 'payment' && record.payment.id === payment.id);
  if (!isAccepted && payment.provenance !== 'pending_manual') return null;
  const presentation = paymentPresentation(payment, selfId, id => participantName(group.participants, selfId, id));
  const status = isAccepted ? presentation.status : 'Pending sync';
  return <LogRow payment highlighted={highlighted} leading={<TransactionIcon name={payment.reversed ? 'refresh' : 'payment'} />} date={payment.date} busy={busy} onPress={() => onPayment(payment)} onPrefetch={() => onPrefetchPayment?.(payment)} label={`Payment, ${presentation.title}, ${formatMoney(payment.amount)}${status ? `, ${status}` : ''}, ${displayDate(payment.date)}`}>
    <View style={s.paymentLine}>
      <Text style={[ui.rowSub, s.logCaption, s.paymentSentence, { color: colors.text }]}>{presentation.title} <Text style={{ color: presentation.cashflow === '0' ? colors.text : balanceColor(presentation.cashflow, colors) }}>{formatMoney(payment.amount)}</Text>{!!status && <Text style={[ui.rowSub, s.logCaption]}> · {status}</Text>}{addedDate && ` · Added ${addedDate}`}</Text>
    </View>
  </LogRow>;
}

// Keep your balance effect distinct from the gross "X paid ₹total" amount.
function BillEffect({ change, involved, reversed, stacked = false }: { change: string; involved: boolean; reversed: boolean; stacked?: boolean }) {
  const { palette: colors, ui } = useUI();
  const value = BigInt(change), color = value === 0n ? colors.muted : balanceColor(change, colors);
  const label = reversed ? 'Reversed' : value > 0n ? 'You lent' : value < 0n ? 'You borrowed' : involved ? 'No balance change' : 'Not involved';
  return <View style={stacked ? s.stackedEffect : s.trailing}>
    <Text style={[ui.rowSub, s.logCaption, { color, textAlign: stacked ? 'left' : 'right' }]}>{label}</Text>
    {value !== 0n && <AmountText amount={(value < 0n ? -value : value).toString()} style={[s.effect, { color }]} />}
  </View>;
}

function BillTimelineRow({ highlighted, addedDate, expense, group, selfId, busy, onExpense, onPrefetchBill, noticeVisibility, categoryIcons = {} }: Pick<Props, 'group' | 'selfId' | 'busy' | 'onExpense' | 'noticeVisibility' | 'categoryIcons' | 'onPrefetchBill'> & { expense: BillRow; addedDate?: string; highlighted?: boolean }) {
  const { ui } = useUI();
  const { width, fontScale } = useWindowDimensions(), stacked = width / fontScale < 320;
  const category = expense.deleted ? null : expenseCategory({ ...expense, groupId: group.id, title: expense.description }, categoryIcons);
  const meaning = categoryMeaning(category);
  const change = expenseBalanceChange(expense, selfId), name = (id: string) => participantName(group.participants, selfId, id);
  const paidBy = Object.entries(expense.paid).filter(([, amount]) => BigInt(amount) > 0n);
  const involved = BigInt(expense.shares[selfId] ?? '0') > 0n || BigInt(expense.paid[selfId] ?? '0') > 0n;
  const who = paidBy.length === 1 ? name(paidBy[0][0]) : paidBy.length === 2 ? `${name(paidBy[0][0])} and ${name(paidBy[1][0])}` : `${paidBy.length} people`;
  const payers = paidBy.map(([id, amount]) => `${name(id)} paid ${formatMoney(amount)}`).join(', ');
  return <VisibleExpense groupId={group.id} expense={expense} visibility={noticeVisibility}>
    <LogRow highlighted={highlighted} leading={<TransactionIcon name={expense.deleted ? 'refresh' : categoryIcon(category)} />} date={expense.date} busy={busy} onPress={() => onExpense(expense)} onPrefetch={() => onPrefetchBill?.(expense)} trailing={stacked ? undefined : <BillEffect change={change} involved={involved} reversed={!!expense.deleted} />}
      label={`Bill, ${expense.description}, ${meaning ? meaning + ', ' : ''}total ${formatMoney(expense.total)}, ${expense.deleted ? 'reversed, no balance impact' : billImpact(change)}, ${payers || 'no payer recorded'}, Your share ${formatMoney(expense.shares[selfId] ?? '0')}, ${displayDate(expense.date)}`}>
      <Text numberOfLines={2} ellipsizeMode="tail" style={[ui.rowTitle, s.logTitle]}>{expense.description}</Text>
      <Text style={[ui.rowSub, s.logCaption]}>{paidBy.length ? `${who} paid ${formatMoney(expense.total)}` : `Total ${formatMoney(expense.total)}`}{addedDate && ` · Added ${addedDate}`}</Text>
      {stacked && <BillEffect stacked change={change} involved={involved} reversed={!!expense.deleted} />}
    </LogRow>
  </VisibleExpense>;
}

function RecordSummary({ title, amount, amountColor, children, category, categoryText = false, reversed, onIconPress, iconDisabled, trailing }: { trailing?: React.ReactNode; onIconPress?: () => void; iconDisabled?: boolean; categoryText?: boolean; reversed?: boolean; category?: string | null; title: string; amount: string; amountColor?: string; children: React.ReactNode }) {
  const { ui } = useUI();
  return <BillSummary trailing={trailing} title={title} amount={amount} amountColor={amountColor} prominent={category !== undefined}
    leading={category !== undefined ? <BillIconButton category={category} reversed={reversed} disabled={iconDisabled} onPress={onIconPress} /> : undefined}
    heading={<SectionHeading level={category !== undefined ? 1 : 2} style={category !== undefined ? { fontSize: 22, lineHeight: 28, flexShrink: 1, paddingTop: 2 } : undefined} accessibilityLabel={!categoryText && categoryMeaning(category) ? `${title}, ${categoryMeaning(category)}` : title}>{title}</SectionHeading>}>
    {children}
  </BillSummary>;
}

function BillSearch({ value, onChange, onSearch, onClose, showSubmit, autoFocus }: { value: string; onChange: (value: string) => void; onSearch: () => void; onClose: () => void; showSubmit: boolean; busy: boolean; autoFocus: boolean }) {
  const { palette: colors, ui, inputColors } = useUI();
  const [focused, setFocused] = useState(false);
  return <View style={s.search}>
    <View style={[ui.input, s.searchField, { borderColor: focused ? colors.accent : 'transparent' }]}>
      {showSubmit ? <Button icon="search" iconOnly kind="text" accessibilityLabel="Run bill search" onPress={onSearch} style={s.searchAction} /> : <Icon name="search" size={20} color={colors.muted} />}
      <TextInput {...inputColors} autoFocus={autoFocus} accessibilityLabel="Search bills" placeholder="Search bills" placeholderTextColor={colors.muted} value={value} onChangeText={onChange} onSubmitEditing={onSearch} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} returnKeyType="search" autoCapitalize="none" autoCorrect={false} style={[ui.input, s.searchInput, Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0, outlineColor: 'transparent' }]} />
    </View>
    <Button icon="close" iconOnly kind="text" accessibilityLabel="Close search" onPress={onClose} style={s.searchAction} />
  </View>;
}

export default function GroupScreen({ revealRecord, revealRequest, session = null, bottomClearance = 120, categoryIcons, header, noticeVisibility, group: incoming, accepted: incomingAccepted, previewError: incomingPreviewError = '', revision = 0, liveRevision = 0, onUpdatesAvailable, pending, busy, selfId, pagingScope = incoming.id, active = true, iconsActive = active, online = true, onRefresh, refreshing = false, onVisibleBills, onPrefetchBill, onPrefetchPayment, onLoadBalanceGroup, onHistoryPage, onExpense, onPayment, onSettle }: Props) {
  const { ui, motion, palette: colors } = useUI();
  // Explicit reads and safe live refreshes adopt the accepted page and preview together.
  // Unrelated background cache work still leaves the current reading window alone.
  const [shown, setShown] = useState({ group: incoming, accepted: incomingAccepted, previewError: incomingPreviewError });
  const [byAdded, setByAdded] = useState(false), [sortMenu, setSortMenu] = useState(false);
  const [snapshot, setSnapshot] = useState<Group | null>(null), [readError, setReadError] = useState(''), [retry, setRetry] = useState(0);
  const revealId = revealRequest ?? revealRecord;
  const [cancelledReveal, setCancelledReveal] = useState<string | undefined>(undefined);
  const locating = !!revealRecord && cancelledReveal !== revealId;
  const summary = shown.group;
  const complete = snapshot?.version === summary.version && snapshot?.id === summary.id ? snapshot : null;
  const partial = !summary.transactions || !!summary.history?.transactions?.next_cursor || !!summary.history?.transactions?.cursor;
  const needSnapshot = summary.read_mode === 'summary' && ((byAdded && partial) || !!(locating && revealRecord && (
    (summary.history?.transactions?.query || summary.history?.bills?.query) || !summary.transactions?.some(row => (row.kind === 'bill' ? 'bill:' + row.bill.id : 'payment:' + row.payment.id) === revealRecord))));
  const loadSource = useRef(onLoadBalanceGroup); loadSource.current = onLoadBalanceGroup;
  useEffect(() => {
    setReadError('');
    if (!active || !needSnapshot || complete || !loadSource.current) return;
    let cancelled = false;
    void loadSource.current(shown.accepted).then(source => { if (!cancelled) setSnapshot(source.group); })
      .catch(() => { if (!cancelled) setReadError('Could not load the group history.'); });
    return () => { cancelled = true; };
  }, [active, needSnapshot, complete, shown.accepted.version, retry]);
  const accepted = complete ?? shown.accepted;
  const { group, previewError } = React.useMemo(() => {
    if (!complete) return shown;
    try { return { group: pending.length ? previewPending(complete, pending) : complete, previewError: '' }; }
    catch { return { group: complete, previewError: shown.previewError || 'Sync to review saved changes.' }; }
  }, [complete, pending, shown]);
  const commandBodies = new Map(pending.map(command => [command.command_id, JSON.stringify(command.body)]));
  const ownChanges = pending.map(command => `${command.command_id}:${command.state}:${commandBodies.get(command.command_id)}`).join('|');
  const wasActive = useRef(active);
  const adoptedRevision = useRef(revision), adoptedLiveRevision = useRef(liveRevision), savedCommands = useRef(commandBodies);
  const [opacity] = useState(() => new Animated.Value(1));
  const liveEntryGroup = useRef<Group | null>(null);
  const [explanation, setExplanation] = useState<BalanceSelection | null>(null);
  useLayoutEffect(() => {
    const returning = active && !wasActive.current; wasActive.current = active;
    const live = active && !busy && !pending.length && !explanation && (liveRevision !== adoptedLiveRevision.current
      || incoming.version !== group.version || incomingPreviewError !== previewError);
    const deliberate = revision !== adoptedRevision.current || returning && (incoming !== group || incomingPreviewError !== previewError);
    const ownSave = pending.some(command => !savedCommands.current.has(command.command_id) || savedCommands.current.get(command.command_id) !== commandBodies.get(command.command_id));
    adoptedRevision.current = revision; savedCommands.current = commandBodies;
    if (!deliberate && !ownSave && !live) return;
    adoptedLiveRevision.current = liveRevision;
    if (deliberate && incoming.version !== group.version) {
      opacity.stopAnimation();
      if (motion.enabled) {
        opacity.setValue(0.6);
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web', isInteraction: false }).start();
      } else opacity.setValue(1);
    }
    liveEntryGroup.current = live && !deliberate ? incoming : null;
    setShown({ group: incoming, accepted: incomingAccepted, previewError: incomingPreviewError });
  }, [revision, liveRevision, incoming.version, incomingPreviewError, ownChanges, active, busy, explanation]);
  useEffect(() => { onUpdatesAvailable?.(incoming.version !== group.version || incomingPreviewError !== previewError); }, [incoming.version, group.version, incomingPreviewError, previewError, onUpdatesAvailable]);
  useEffect(() => () => opacity.stopAnimation(), [opacity]);
  const historyResource = group.transactions ? 'transactions' : 'bills';
  const [search, setSearch] = useState(revealRecord ? '' : group.history?.[historyResource]?.query ?? ''), [searching, setSearching] = useState(!revealRecord && !!group.history?.[historyResource]?.query);
  const historyWindow = group.history?.[historyResource];
  const transfers = personalTransfers(group, selfId);
  // Your own debts are already listed under Your balances; this only covers what others owe each other.
  const othersTransfers = group.is_direct ? [] : group.transfers.filter(({ sender, recipient }) => sender !== selfId && recipient !== selfId);
  const othersStillOwe = othersTransfers.length > 0 && transfers.length === 0;
  const celebrateSettled = pending.length === 0 && accepted.balances?.[selfId] === '0';
  const rows = React.useMemo<GroupTransaction[]>(() => {
    if (group.read_mode !== 'summary') return cachedTimeline(group, search, byAdded);
    if (byAdded && needSnapshot) return [];
    const page: GroupTransaction[] = group.transactions ?? group.expenses.map(bill => ({ kind: 'bill', date: bill.date, bill }));
    return byAdded && !needSnapshot ? orderTimeline(page, true) : page;
  }, [group, search, byAdded, needSnapshot]);
  const payments = personalSettlements(group, selfId);
  const searchable = rows.length >= 5 || !!(historyWindow?.next_cursor || historyWindow?.previous?.length || historyWindow?.query);
  const showSearch = searching;
  const searchRequest = useRef<AbortController | null>(null), [loadingSearch, setLoadingSearch] = useState(false);
  useLoading(loadingSearch);
  useEffect(() => () => searchRequest.current?.abort(), []);
  useEffect(() => {
    if (!revealId) return;
    searchRequest.current?.abort();
    setSearch('');
    setSearching(false);
  }, [revealId]);
  async function runSearch(query: string) {
    searchRequest.current?.abort();
    const controller = new AbortController(); searchRequest.current = controller; setLoadingSearch(true);
    try {
      const applied = await onHistoryPage?.(historyResource, 'search', query, controller.signal, accepted);
      if (controller.signal.aborted) return false;
      if (applied) list.current?.scrollToOffset({ offset: 0, animated: motion.enabled });
      return applied ?? !historyWindow?.query;
    } catch { return false; }
    finally { if (searchRequest.current === controller) { searchRequest.current = null; setLoadingSearch(false); } }
  }
  async function closeSearch() {
    Keyboard.dismiss();
    // A server filter must be removed successfully before hiding its controls.
    if ((historyWindow?.query || searchRequest.current) && !await runSearch('')) return;
    animateLayout(motion.enabled); setSearch(''); setSearching(false);
  }
  const list = useRef<FlatList<GroupTransaction>>(null), frame = useRef<React.ComponentRef<typeof View>>(null);
  const [viewport, setViewport] = useState<{ x: number; y: number; width: number; height: number } | null>(null), [scrollEpoch, setScrollEpoch] = useState(0);
  const { fontScale } = useWindowDimensions();
  const [headingWidth, setHeadingWidth] = useState(0);
  const compactSort = headingWidth / fontScale < (searchable && !showSearch ? 275 : 205);
  const sortTitle = byAdded ? 'Date added' : 'Bill date';
  const anchor = useListAnchor(list, group, active, false, `${group.id}|${historyWindow?.query || ''}`);
  const anchorRef = useRef(anchor); anchorRef.current = anchor;
  const transactionKey = (row: GroupTransaction) => row.kind === 'bill' ? `bill:${row.bill.id}` : `payment:${row.payment.id}`;
  const targetIndex = locating && revealRecord ? rows.findIndex(row => transactionKey(row) === revealRecord) : -1;
  const reveal = useTransactionReveal(list, locating ? revealRecord : undefined, targetIndex, active && !!viewport && (!needSnapshot || !!complete), motion.enabled, revealId);
  const revealRef = useRef(reveal); revealRef.current = reveal;
  const entries = useRef(new Map<string, ListEntry>()), entered = useRef(new Set<string>()), entryScope = useRef(''), [entryRevision, setEntryRevision] = useState(0);
  const scope = `${group.id}|${historyWindow?.query || ''}`;
  if (entryScope.current !== scope) { entryScope.current = scope; entries.current.clear(); entered.current.clear(); }
  // Initial/cache/filter/history rows stay still. Only new live records receive an entrance.
  for (const row of rows) if (!entries.current.has(transactionKey(row))) entries.current.set(transactionKey(row), { delay: 0, played: group !== liveEntryGroup.current });
  const visible = useRef(onVisibleBills); visible.current = onVisibleBills;
  const viewable = useRef(({ viewableItems }: { viewableItems: { isViewable: boolean; index?: number | null; item: GroupTransaction }[] }) => {
    const shown = viewableItems.filter(row => row.isViewable).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const keys = shown.map(row => transactionKey(row.item));
    anchorRef.current.viewable(keys); revealRef.current.visible.current = keys;
    const fresh = shown.filter(row => !entered.current.has(transactionKey(row.item)));
    fresh.forEach((row, index) => {
      const key = transactionKey(row.item); entered.current.add(key);
      const entry = entries.current.get(key); if (entry) entry.delay = Math.min(index, 6) * 35;
    });
    if (fresh.length) setEntryRevision(value => value + 1);
    visible.current?.(shown.filter(row => row.item.kind === 'bill').map(row => row.item.kind === 'bill' ? row.item.bill.id : ''));
  });
  const paging = useScrollPagination({ scope: `${pagingScope}|${group.version}|${historyResource}|${historyWindow?.query || ''}`,
    cursor: historyWindow?.next_cursor, enabled: active && online && !busy && !loadingSearch && (!needSnapshot || !!complete),
    load: signal => onHistoryPage?.(historyResource, 'next', undefined, signal, accepted) ?? Promise.resolve(false) });
  function addedDate(row: GroupTransaction) {
    if (!byAdded) return;
    const stamp = (row.kind === 'bill' ? row.bill : row.payment).created_at;
    if (!stamp) return;
    const created = new Date(stamp);
    const date = created.toLocaleDateString('en-CA');
    if (date !== row.date) return created.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(created.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  }
  const visibility = noticeVisibility ? { ...noticeVisibility, viewport, scrollEpoch } : undefined;
  return <Animated.View ref={frame} role="main" accessibilityLabel={group.name} style={{ flex: 1, opacity }}>
    <FlatList renderScrollComponent={props => <KeyboardScrollView {...props} refreshControl={props.refreshControl ?? (onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} /> : undefined)} />} ref={list} contentInsetAdjustmentBehavior="automatic" data={rows} extraData={entryRevision} nestedScrollEnabled scrollEventThrottle={100}
      onEndReached={paging.loadAhead} onEndReachedThreshold={1}
      onLayout={event => { frame.current?.measureInWindow((x, y, width, height) => setViewport({ x, y, width, height })); }}
      onScrollToIndexFailed={reveal.failed} onScrollBeginDrag={() => { reveal.cancel(); setCancelledReveal(revealId); anchor.dragging(); }} onScroll={event => { reveal.scrolled(); anchor.scrolled(event.nativeEvent.contentOffset.y); setScrollEpoch(value => value + 1); }}
      keyboardShouldPersistTaps="handled" onViewableItemsChanged={viewable.current} onRefresh={onRefresh} refreshing={refreshing}
      keyExtractor={row => row.kind === 'bill' ? `bill:${row.bill.id}` : `payment:${row.payment.id}`}
      contentContainerStyle={[pageContentStyle, { gap: 0, paddingBottom: bottomClearance }]} renderItem={({ item: row }) => {
        const key = transactionKey(row), highlighted = reveal.highlight === key;
        return <View style={highlighted && s.highlightedCell} ref={anchor.rowRef(key)} collapsable={false}>
          <StaggerItem lifted={highlighted} entry={entered.current.has(key) ? entries.current.get(key) : undefined}>
            {row.kind === 'payment'
              ? <PaymentRow highlighted={highlighted} addedDate={addedDate(row)} payment={row.payment} accepted={accepted} group={group} selfId={selfId} busy={busy} onPayment={onPayment} onPrefetchPayment={onPrefetchPayment} />
              : <BillTimelineRow highlighted={highlighted} addedDate={addedDate(row)} categoryIcons={categoryIcons} expense={row.bill} group={group} selfId={selfId} busy={busy} onExpense={onExpense} onPrefetchBill={onPrefetchBill} noticeVisibility={group === accepted ? visibility : undefined} />}
          </StaggerItem>
        </View>;
      }}
      ListHeaderComponent={<View style={s.content}>{header}
    <StatusSlot error={!!previewError} message={[
      previewError, group !== accepted ? 'Balances show a pending preview.' : '',
      group.archived ? 'Archived. Reopen in settings to make changes.' : '',
    ].filter(Boolean).join(' ')} />
    {!transfers.length && (othersStillOwe
      ? <Text style={ui.caption}>You’re settled up</Text>
      : <Text style={celebrateSettled ? [ui.numeric, s.settled] : ui.caption}>{celebrateSettled ? '🎉 All settled' : 'All settled'}</Text>)}
    {!!transfers.length && <View style={s.balances}>
      <SectionHeading style={[ui.caption, s.logCaption]}>Your balances</SectionHeading>
      {[true, false].map(outgoing => {
        const rows = transfers.filter(transfer => (transfer.sender === selfId) === outgoing);
        if (!rows.length) return null;
        const total = rows.reduce((sum, transfer) => sum + BigInt(transfer.amount), 0n).toString();
        const title = outgoing ? 'You owe' : 'Owed to you';
        return <View key={title} role="region" accessibilityLabel={title} style={s.balanceSection}>
          <View style={s.balanceHeading}><SectionHeading level={3} style={s.balanceSectionTitle}>{title}</SectionHeading>{rows.length > 1 && <Text style={[ui.caption, s.balanceTotal]}>{formatMoney(total)}</Text>}</View>
          <RowGroup style={[s.balancePanel, { backgroundColor: colors.surface }]}>{rows.map(transfer => <PersonalTransferRow key={`${transfer.sender}:${transfer.recipient}`} transfer={transfer} group={group} selfId={selfId} disabled={busy || !!group.archived || pending.length > 0} onSettle={onSettle} onExplain={(transfer, restoreFocus) => setExplanation({ group, accepted, commands: pending, selfId, transfer, restoreFocus, load: onLoadBalanceGroup })} />)}</RowGroup>
        </View>;
      })}
    </View>}
    {othersTransfers.length > 0 && <GroupBalances key={group.id} group={group} transfers={othersTransfers} />}
    <View style={s.logHeading} onLayout={event => setHeadingWidth(event.nativeEvent.layout.width)}>
      <SectionHeading style={[ui.caption, s.logCaption, s.flex]}>Bills and payments</SectionHeading>
      <Menu visible={sortMenu} onDismiss={() => setSortMenu(false)} anchor={<Button kind="text" small compact icon="sort" title={sortTitle} iconOnly={compactSort} accessibilityLabel={`Sort bills and payments by ${sortTitle.toLowerCase()}`} labelStyle={{ color: colors.accent }} style={s.sortAction} onPress={() => setSortMenu(true)} />}>
        {[false, true].map(added => <Button kind="menu" accessibilityRole="radio" accessibilityState={{ checked: byAdded === added }} key={String(added)} title={added ? 'Date added' : 'Bill date'} icon={byAdded === added ? 'tick' : undefined} onPress={() => {
          setSortMenu(false); reveal.cancel(); setCancelledReveal(revealId); setByAdded(added);
        }} />)}
      </Menu>
      {searchable && !showSearch && <Button kind="text" iconOnly={headingWidth / fontScale < 425} style={s.sortAction} title="Search" icon="search" compact small accessibilityLabel="Search bills" onPress={() => { animateLayout(motion.enabled); setSearching(true); }} />}
    </View>
      {showSearch && <BillSearch value={search} onChange={setSearch} onSearch={() => { void runSearch(search.trim()); }} onClose={() => { void closeSearch(); }} showSubmit={group.read_mode === 'summary'} busy={busy} autoFocus={searching} />}
</View>}
      ListEmptyComponent={needSnapshot && !complete ? undefined : <EmptyState style={s.empty} illustration={<Icon name="bill" size={32} />} message={historyWindow?.next_cursor ? 'No matching records on this page.' : historyWindow?.query || search.trim() ? 'No matching bills' : 'No bills or payments yet'} />}
      ListFooterComponent={<>
      {needSnapshot && !complete && (readError ? <Button title="Retry loading group history" onPress={() => setRetry(value => value + 1)} /> : <LoadingSpinner visible label="Loading group history" />)}
      {locating && revealRecord && targetIndex < 0 && (!needSnapshot || complete) && <Text style={ui.caption}>This record is unavailable in the group history.</Text>}
        <PaginationFooter automatic paging={paging} />
        {group.read_mode === 'summary' && group.transactions === undefined && (!!payments.length || !!group.history?.settlements?.next_cursor) && <DetailDialog icon="payment" title="Payment records">
          <LegacyPayments group={group} accepted={accepted} selfId={selfId} busy={busy} onPayment={onPayment} onPrefetchPayment={onPrefetchPayment} onPage={onHistoryPage} scope={pagingScope} enabled={active && online} />
        </DetailDialog>}
      </>} />
    <BalanceExplanation onOpenBill={onExpense} session={session} active={iconsActive} online={online} categoryIcons={categoryIcons} selection={explanation} currentKey={balanceKey(incoming, pending)} onClose={() => setExplanation(null)} />
  </Animated.View>;
}
function RecordAttribution({ action, name }: { action: string; name?: string | null }) {
  const { ui } = useUI();
  return <Text style={ui.caption}>{name === undefined ? `${action === 'Added' ? 'Creator' : action === 'Marked paid' ? 'Recorder' : 'Reversal'} details not downloaded` : `${action} by ${name || 'unknown'}`}</Text>;
}

export function PaymentDetail({ onShowInGroup, payment, group, selfId, busy, canReverse, onReverse }: { onShowInGroup?: () => void; payment: Settlement; group: Group; selfId: string; busy: boolean; canReverse: boolean; onReverse: () => void }) {
  const { palette: colors, ui } = useUI();
  const name = (id: string) => participantName(group.participants, selfId, id);
  const row = paymentPresentation(payment, selfId, name);
  return <View role="region" accessibilityLabel={group.name} style={s.content}>
    <RecordSummary title={row.title} amount={payment.amount} amountColor={row.cashflow === '0' ? colors.text : balanceColor(row.cashflow, colors)}>
      <Text style={ui.caption}>{group.name} · {displayDate(payment.date)}{row.status ? ` · ${row.status}` : ''}{onShowInGroup && <> · <Text accessibilityRole="link" onPress={onShowInGroup} style={{ color: colors.accent, textDecorationLine: 'underline' }}>Show in group</Text></>}</Text>
      {payment.provenance === 'pending_manual' ? <Text style={ui.caption}>Pending sync</Text> : <RecordAttribution action="Marked paid" name={payment.recorded_by_name} />}
      {payment.reversed && <RecordAttribution action="Reversed" name={payment.reversal?.actor_name} />}
    </RecordSummary>
    {payment.reversed ? <NoticeBanner>This payment record was reversed.</NoticeBanner>
      : <View style={s.section}><Button title="Reverse record" kind="outlined" style={{ borderColor: colors.error }} labelStyle={{ color: colors.error }} disabled={busy || !canReverse || group.archived || [payment.sender, payment.recipient].some(id => group.participants.find(person => person.id === id)?.removed)} onPress={onReverse} /></View>}
  </View>;
}

export function ExpenseDetail({ onShowInGroup, categoryIcons = {}, noticeVisibility, expense, group, selfId, busy, canEdit, pending = false, onEdit, onReverse, onHistory, historyCue, attachments, chat, onIconPress }: { onShowInGroup?: () => void; onIconPress?: () => void; categoryIcons?: ExpenseIcons; noticeVisibility?: NoticeVisibility; header?: React.ReactNode; expense: Expense; group: Group; selfId: string; busy: boolean; canEdit: boolean; pending?: boolean; onEdit: () => void; onReverse: () => void; onHistory?: () => void; historyCue?: BillHistoryCue; attachments?: React.ReactNode; chat?: React.ReactNode }) {
  const { palette: colors, ui } = useUI();
  const hasCategory = !!expense.category && !['general', 'other'].includes(expense.category);
  const change = expenseBalanceChange(expense, selfId);
  const payers = group.participants.filter(person => BigInt(expense.paid[person.id] ?? '0') > 0n);
  const sharing = group.participants.filter(person => Object.hasOwn(expense.split.values, person.id));
  return <View role="region" accessibilityLabel={group.name} style={s.content}>
    <VisibleExpense groupId={group.id} expense={expense} visibility={(group.expenses.find(value => value.id === expense.id) ?? group.focused_expense) === expense ? noticeVisibility : undefined}><RecordSummary trailing={attachments} key={expense.id} onIconPress={onIconPress} iconDisabled={busy || !canEdit || !!expense.deleted} categoryText={hasCategory} category={expense.deleted ? null : expenseCategory({ ...expense, groupId: group.id, title: expense.description }, categoryIcons) ?? null} reversed={!!expense.deleted} title={expense.description} amount={expense.total}>
      <Text style={[ui.body, { color: balanceColor(change, colors) }]}>{billImpact(change)}</Text>
      <Text style={ui.caption}>{group.name} · {displayDate(expense.date)}{expense.time ? ` · ${expense.time}` : ''}{onShowInGroup && <> · <Text accessibilityRole="link" onPress={onShowInGroup} style={{ color: colors.accent, textDecorationLine: 'underline' }}>Show in group</Text></>}</Text>
      {pending ? <Text style={ui.caption}>Saved on device. Pending sync.</Text> : <RecordAttribution action="Added" name={expense.added_by} />}
      {expense.deleted && <RecordAttribution action="Reversed" name={expense.reversal?.actor_name} />}
    </RecordSummary></VisibleExpense>
    {expense.deleted ? <NoticeBanner>Bill record reversed. The original and its reversal are kept in history.</NoticeBanner>
      : <Button title="Edit bill" icon="bill" kind="primary" disabled={busy || !canEdit} onPress={onEdit} />}
    {chat}
    <BillPeople icon="pay" title="Who paid?" summary={`${payers.length} people`} inline={payers.length <= 1} disabled={busy}>
      {payers.map(person => <PersonAmountRow key={person.id} name={person.name} photo={person.profile_photo} amount={expense.paid[person.id] ?? '0'} />)}
    </BillPeople>
    <BillPeople icon="people" title="Split between" summary={`${sharing.length} people`} inline={sharing.length <= 1} disabled={busy}>
      {sharing.length > 1 && <Text style={ui.caption}>{expense.split.mode === 'equal' ? 'Shared equally' : expense.split.mode === 'exact' ? 'Exact amounts' : expense.split.mode === 'percent' ? 'By percentage' : expense.split.mode === 'adjustment' ? 'By adjustment' : 'By shares'}</Text>}
      {sharing.map(person => <PersonAmountRow key={person.id} name={person.name} photo={person.profile_photo} amount={expense.shares[person.id] ?? '0'} />)}
    </BillPeople>
    {!!expense.notes && <View style={s.section}>
      <MarkdownNotes source={expense.notes} />
    </View>}
    {onHistory && <BillHistoryButton disabled={busy || pending} onPress={onHistory} cue={historyCue} />}
    {!expense.deleted && <Button title="Reverse record" kind="outlined" style={{ borderColor: colors.error }} labelStyle={{ color: colors.error }} disabled={busy || !canEdit || pending} onPress={onReverse} />}
    {!canEdit && <Text style={ui.caption}>{group.archived ? 'Reopen this group in settings before changing a bill.' : 'Send or discard saved changes before changing this bill.'}</Text>}
  </View>;
}
const s = StyleSheet.create({
  highlightedCell: { zIndex: 1 },
  sortAction: { minWidth: 44, minHeight: 44, paddingHorizontal: 5 },
  balances: { gap: 16 },
  balanceSection: { gap: 8 },
  balanceHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  balanceSectionTitle: { fontSize: 16, lineHeight: 22 },
  balanceTotal: { fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },
  balancePanel: { borderRadius: radii.surface },
  groupBalanceButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupBalanceLabel: { flex: 1, fontWeight: '600' },
  closedChevron: { transform: [{ rotate: '270deg' }] },
  groupBalanceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 6 },
  groupBalanceAmount: { flexShrink: 0, textAlign: 'right', fontWeight: '600' },
  transferRow: { flexWrap: 'wrap', justifyContent: 'flex-start', alignItems: 'center', columnGap: 8, rowGap: 4, paddingHorizontal: 12, paddingVertical: 6 },
  transferIdentity: { flex: 1, flexBasis: 160, minWidth: 160, gap: 10, minHeight: 44, borderBottomWidth: 0, paddingVertical: 0, paddingHorizontal: 0 },
  transferName: { fontSize: 16, lineHeight: 22 },
  transferAmount: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  transferActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', minWidth: 112, marginLeft: 'auto' },
  content: { gap: 10 },
  summary: { gap: 4, paddingVertical: 8 },
  section: { gap: 10, paddingVertical: 4 },
  trailing: { flexShrink: 1, maxWidth: '45%', alignItems: 'flex-end' },
  stackedEffect: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6, marginTop: 2 },
  effect: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  balanceAmount: { fontSize: 16, lineHeight: 22 },
  logTitle: { fontSize: 14, lineHeight: 20 },
  logCaption: { fontSize: 12, lineHeight: 17 },
  edgeRow: { gap: 8, minHeight: 44, marginHorizontal: -16, paddingHorizontal: 16 },
  date: { minWidth: 40, flexShrink: 0, alignItems: 'center' },
  dateMonth: { fontSize: 11, lineHeight: 14 },
  dateDay: { fontSize: 14, lineHeight: 18 },
  paymentLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  paymentSentence: { flex: 1, minWidth: 0, fontWeight: '400' },
  logHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  empty: { gap: 10, alignItems: 'center', paddingVertical: 20 },
  pressed: { opacity: 0.65 },
  settled: { fontSize: 36, lineHeight: 44 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 12 },
  searchField: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderRadius: 24, borderWidth: 1, paddingVertical: 0, paddingLeft: 12, paddingRight: 2 },
  searchInput: { flex: 1, minWidth: 0, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 8 },
  searchAction: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, borderRadius: 22 },
  flex: { flex: 1, minWidth: 0 },
});
