import { type Screen } from '../routes';
import React from 'react';
import ActivityScreen from '../ActivityScreen';
import ChatInbox from '../ChatInbox';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppActivity } from './useAppActivity';
import type { useAppRequests } from './useAppRequests';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'expired' | 'online'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'liveRevision' | 'categoryIcons' | 'setVisibleActivity'>
  & Pick<ReturnType<typeof useAppAccountState>, 'ownerRef' | 'owner' | 'activeSessionRef' | 'foreground' | 'activity' | 'activityError'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppActivity>, 'chatInboxEmptyChanged' | 'openActivityTarget' | 'refreshActivity'>
  & Pick<ReturnType<typeof useAppRequests>, 'pullToRefresh'>
  & {
  screen: Screen;
  tab: string;
  homeBottomPadding: number;
  homeContext: React.JSX.Element | null;
  paymentReturns: React.JSX.Element | undefined;
  focused: boolean;
  busy: boolean;
  activityEmptyVerified: boolean;
  browseScope: string;
};

export function renderAppActivity({
  screen, tab, session, liveRevision, categoryIcons, homeBottomPadding, ownerRef, owner, activeSessionRef, setVisibleActivity, homeContext,
  paymentReturns, focused, foreground, authHeld, expired, online, busy, chatInboxEmptyChanged, openActivityTarget, activityEmptyVerified, activity,
  activityError, browseScope, pullToRefresh, refreshActivity,
}: Inputs) {
  const activityView = screen === 'home' && tab === 'Activity' && session ? <ActivityScreen
    liveRevision={liveRevision} categoryIcons={categoryIcons} bottomClearance={homeBottomPadding} onVisibleExpenses={refs => {
      if (ownerRef.current === owner && activeSessionRef.current?.token === session.token) {
        setVisibleActivity({ scope: `${owner}|${session.token}`, refs });
      }
    }} header={homeContext} footer={<>{paymentReturns}<ChatInbox key={owner} session={session}
      active={focused && foreground && !authHeld && !expired && online} busy={busy}
      onEmptyChange={empty => chatInboxEmptyChanged(session, empty)}
      onOpen={(groupId, expenseId) => { void openActivityTarget({ kind: 'bill', groupId, expenseId }, true).catch(() => {}); }}
    /></>} emptyVerified={activityEmptyVerified} showEmpty={activityEmptyVerified} items={activity?.items ?? []} busy={busy}
    error={activityError} hasMore={!!activity?.next_cursor} cursor={activity?.next_cursor} pagingScope={browseScope}
    active={focused && foreground && !authHeld && !expired} online={online} onRefresh={pullToRefresh}
    onLoadMore={signal => refreshActivity(true, signal)} onOpen={target => { void openActivityTarget(target).catch(() => {}); }} /> : null;
  return activityView;
}
