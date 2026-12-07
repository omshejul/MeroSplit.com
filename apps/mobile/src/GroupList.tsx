import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { Card } from './Card';
import { StatusChip } from './StatusChip';
import ListRow, { standardRowHeight } from './ListRow';
import Mascot from './Mascot';
import PersonRow from './PersonRow';
import { formatMoney } from './accounting';
import { groupDisplayName, selfParticipant } from './personalBalances';
import type { CachedGroup, Command } from './types';
import { Avatar, balanceColor, Icon, IconBadge, SectionHeading, useUI } from './ui';
import { EmptyState } from './UIStates';
import { concentricRadius, radii } from './theme';

const innerRadius = concentricRadius(radii.surface, 12);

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
  const group = row.group;
  const name = groupDisplayName(group, userId);
  const me = userId ? selfParticipant(group, userId) : undefined;
  const balance = me ? (group.balances[me.id] ?? '0') : '0';
  const outstanding =
    me &&
    group.simplify_debts === false &&
    balance === '0' &&
    group.transfers.some((transfer) => transfer.sender === me.id || transfer.recipient === me.id);
  const status = !me ? 'Pending sync' : outstanding ? 'Payments outstanding' : balancePosition(balance);
  const queued = waiting.some((command) => command.state !== 'pending') ? 'Needs review' : 'Pending sync';
  const trailing = <Icon name="next" size={18} color={palette.muted} />;
  const body = (
    <Text numberOfLines={1} style={[ui.rowSub, me && { color: balanceColor(balance, palette) }]}>
      {status}
    </Text>
  );
  const props = { accessibilityRole: 'button' as const, disabled: busy, onPress: onOpen, trailing };
  const counterpart = group.participants.find((person) => !person.removed && person.id !== me?.id);
  const title = (
    <View style={styles.titleLine}>
      <Text numberOfLines={1} style={[ui.rowTitle, styles.name]}>{name}</Text>
      {group.archived && <StatusChip label="Archived" />}
      {me && waiting.length > 0 && <StatusChip label={queued} />}
    </View>
  );
  return (
    <Card segment={{ first, last }}>
      {group.is_direct ? (
        <PersonRow {...props} name={name} titleContent={title} photo={counterpart?.profile_photo} avatarRadius={innerRadius} style={styles.row}>
          {body}
        </PersonRow>
      ) : (
        <ListRow
          {...props}
          style={styles.row}
          leading={
            group.group_photo && !group.quick_split ? (
              <Avatar name={name} photo={group.group_photo} size={40} radius={innerRadius} />
            ) : (
              <IconBadge name={group.quick_split ? 'bill' : 'groups'} size={24} diameter={40} radius={innerRadius} />
            )
          }
        >
          {title}
          {body}
        </ListRow>
      )}
    </Card>
  );
}

function balancePosition(balance: string) {
  const value = BigInt(balance);
  if (value > 0n) return `You are owed ${formatMoney(balance)}`;
  if (value < 0n) return `You owe ${formatMoney((-value).toString())}`;
  return 'You are settled up';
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
    <SectionHeading key="quick-splits-heading" style={[styles.heading, named.length > 0 && styles.separated]}>
      Quick splits
    </SectionHeading>,
    ...list(quickSplits),
  ];
}

const styles = StyleSheet.create({
  heading: { marginBottom: 12 },
  separated: { marginTop: 12 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1 },
  row: { paddingHorizontal: 0, minHeight: standardRowHeight },
});
