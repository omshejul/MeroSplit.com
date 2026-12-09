import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, FlatList, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { pageContentStyle } from './AppNavigation';
import BalanceExplanation, { type BalanceSelection } from './BalanceExplanationDialog';
import BillSearch from './BillSearch';
import BillTimelineRow, { PaymentRow } from './BillTimelineRow';
import DetailDialog from './DetailDialog';
import GroupBalances from './GroupBalances';
import GroupTimelineSort from './GroupTimelineSort';
import KeyboardScrollView from './KeyboardScrollView';
import LegacyPayments from './LegacyPayments';
import { useLoading } from './LoadingOverlay';
import PaginationFooter from './PaginationFooter';
import PersonalTransferRow from './PersonalTransferRow';
import { balanceRow, disclosureLayout, groupScreenGap, sectionSpacing } from './theme';
import StaggerItem, { type ListEntry } from './StaggerItem';
import { EmptyState, ErrorState, LoadingState, StatusSlot } from './UIStates';
import { balanceKey } from './balanceExplanation';
import type { GroupScreenProps as Props } from './groupScreenProps';
import { cachedTimeline, orderTimeline } from './groupTimeline';
import { animateLayout } from './layoutTransition';
import { previewPending } from './ledger';
import { personalSettlements, personalTransfers } from './personalBalances';
import type { Group, GroupTransaction } from './types';
import { Icon, IconButton, SectionHeading, useUI } from './ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBillSearchScroll } from './useBillSearchScroll';
import { useListAnchor } from './useListAnchor';
import { useScrollPagination } from './useScrollPagination';
import { useTransactionReveal } from './useTransactionReveal';

function transactionKey(row: GroupTransaction) {
  return row.kind === 'bill' ? `bill:${row.bill.id}` : `payment:${row.payment.id}`;
}

export { default as PaymentDetail } from './PaymentDetail';

export default function GroupScreen({
  revealRecord, revealRequest, session = null, bottomClearance = 120, categoryIcons, header, noticeVisibility,
  group: incoming, accepted: incomingAccepted, previewError: incomingPreviewError = '', revision = 0, liveRevision = 0, onUpdatesAvailable,
  pending, busy, selfId, pagingScope = incoming.id, active = true, iconsActive = active, online = true, onRefresh, refreshing = false,
  onVisibleBills, onPrefetchBill, onPrefetchPayment, onLoadBalanceGroup, onHistoryPage, onExpense, onPayment, onSettle,
}: Props) {
  const { palette, ui, motion } = useUI();
  // Explicit reads and safe live refreshes adopt the accepted page and preview together.
  // Unrelated background cache work still leaves the current reading window alone.
  const [shown, setShown] = useState({ group: incoming, accepted: incomingAccepted, previewError: incomingPreviewError });
  const [byAdded, setByAdded] = useState(false);
  const [snapshot, setSnapshot] = useState<Group | null>(null), [readError, setReadError] = useState(''), [retry, setRetry] = useState(0);
  const revealId = revealRequest ?? revealRecord;
  const [cancelledReveal, setCancelledReveal] = useState<string | undefined>(undefined);
  const locating = !!revealRecord && cancelledReveal !== revealId;
  const summary = shown.group;
  const complete = snapshot?.version === summary.version && snapshot?.id === summary.id ? snapshot : null;
  const partial = !summary.transactions || !!summary.history?.transactions?.next_cursor || !!summary.history?.transactions?.cursor;
  const needRevealSnapshot = locating && revealRecord && (summary.history?.transactions?.query ||
    summary.history?.bills?.query || !summary.transactions?.some(row => transactionKey(row) === revealRecord));
  const needSnapshot = summary.read_mode === 'summary' && ((byAdded && partial) || !!needRevealSnapshot);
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
    const ownSave = pending.some(command => !savedCommands.current.has(command.command_id) ||
      savedCommands.current.get(command.command_id) !== commandBodies.get(command.command_id));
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
  useEffect(() => {
    onUpdatesAvailable?.(incoming.version !== group.version || incomingPreviewError !== previewError);
  }, [incoming.version, group.version, incomingPreviewError, previewError, onUpdatesAvailable]);
  useEffect(() => () => opacity.stopAnimation(), [opacity]);
  const historyResource = group.transactions ? 'transactions' : 'bills';
  const [search, setSearch] = useState(revealRecord ? '' : group.history?.[historyResource]?.query ?? '');
  const [searching, setSearching] = useState(!revealRecord && !!group.history?.[historyResource]?.query);
  const historyWindow = group.history?.[historyResource];
  const transfers = personalTransfers(group, selfId);
  // Your own debts are already listed under Your balances; this only covers what others owe each other.
  const othersTransfers = group.is_direct ? [] : group.transfers.filter(({ sender, recipient }) => sender !== selfId && recipient !== selfId);
  const othersStillOwe = othersTransfers.length > 0 && transfers.length === 0;
  const settledConfirmed = pending.length === 0 && accepted.balances?.[selfId] === '0';
  const rows = React.useMemo<GroupTransaction[]>(() => {
    if (group.read_mode !== 'summary') return cachedTimeline(group, search, byAdded);
    if (byAdded && needSnapshot) return [];
    const page: GroupTransaction[] = group.transactions ?? group.expenses.map(bill => ({ kind: 'bill', date: bill.date, bill }));
    return byAdded && !needSnapshot ? orderTimeline(page, true) : page;
  }, [group, search, byAdded, needSnapshot]);
  const orderedTransfers = [...transfers].sort((a, b) => Number(b.sender === selfId) - Number(a.sender === selfId));
  const payments = personalSettlements(group, selfId);
  const searchable = rows.length >= 5 || !!(historyWindow?.next_cursor || historyWindow?.previous?.length || historyWindow?.query);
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
  const searchScroll = useBillSearchScroll(list, searching, viewport?.height, motion.enabled);
  const { bottom } = useSafeAreaInsets();
  const iosInsets = Platform.OS === 'ios' ? { bottom } : undefined;
  const { fontScale } = useWindowDimensions();
  const [headingWidth, setHeadingWidth] = useState(0);
  // At 1× the title needs 167px, sort 122px, search 44px, and each gap 4px.
  const compactSort = headingWidth / fontScale < (searchable || searching ? 341 : 293);
  const anchor = useListAnchor(list, group, active, false, `${group.id}|${historyWindow?.query || ''}`);
  const anchorRef = useRef(anchor); anchorRef.current = anchor;
  const targetIndex = locating && revealRecord ? rows.findIndex(row => transactionKey(row) === revealRecord) : -1;
  const reveal = useTransactionReveal(
    list, locating ? revealRecord : undefined, targetIndex, active && !!viewport && (!needSnapshot || !!complete), motion.enabled, revealId,
  );
  const revealRef = useRef(reveal); revealRef.current = reveal;
  const entries = useRef(new Map<string, ListEntry>()), entered = useRef(new Set<string>()), entryScope = useRef('');
  const [entryRevision, setEntryRevision] = useState(0);
  const scope = `${group.id}|${historyWindow?.query || ''}`;
  if (entryScope.current !== scope) { entryScope.current = scope; entries.current.clear(); entered.current.clear(); }
  // Initial/cache/filter/history rows stay still. Only new live records receive an entrance.
  for (const row of rows) {
    const key = transactionKey(row);
    if (!entries.current.has(key)) entries.current.set(key, { delay: 0, played: group !== liveEntryGroup.current });
  }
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
    if (date !== row.date) return created.toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: created.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  }
  const visibility = noticeVisibility ? { ...noticeVisibility, viewport, scrollEpoch } : undefined;
  return <Animated.View ref={frame} role="main" accessibilityLabel={group.name} style={{ flex: 1, opacity }}>
    <FlatList
      renderScrollComponent={props => <KeyboardScrollView {...props}
        refreshControl={props.refreshControl ?? (onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined)} />}
      // AppFrame and the in-flow header already put the list below the top safe area.
      ref={list} contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}
      contentInset={iosInsets} scrollIndicatorInsets={iosInsets} automaticallyAdjustsScrollIndicatorInsets={false}
      data={rows} extraData={entryRevision} nestedScrollEnabled scrollEventThrottle={100}
      onEndReached={paging.loadAhead} onEndReachedThreshold={1}
      onLayout={event => { frame.current?.measureInWindow((x, y, width, height) => setViewport({ x, y, width, height })); }}
      onScrollToIndexFailed={reveal.failed}
      onScrollBeginDrag={() => { reveal.cancel(); setCancelledReveal(revealId); anchor.dragging(); }}
      onScroll={event => { reveal.scrolled(); anchor.scrolled(event.nativeEvent.contentOffset.y); setScrollEpoch(value => value + 1); }}
      keyboardShouldPersistTaps="handled" onViewableItemsChanged={viewable.current} onRefresh={onRefresh} refreshing={refreshing}
      keyExtractor={transactionKey}
      contentContainerStyle={[pageContentStyle, { gap: 0, paddingBottom: bottomClearance, minHeight: searchScroll.minHeight }]}
      renderItem={({ item: row, index }) => {
        const key = transactionKey(row), highlighted = reveal.highlight === key;
        const rowProps = { first: index === 0, last: index === rows.length - 1, highlighted, addedDate: addedDate(row), group, selfId, busy };
        return <View style={highlighted && s.highlightedCell} ref={anchor.rowRef(key)} collapsable={false}>
          <StaggerItem lifted={highlighted} entry={entered.current.has(key) ? entries.current.get(key) : undefined}>
            {row.kind === 'payment'
              ? <PaymentRow {...rowProps} payment={row.payment} accepted={accepted} onPayment={onPayment} onPrefetchPayment={onPrefetchPayment} />
              : <BillTimelineRow {...rowProps} categoryIcons={categoryIcons} expense={row.bill} onExpense={onExpense}
                onPrefetchBill={onPrefetchBill} noticeVisibility={group === accepted ? visibility : undefined} />}
          </StaggerItem>
        </View>;
      }}
      ListHeaderComponent={<View style={s.content}>{header}
        <StatusSlot error={!!previewError} message={[
          previewError, group !== accepted ? 'Balances show a pending preview.' : '',
          group.archived ? 'Archived. Reopen in settings to make changes.' : '',
        ].filter(Boolean).join(' ')} />
        {!transfers.length && <EmptyState prominent={!othersStillOwe}
          message={othersStillOwe ? 'You’re settled up' : settledConfirmed ? '🎉 All settled' : 'All settled'} />}
        {!!transfers.length && <View style={s.balances}>
          <SectionHeading parentGap={balanceRow.gap}>Your balances</SectionHeading>
          {orderedTransfers.map(transfer => (
            <PersonalTransferRow key={`${transfer.sender}:${transfer.recipient}`}
              transfer={transfer} group={group} selfId={selfId} disabled={busy || !!group.archived || pending.length > 0} onSettle={onSettle}
              onExplain={(transfer, restoreFocus) =>
                setExplanation({ group, accepted, commands: pending, selfId, transfer, restoreFocus, load: onLoadBalanceGroup })} />
          ))}
        </View>}
        {othersTransfers.length > 0 && <GroupBalances key={group.id} group={group} transfers={othersTransfers} />}
        <View style={[s.logHeading, { marginTop: sectionSpacing.above - groupScreenGap - (disclosureLayout.minHeight - ui.section.lineHeight) / 2 }]}
          onLayout={event => setHeadingWidth(event.nativeEvent.layout.width)}>
          <SectionHeading spacing="none" numberOfLines={1} style={s.flex}>Bills and payments</SectionHeading>
          <GroupTimelineSort byAdded={byAdded} iconOnly={compactSort} onSelect={added => {
            reveal.cancel(); setCancelledReveal(revealId); setByAdded(added);
          }} />
          {(searchable || searching) &&
            <IconButton
              kind="text"
              icon={({ size }) => <Icon name="search" size={size} color={palette.muted} />}
              accessibilityLabel="Search bills"
              accessibilityState={{ expanded: searching }}
              onPress={() => { if (searching) void closeSearch(); else { animateLayout(motion.enabled); searchScroll.request(); setSearching(true); } }} />}
        </View>
        {searching && <BillSearch onLayout={searchScroll.onLayout} value={search} onChange={setSearch} onSearch={() => { void runSearch(search.trim()); }}
            onClose={() => { void closeSearch(); }} showSubmit={group.read_mode === 'summary'} busy={busy} autoFocus={searchScroll.autoFocus} />}
      </View>}
      ListEmptyComponent={needSnapshot && !complete ? undefined : <EmptyState style={s.empty} illustration={<Icon name="bill" size={32} />}
        message={historyWindow?.next_cursor ? 'No matching records on this page.'
          : historyWindow?.query || search.trim() ? 'No matching bills' : 'No bills or payments yet'} />}
      ListFooterComponent={<>
      {needSnapshot && !complete && (readError ? <ErrorState error={readError} onRetry={() => setRetry(value => value + 1)} />
        : <LoadingState spinner label="Loading group history" />)}
      {locating && revealRecord && targetIndex < 0 && (!needSnapshot || complete) &&
        <Text style={ui.caption}>This record is unavailable in the group history.</Text>}
        <PaginationFooter automatic paging={paging} />
        {group.read_mode === 'summary' && group.transactions === undefined && (!!payments.length || !!group.history?.settlements?.next_cursor) &&
        <DetailDialog icon="payment" title="Payment records">
          <LegacyPayments group={group} accepted={accepted} selfId={selfId} busy={busy} onPayment={onPayment}
            onPrefetchPayment={onPrefetchPayment} onPage={onHistoryPage} scope={pagingScope} enabled={active && online} />
        </DetailDialog>}
      </>} />
    <BalanceExplanation onOpenBill={onExpense} session={session} active={iconsActive} online={online} categoryIcons={categoryIcons} selection={explanation}
      currentKey={balanceKey(incoming, pending)} onClose={() => setExplanation(null)} />
  </Animated.View>;
}

const s = StyleSheet.create({
  highlightedCell: { zIndex: 1 },
  balances: { gap: balanceRow.gap },
  content: { gap: groupScreenGap },
  logHeading: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: disclosureLayout.minHeight },
  empty: { alignItems: 'center', paddingVertical: 20 },
  flex: { flex: 1, minWidth: 0 },
});
