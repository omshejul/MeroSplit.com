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
import { cardLayout, cardTileRadius } from './theme';


function GroupListRow({
  row,
  waiting,
  userId,
  busy,
  onOpen,
}: {
  row: CachedGroup;
  waiting: Command[];
  userId?: string;
  busy: boolean;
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
    <>
      {group.is_direct ? (
        <PersonRow {...props} name={name} titleContent={title} photo={counterpart?.profile_photo} style={styles.row}>
          {body}
        </PersonRow>
      ) : (
        <ListRow
          {...props}
          style={styles.row}
          leading={
            group.group_photo && !group.quick_split ? (
              <Avatar name={name} photo={group.group_photo} size={cardLayout.leadingSize} radius={cardTileRadius} />
            ) : (
              <IconBadge name={group.quick_split ? 'bill' : 'groups'} size={24} diameter={cardLayout.leadingSize} radius={cardTileRadius} />
            )
          }
        >
          {title}
          {body}
        </ListRow>
      )}
    </>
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
  // The home scroll view anchors to its direct children. Joined card cells keep each row independently keyed.
  const list = (rows: CachedGroup[]) =>
    rows.map((row, index) => (
      <Card key={row.group.id} segment={{ first: index === 0, last: index === rows.length - 1 }}>
        <GroupListRow
          row={row}
          waiting={commands.filter(value => value.group_id === row.group.id)}
          userId={userId}
          busy={busy}
          onOpen={() => onOpen(row)}
        />
      </Card>
    ));
  const quickSplits = direct ? [] : groups.filter((row) => row.group.quick_split);
  if (!quickSplits.length) return list(groups);
  const named = groups.filter((row) => !row.group.quick_split);
  return [
    ...list(named),
    <SectionHeading key="quick-splits-heading">
      Quick splits
    </SectionHeading>,
    ...list(quickSplits),
  ];
}

const styles = StyleSheet.create({
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1 },
  row: { minHeight: standardRowHeight },
});
