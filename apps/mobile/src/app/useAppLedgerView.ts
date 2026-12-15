import { isGroupDirectory } from '../routes';
import { hasOpenDialogs } from '../KeyboardDialog';
import { useLiveLedger } from '../useLiveLedger';
import { Platform } from 'react-native';
import { previewPending } from '../ledger';
import type { Session } from '../types';
import { useExpenseIcons } from '../useExpenseIcons';
import { type ExpenseIconRef } from '../categoryIcons';
import { useExpenseNotices } from '../useExpenseNotices';
import { useEffect, useRef, useState } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'groupId' | 'groups' | 'session' | 'screen' | 'tab' | 'expired' | 'online' | 'commands' | 'expenseId' | 'ready' | 'settlementId'
  | 'syncing' | 'setExpired'
>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'owner' | 'foreground' | 'groupVersions' | 'activityOwner' | 'activity' | 'returns' | 'returnAttemptId' | 'newPersonInvite'
  | 'setNewPersonInvite' | 'setNewPersonInviteError' | 'activeSessionRef' | 'lock' | 'suppressPush'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'authHeldRef' | 'authPending'>
  & Pick<ReturnType<typeof useAppFeedback>, 'reading'>
  & {
  syncAccount: (active: Session, groupIds?: string[]) => Promise<void>;
};

export function useAppLedgerView({
  groupId, groups, owner, session, screen, tab, foreground, expired, authHeld, online, groupVersions, commands, expenseId, activityOwner, activity,
  ready, returns, returnAttemptId, settlementId, newPersonInvite, setNewPersonInvite, setNewPersonInviteError, authHeldRef, activeSessionRef,
  syncAccount, authPending, lock, reading, syncing, setExpired, suppressPush,
}: Inputs) {
  const activeGroupRef = useRef(groupId); activeGroupRef.current = groupId;
  const selected = groups.find(row => row.group.id === groupId) ?? null;
  const browseScope = `${owner}|${session?.token}|${screen}|${tab}|${groupId}|${foreground}|${expired}|${authHeld}|${online}|${groupVersions.current}|${
    selected?.group.version}|${selected?.group.history?.transactions?.query ?? selected?.group.history?.bills?.query ?? ''}`;
  const browseCurrent = useRef(browseScope); browseCurrent.current = browseScope;
  const [ledgerRevision, setLedgerRevision] = useState(0), [liveRevision, setLiveRevision] = useState(0), [ledgerUpdates, setLedgerUpdates] = useState(false);
  useEffect(() => { setLedgerUpdates(false); }, [owner, groupId]);
  const [visibleBills, setVisibleBills] = useState<{ scope: string; ids: string[] }>({ scope: '', ids: [] });
  const [visibleActivity, setVisibleActivity] = useState<{ scope: string; refs: ExpenseIconRef[] }>({ scope: '', refs: [] });
  const pending = commands.filter(command => command.group_id === groupId);
  const selfId = selected?.group.participants.find(person => session && !person.removed && String(person.user_id) === session.userId)?.id ?? '';
  let preview = selected?.group ?? null, previewError = '';
  if (preview && pending.length) { try { preview = previewPending(preview, pending); } catch (error) { previewError = error instanceof Error ? error.message
    : 'Sync to review saved changes.'; } }
  const expense = preview?.expenses.find(value => value.id === expenseId) ?? (preview?.focused_expense?.id === expenseId ? preview.focused_expense : undefined);
  const accepted = selected?.group;
  const iconRefs: ExpenseIconRef[] = [];
  if (screen === 'group' && accepted && !accepted.hidden && !pending.length && visibleBills.scope === `${owner}|${groupId}`) {
    for (const id of visibleBills.ids.slice(0, 20)) {
      const bill = accepted.transactions?.find(row => row.kind === 'bill' && row.bill.id === id);
      const value = accepted.expenses.find(value => value.id === id) ?? (bill?.kind === 'bill' ? bill.bill : undefined);
      if (value && !value.deleted) iconRefs.push({ ...value, groupId: accepted.id, title: value.description });
    }
  } else if (['expenseDetail', 'expenseIcon'].includes(screen) && accepted && !accepted.hidden && !pending.length) {
    const value = accepted.expenses.find(value => value.id === expenseId) ?? (accepted.focused_expense?.id === expenseId ? accepted.focused_expense
      : undefined);
    if (value && !value.deleted) iconRefs.push({ ...value, groupId: accepted.id, title: value.description });
  } else if (screen === 'home' && tab === 'Activity' && activityOwner.current === owner && visibleActivity.scope === `${owner}|${session?.token}`) {
    // Resolve visible IDs against the current accepted feed, never a prior callback's title or mode.
    for (const ref of visibleActivity.refs.slice(0, 20)) {
      const row = activity?.items.find(row => row.bill?.id === ref.id && row.group.id === ref.groupId);
      if (row?.bill && !row.bill.deleted) iconRefs.push({ ...row.bill, groupId: row.group.id, title: row.bill.description });
    }
  }
  const categoryIcons = useExpenseIcons(session, iconRefs, ready && foreground && !expired && !authHeld, online);
  const returnPayment = returns.find(value => value.groupId === groupId && value.attemptId === returnAttemptId) ?? null;
  const settlement = preview?.settlements.find(value => value.id === settlementId) ?? (preview?.focused_settlement?.id === settlementId
    ? preview.focused_settlement : undefined);
  const inviteGroup = groups.find(row => row.group.id === newPersonInvite?.groupId)?.group;
  const invitePerson = inviteGroup?.participants.find(person => person.id === newPersonInvite?.personId);
  const showNewPersonInvite = !!newPersonInvite && newPersonInvite.owner === owner && !!inviteGroup && inviteGroup.version > 0 && !!invitePerson
    && !invitePerson.user_id && !commands.some(value => value.group_id === inviteGroup.id && value.path === '/groups');
  useEffect(() => {
    if (newPersonInvite && (newPersonInvite.owner !== owner || invitePerson?.user_id)) { setNewPersonInvite(null); setNewPersonInviteError(''); }
  }, [owner, newPersonInvite, invitePerson?.user_id]);
  const notices = useExpenseNotices(session, { enabled: ready && foreground && online && !expired && !authHeld, scope: `${screen}|${groupId}`,
    visibleExpenseIds: screen === 'group' ? visibleBills.scope === `${owner}|${groupId}` ? visibleBills.ids : [] : screen === 'expenseDetail'
    && expense ? [expense.id] : [],
    onRefresh: async ids => { if (authHeldRef.current || !session || activeSessionRef.current?.token !== session.token) return; await syncAccount(session,
      ids); } });
  useLiveLedger(session, {
    enabled: ready && foreground && !expired && !authHeld && !authPending && (Platform.OS !== 'web' || navigator.onLine !== false),
    heads: groups.filter(row => row.kind === 'shared' && !(row.group.version === 0 && commands.some(command => command.group_id === row.group.id
      && command.method === 'POST' && command.path === '/groups'))).map(({ group }) => ({ id: group.id, version: group.version, hidden: !!group.hidden })),
    safe: () => !lock.current && !reading && !syncing && !hasOpenDialogs()
      && (isGroupDirectory(screen) || ['home', 'group', 'expenseDetail', 'paymentDetail'].includes(screen)),
    onRefresh: async ids => {
      const active = activeSessionRef.current;
      if (active && !authHeldRef.current) await syncAccount(active, ids);
    },
    onExpired: () => setExpired(true),
  });
  suppressPush.current = notices.shouldSuppress;
  return {
    activeGroupRef, selected, browseCurrent, ledgerRevision, setLedgerRevision, liveRevision, setLiveRevision, ledgerUpdates, setLedgerUpdates,
    visibleBills, setVisibleBills, setVisibleActivity, pending, selfId, expense, categoryIcons, returnPayment, settlement, invitePerson,
    showNewPersonInvite, notices,
  };
}
