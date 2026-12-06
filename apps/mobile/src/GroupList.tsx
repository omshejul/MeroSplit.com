import RowGroup from './RowGroup';
import ListRow from './ListRow';
import { EmptyState } from './UIStates';
import React from 'react';
import Mascot from './Mascot';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { position } from './GroupScreen';
import { groupDisplayName, selfParticipant } from './personalBalances';
import type { CachedGroup, Command } from './types';
import { Avatar, balanceColor, Icon, IconBadge, radii, SectionHeading, useUI } from './ui';

function GroupListRow({ row, waiting, userId, busy, onOpen }: { row: CachedGroup; waiting: Command[]; userId?: string; busy: boolean; onOpen: () => void }) {
  const { palette, ui } = useUI();
  const group = row.group, name = groupDisplayName(group, userId), me = userId ? selfParticipant(group, userId) : undefined;
  const attention = waiting.some(value => value.state !== 'pending');
  return <ListRow accessibilityRole="button" disabled={busy} style={[styles.row, { borderBottomColor: palette.line }]} onPress={onOpen}
    leading={group.is_direct ? <Avatar name={name} photo={group.participants.find(person => !person.removed && person.id !== me?.id)?.profile_photo} /> : group.group_photo && !group.quick_split ? <Avatar name={name} photo={group.group_photo} /> : <IconBadge name={group.quick_split ? "bill" : "groups"} size={24} />}
    trailing={<Icon name="next" size={18} color={palette.muted} />}>
      <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={name} style={ui.rowTitle}>{name}{group.archived ? ' · Archived' : ''}</Text>
      <Text style={[ui.rowSub, me && { color: balanceColor(group.balances[me.id] ?? '0', palette) }]}>{me ? group.simplify_debts === false && group.balances[me.id] === '0' && group.transfers.some(row => row.sender === me.id || row.recipient === me.id) ? 'Payments outstanding' : position('You', group.balances[me.id] ?? '0') : 'Pending sync'}</Text>
      {waiting.length > 0 && <Text style={{ fontSize: 13, color: palette.warning }}>{attention ? 'Needs review' : 'Pending sync'}</Text>}
  </ListRow>;
}
export default function GroupList({ groups, commands, userId, busy, direct, emptyLabel, emptyVerified = false, decorated = false, onOpen }: { groups: CachedGroup[]; commands: Command[]; userId?: string; busy: boolean; direct: boolean; emptyLabel?: string; emptyVerified?: boolean; decorated?: boolean; onOpen: (row: CachedGroup) => void }) {
  const { palette } = useUI();
  if (!groups.length) {
    const caption = <EmptyState message={emptyLabel ?? (direct ? 'No people yet' : 'No groups yet')} />;
    return decorated && !direct ? <Mascot size="empty" visible={emptyVerified && !busy && !commands.length}>{caption}</Mascot> : caption;
  }
  const list = (rows: CachedGroup[], label: string) => <RowGroup role="list" accessibilityLabel={label} style={[styles.list, { backgroundColor: palette.surface }]}>
    {rows.map(row => <View key={row.group.id} role="listitem"><GroupListRow row={row} waiting={commands.filter(value => value.group_id === row.group.id)} userId={userId} busy={busy} onOpen={() => onOpen(row)} /></View>)}
  </RowGroup>;
  const quickSplits = !direct ? groups.filter(row => row.group.quick_split) : [];
  if (!quickSplits.length) return list(groups, direct ? 'People' : 'Groups');
  const named = groups.filter(row => !row.group.quick_split);
  return <View style={{ gap: 12 }}>
    {named.length > 0 && list(named, 'Groups')}
    <SectionHeading level={2} style={{ marginTop: named.length ? 8 : 0 }}>Quick splits</SectionHeading>
    {list(quickSplits, 'Quick splits')}
  </View>;
}
const styles = StyleSheet.create({
  list: { borderRadius: radii.surface, paddingHorizontal: 12 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
});
