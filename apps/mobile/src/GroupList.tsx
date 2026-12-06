import ListRow, { standardRowHeight } from './ListRow';
import { EmptyState } from './UIStates';
import React from 'react';
import PersonRow from './PersonRow';
import { Chip } from './Chip';
import Mascot from './Mascot';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { position } from './GroupScreen';
import { groupDisplayName, selfParticipant } from './personalBalances';
import type { CachedGroup, Command } from './types';
import { Avatar, balanceColor, Icon, IconBadge, radii, SectionHeading, useUI } from './ui';

function GroupListRow({
  row,
  waiting,
  userId,
  busy,
  first,
  last,
  onOpen,
}: {
  row: CachedGroup;
  waiting: Command[];
  userId?: string;
  busy: boolean;
  first: boolean;
  last: boolean;
  onOpen: () => void;
}) {
  const { palette, ui } = useUI();
  const group = row.group,
    name = groupDisplayName(group, userId),
    me = userId ? selfParticipant(group, userId) : undefined;
  const attention = waiting.some((value) => value.state !== 'pending');
  const title = `${name}${group.archived ? ' · Archived' : ''}`;
  const balance = me ? (group.balances[me.id] ?? '0') : '0';
  const hasOutstanding =
    me &&
    group.simplify_debts === false &&
    balance === '0' &&
    group.transfers.some((row) => row.sender === me.id || row.recipient === me.id);
  const subtitle = me ? (hasOutstanding ? 'Payments outstanding' : position('You', balance)) : 'Pending sync';
  const photo = group.participants.find((person) => !person.removed && person.id !== me?.id)?.profile_photo;
  const trailing = <Icon name="next" size={18} color={palette.muted} />;
  return (
    <View style={[styles.surface, first && styles.first, last && styles.last, { backgroundColor: palette.surface }]}>
      {group.is_direct ? (
        <PersonRow
          name={name}
          title={title}
          photo={photo}
          accessibilityLabel={`${title}, ${subtitle}`}
          trailing={trailing}
          disabled={busy}
          onPress={onOpen}
          divider={!last}
        >
          {me && (
            <Text numberOfLines={1} style={[ui.rowSub, { color: balanceColor(balance, palette) }]}>
              {subtitle}
            </Text>
          )}
          {(!me || waiting.length > 0) && (
            <Chip singleLine label={attention ? 'Needs review' : 'Pending sync'} style={styles.status} />
          )}
        </PersonRow>
      ) : (
        <ListRow
          accessibilityRole="button"
          divider={!last}
          disabled={busy}
          style={styles.row}
          onPress={onOpen}
          leading={
            group.group_photo && !group.quick_split ? (
              <Avatar name={name} photo={group.group_photo} />
            ) : (
              <IconBadge name={group.quick_split ? 'bill' : 'groups'} size={24} />
            )
          }
          trailing={trailing}
        >
          <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={title} style={ui.rowTitle}>
            {title}
          </Text>
          <Text numberOfLines={1} style={[ui.rowSub, me && { color: balanceColor(balance, palette) }]}>
            {subtitle}
            {me && waiting.length > 0 && (
              <Text style={{ color: palette.warning }}>{attention ? ' · Needs review' : ' · Pending sync'}</Text>
            )}
          </Text>
        </ListRow>
      )}
    </View>
  );
}
export default function GroupList({
  groups,
  commands,
  userId,
  busy,
  direct,
  emptyLabel,
  emptyVerified = false,
  decorated = false,
  onOpen,
}: {
  groups: CachedGroup[];
  commands: Command[];
  userId?: string;
  busy: boolean;
  direct: boolean;
  emptyLabel?: string;
  emptyVerified?: boolean;
  decorated?: boolean;
  onOpen: (row: CachedGroup) => void;
}) {
  if (!groups.length) {
    const caption = <EmptyState message={emptyLabel ?? (direct ? 'No people yet' : 'No groups yet')} />;
    return decorated && !direct ? (
      <Mascot size="empty" visible={emptyVerified && !busy && !commands.length}>
        {caption}
      </Mascot>
    ) : (
      caption
    );
  }
  // Return keyed rows directly so the parent ScrollView can keep a visible row anchored.
  const list = (rows: CachedGroup[]) =>
    rows.map((row, index) => (
      <GroupListRow
        key={row.group.id}
        row={row}
        waiting={commands.filter((value) => value.group_id === row.group.id)}
        userId={userId}
        busy={busy}
        first={index === 0}
        last={index === rows.length - 1}
        onOpen={() => onOpen(row)}
      />
    ));
  const quickSplits = direct ? [] : groups.filter((row) => row.group.quick_split);
  if (!quickSplits.length) return list(groups);
  const named = groups.filter((row) => !row.group.quick_split);
  return [
    ...list(named),
    <SectionHeading key="quick-splits-heading" level={2} style={[styles.heading, named.length > 0 && { marginTop: 12 }]}>
      Quick splits
    </SectionHeading>,
    ...list(quickSplits),
  ];
}
const styles = StyleSheet.create({
  status: { alignSelf: 'flex-start' },
  surface: { paddingHorizontal: 12 },
  first: { borderTopLeftRadius: radii.surface, borderTopRightRadius: radii.surface },
  last: { borderBottomLeftRadius: radii.surface, borderBottomRightRadius: radii.surface },
  heading: { marginBottom: 12 },
  row: {
    minHeight: standardRowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
