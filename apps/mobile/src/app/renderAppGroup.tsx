import { personalTransfers } from '../personalBalances';
import { type AppRoute, type Screen } from '../routes';
import React from 'react';
import { prefetchRead } from '../api';
import GroupScreen from '../GroupScreen';
import EditableName from '../EditableName';
import type { CachedGroup, Command, Group } from '../types';
import type { WindowFrame } from '../expenseNotices';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppGroupMutations } from './useAppGroupMutations';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppRequests } from './useAppRequests';
import type { createAppHistory } from './createAppHistory';
import type { useAppInteractions } from './useAppInteractions';
import type { ExpenseNotice } from '../expenseNotices';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'expired' | 'expenseClearance' | 'online' | 'setTransfer'>
  & Pick<ReturnType<typeof useAppAccountState>, 'foreground' | 'owner' | 'ownerRef' | 'setReturnAttemptId' | 'confirm'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppLedgerView>,
  | 'categoryIcons' | 'ledgerRevision' | 'liveRevision' | 'setLedgerUpdates' | 'activeGroupRef' | 'setVisibleBills'
>
  & Pick<ReturnType<typeof useAppGroupMutations>, 'groupAction' | 'reversePayment'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'loadBalanceGroup' | 'openBill' | 'openPayment'>
  & Pick<ReturnType<typeof useAppRequests>, 'pullToRefresh'>
  & Pick<ReturnType<typeof createAppHistory>, 'historyPage'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & {
  screen: Screen;
  selected: CachedGroup | null;
  preview: Group | null;
  route: AppRoute;
  selfId: string;
  busy: boolean;
  previewError: string;
  noticeVisibility: { notices: ExpenseNotice[]; enabled: boolean; viewport: WindowFrame | null; scrollEpoch: number; onVisible: (groupId: string,
    expenseId: string, version: number, stillVisible: () => boolean) => void; };
  groupId: string | null;
  pending: Command[];
  browseScope: string;
  focused: boolean;
};

export function renderAppGroup({
  screen, selected, preview, route, session, foreground, expired, authHeld, expenseClearance, categoryIcons, selfId, busy, groupAction,
  previewError, noticeVisibility, owner, groupId, ledgerRevision, liveRevision, setLedgerUpdates, pending, loadBalanceGroup, browseScope, focused,
  online, pullToRefresh, ownerRef, activeGroupRef, setVisibleBills, historyPage, openBill, openPayment, setReturnAttemptId, setTransfer, navigate,
  confirm, reversePayment,
}: Inputs) {
  const groupView = screen === 'group' && selected && preview ? <GroupScreen revealRecord={route.params?.revealRecord}
      revealRequest={route.params?.revealRequest}
    session={session} iconsActive={foreground && !expired && !authHeld} bottomClearance={expenseClearance} categoryIcons={categoryIcons}
    header={<>{preview.quick_split && !preview.archived && !!selfId && <EditableName
    name={preview.name} title="Name group" label="Name group" buttonTitle="Name group" path="/name"
    version={selected.group.version} busy={busy} editable onAction={groupAction} />}</>} previewError={previewError} noticeVisibility={noticeVisibility}
      key={`${owner}|${groupId}`} group={preview} accepted={selected.group} revision={ledgerRevision} liveRevision={liveRevision}
      onUpdatesAvailable={setLedgerUpdates} pending={pending} busy={busy} selfId={selfId} onLoadBalanceGroup={loadBalanceGroup} pagingScope={browseScope}
      active={focused && foreground && !expired && !authHeld} online={online} onRefresh={pullToRefresh} refreshing={false}
      onPrefetchPayment={payment => { if (session && selected && !pending.length
      && !selected.group.settlements.some(value => value.id === payment.id)) void prefetchRead(session, `/groups/${selected.group.id}/settlements/${
      encodeURIComponent(payment.id)}?version=${selected.group.version}`); }}
      onPrefetchBill={bill => { if (session && selected && !pending.length
      && !selected.group.expenses.some(value => value.id === bill.id)) void prefetchRead(session,
      `/groups/${selected.group.id}/expenses/${encodeURIComponent(bill.id)}?version=${selected.group.version}`); }}
      onVisibleBills={ids => { if (ownerRef.current === owner && activeGroupRef.current === groupId) setVisibleBills({ scope: `${owner}|${groupId}`,
      ids }); }} onHistoryPage={(resource, direction, query, signal, target) => historyPage(resource, direction, query, target, signal)}
      onExpense={value => { void openBill(value).catch(() => {}); }} onPayment={value => { void openPayment(value.id).catch(() => {}); }}
      onSettle={value => { setReturnAttemptId(null); setTransfer(value ? personalTransfers(preview, selfId).find(row => row.sender === value.sender
      && row.recipient === value.recipient) : undefined); navigate('settle'); }}
      onReverse={value => confirm('Reverse payment record?', 'This removes the payment from the group’s balances.', () => reversePayment(value),
      'Reverse payment')} /> : null;
  return groupView;
}
