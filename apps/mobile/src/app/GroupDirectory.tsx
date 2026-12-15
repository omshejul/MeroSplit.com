import React from 'react';
import GroupList from '../GroupList';
import HomeCreateButton from '../HomeCreateButton';
import HomeListActions from '../HomeListActions';
import { groupListRows } from '../groupListRows';
import { visiblePeopleSummary } from '../personalBalances';
import type { Screen } from '../routes';
import type { CachedGroup, Command } from '../types';
import { cardLayout } from '../theme';

type Props = {
  screen: Screen;
  tab: string;
  direct: boolean;
  groups: CachedGroup[];
  commands: Command[];
  userId?: string;
  busy: boolean;
  verified: boolean;
  onOpenGroup: (row: CachedGroup) => void;
  navigate: (screen: Screen) => void;
  review?: () => void;
  payment?: () => void;
};

export default function GroupDirectory({ screen, tab, direct, groups, commands, userId, busy, verified, onOpenGroup, navigate, review, payment }: Props) {
  const hiddenGroups = groups.filter(row => row.group.hidden);
  const pending = new Set(commands.map(command => command.group_id));
  const listed = groups.filter(({ group }) => !group.hidden || pending.has(group.id) || !!userId
    && group.participants.some(person => !person.removed && String(person.user_id) === userId && BigInt(group.balances[person.id] ?? '0') !== 0n));
  const archivedGroups = groupListRows(listed, true);
  const visible = screen === 'removedGroups' ? hiddenGroups
    : screen === 'archivedGroups' ? archivedGroups
    : direct ? listed.filter(({ group }) => !!userId && visiblePeopleSummary(group, userId, pending.has(group.id)))
    : groupListRows(listed);
  const emptyLabel = screen === 'removedGroups' ? 'No removed groups' : screen === 'archivedGroups' ? 'No archived groups'
    : !direct && archivedGroups.length ? 'No active groups' : undefined;
  const decorated = screen === 'home' && !archivedGroups.length && !hiddenGroups.length;
  const showCreate = screen === 'home' && (direct || tab === 'Groups');
  return <>
    <GroupList emptyLabel={emptyLabel} emptyVerified={decorated && verified} decorated={decorated} groups={visible}
      commands={commands} userId={userId} busy={busy} direct={direct} onOpen={onOpenGroup} />
    {showCreate && <HomeCreateButton direct={direct} disabled={busy} style={{ marginTop: cardLayout.rowGap }} onPress={() => navigate('create')} />}
    <HomeListActions disabled={busy} review={review} payment={payment}
      archived={showCreate && !direct && archivedGroups.length ? () => navigate('archivedGroups') : undefined}
      hidden={showCreate && !direct && hiddenGroups.length ? () => navigate('removedGroups') : undefined} />
  </>;
}
