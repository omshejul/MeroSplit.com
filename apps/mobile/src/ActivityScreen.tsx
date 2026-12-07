import StaggerItem, { type ListEntry } from './StaggerItem';
import { EmptyState, ErrorState } from './UIStates';
import { StatusChip } from './StatusChip';
import DateHeader from './DateHeader';
import { cardLayout, cardTileRadius } from './theme';
import PaginationFooter from './PaginationFooter';
import ListRow from './ListRow';
import { categoryIcon, categoryMeaning, expenseCategory } from './categoryIcons';
import type { ExpenseIcons, ExpenseIconRef } from './categoryIcons';
import React, { useRef } from 'react';
import Mascot from './Mascot';
import { useListAnchor } from './useListAnchor';
import { useScrollPagination } from './useScrollPagination';
import { pageContentStyle } from './AppNavigation';
import { FlatList, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { formatMoney } from './accounting';
import { activityDay, activityPresentation, activityTime } from './activityPresentation';
import type { ActivityItem, ActivityTarget } from './types';
import { AmountText, balanceColor, Icon, IconBadge, useUI } from './ui';


type Props = {
  categoryIcons?: ExpenseIcons;
  onVisibleExpenses?: (refs: ExpenseIconRef[]) => void;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  bottomClearance?: number;
  items: ActivityItem[];
  busy: boolean;
  emptyVerified?: boolean;
  showEmpty?: boolean;
  error?: string | null;
  hasMore?: boolean;
  liveRevision?: number;
  cursor?: string | null;
  pagingScope?: string;
  active?: boolean;
  online?: boolean;
  onRefresh: () => void;
  onLoadMore?: (signal?: AbortSignal) => Promise<boolean>;
  onOpen: (target: ActivityTarget) => void;
};

/** This is an event feed. Only canonical bill content in its destination can mark a bill seen. */
export default function ActivityScreen({
  categoryIcons = {},
  onVisibleExpenses,
  header,
  footer,
  bottomClearance = 0,
  items,
  busy,
  error,
  hasMore,
  cursor,
  pagingScope = 'activity',
  liveRevision = 0,
  active = true,
  online = true,
  emptyVerified = false,
  showEmpty = true,
  onRefresh,
  onLoadMore,
  onOpen,
}: Props) {
  const list = useRef<FlatList<ActivityItem>>(null);
  const anchor = useListAnchor(list, items, active, false);
  const arrivals = useRef({ revision: liveRevision, entries: new Map<string, ListEntry>() });
  const live = arrivals.current.revision !== liveRevision;
  items.forEach((item, index) => {
    if (!arrivals.current.entries.has(item.id)) arrivals.current.entries.set(item.id, { delay: Math.min(index, 5) * 30, played: !live });
  });
  arrivals.current.revision = liveRevision;
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const visible = useRef(onVisibleExpenses);
  visible.current = onVisibleExpenses;
  const viewable = useRef(({ viewableItems }: { viewableItems: { isViewable: boolean; item: ActivityItem }[] }) => {
    anchorRef.current.viewable(viewableItems.filter((row) => row.isViewable).map((row) => row.item.id));
    visible.current?.(
      viewableItems
        .filter((row) => row.isViewable && row.item.bill && !row.item.bill.deleted)
        .map(({ item }) => ({ ...item.bill!, id: item.bill!.id, title: item.bill!.description, groupId: item.group.id })),
    );
  });
  const paging = useScrollPagination({
    scope: pagingScope,
    cursor,
    enabled: active && online && !busy && !error,
    load: (signal) => onLoadMore?.(signal) ?? Promise.resolve(false),
  });
  return (
    <FlatList
      onViewableItemsChanged={viewable.current}
      ref={list}
      data={items}
      keyExtractor={(item) => item.id}
      onScroll={(event) => anchor.scrolled(event.nativeEvent.contentOffset.y)}
      onScrollBeginDrag={anchor.dragging}
      scrollEventThrottle={100}
      onEndReachedThreshold={0.3}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[pageContentStyle, s.listContent, bottomClearance > 0 && { paddingBottom: bottomClearance }]}
      onRefresh={onRefresh}
      refreshing={false}
      ListHeaderComponent={<>{header}</>}
      ListEmptyComponent={
        showEmpty && !hasMore && !error ? (
          <EmptyState message="No activity yet" illustration={<Mascot size="empty" visible={emptyVerified && !busy} />} style={s.empty} />
        ) : undefined
      }
      renderItem={({ item, index }) => {
        const day = activityDay(item.created_at);
        const first = index === 0 || activityDay(items[index - 1].created_at) !== day;
        const last = index === items.length - 1 || activityDay(items[index + 1].created_at) !== day;
        return (
          <View ref={anchor.rowRef(item.id)} collapsable={false}>
            {first && <DateHeader>{day}</DateHeader>}
            <StaggerItem entry={arrivals.current.entries.get(item.id)}>
              <ActivityRow categoryIcons={categoryIcons} item={item} busy={busy} onOpen={onOpen} divider={!last} />
            </StaggerItem>
          </View>
        );
      }}
      ListFooterComponent={
        <>
          {error && <ErrorState error={error} retryLabel="Try again" disabled={busy} onRetry={onRefresh} style={s.message} />}
          {footer}
          <PaginationFooter paging={paging} error="Could not load earlier activity." style={s.message} />
        </>
      }
    />
  );
}

function ActivityRow({
  categoryIcons = {},
  item,
  busy,
  onOpen,
  divider,
}: {
  categoryIcons?: ExpenseIcons;
  item: ActivityItem;
  busy: boolean;
  divider: boolean;
  onOpen: Props['onOpen'];
}) {
  const { ui, palette } = useUI();
  const category =
    item.bill && !item.bill.deleted && !['bill_reversed', 'bill_deleted'].includes(item.kind)
      ? expenseCategory({ ...item.bill, id: item.bill.id, title: item.bill.description, groupId: item.group.id }, categoryIcons)
      : null;
  const meaning = categoryMeaning(category);
  const row = activityPresentation(item),
    day = activityDay(item.created_at);
  const reversed = item.kind === 'payment_recorded' && item.payment?.reversed;
  const label = [
    row.title,
    meaning,
    row.amount && formatMoney(row.amount),
    item.group.name,
    day,
    activityTime(item.created_at),
    reversed && 'Record later reversed',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <ListRow
      flat
      divider={divider}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={() => onOpen(row.target)}
      leading={
        <IconBadge
          name={
            item.bill && !item.bill.deleted && !['bill_reversed', 'bill_deleted'].includes(item.kind) ? categoryIcon(category) : row.icon
          }
          size={21}
          diameter={cardLayout.leadingSize}
          radius={cardTileRadius}
        />
      }
      trailing={
        <View style={s.trailing}>
          {row.amount && (
            <AmountText
              amount={row.amount}
              style={{ color: row.cashflow === '0' ? palette.text : balanceColor(row.cashflow, palette) }}
            />
          )}
          <Icon name="next" size={16} color={palette.muted} />
        </View>
      }
    >
      <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowTitle}>
        {row.title}
      </Text>
      <View style={s.subtitle}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={[ui.rowSub, s.subtitleText]}>
          {item.group.name} · {activityTime(item.created_at)}
        </Text>
        {reversed && <StatusChip label="Record later reversed" />}
      </View>
    </ListRow>
  );
}

const s = StyleSheet.create({
  listContent: { gap: 0 },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: cardLayout.rowGap },
  subtitleText: { flex: 1, minWidth: 0 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  message: { gap: 10, paddingVertical: 12 },
});
