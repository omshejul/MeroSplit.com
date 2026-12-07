import { quickSplitRouteId } from '../routes';
import { accountOwner, ApiError, fetchGroup, request } from '../api';
import { getDatabase } from '../native';
import { readVisibleGroup } from '../storage';
import { withPayment } from '../groupPaymentDetail';
import { withBill } from '../billRoutes';
import type { Group } from '../types';
import { uuid } from './appConfig';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppRequests } from './useAppRequests';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppActivity } from './useAppActivity';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppLedgerView } from './useAppLedgerView';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'ready' | 'session' | 'expired' | 'navigation' | 'groupId' | 'expenseId' | 'settlementId' | 'screen'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'authHeldRef' | 'appLink' | 'setAppLink' | 'resolvedRoute'>
  & Pick<ReturnType<typeof useAppAccountState>, 'activeSessionRef' | 'draftWrites' | 'setPushOpportunity'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy' | 'setNotice'>
  & Pick<ReturnType<typeof useAppRequests>, 'open' | 'browse' | 'perform'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppActivity>, 'showReadGroup'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'expense' | 'settlement'>;

export function useAppRouteLinks({
  ready, session, authHeld, authHeldRef, activeSessionRef, expired, busy, appLink, navigation, setAppLink, open, browse, draftWrites, perform,
  saveReadGroup, showReadGroup, navigate, setPushOpportunity, setNotice, groupId, resolvedRoute, selected, expenseId, expense, settlementId,
  settlement, screen,
}: Inputs) {
  useEffect(() => {
    if (!ready || !session || authHeld || authHeldRef.current || activeSessionRef.current?.token !== session.token || expired || busy || !appLink) return;
    if ('groupInviteToken' in appLink) return;
    const active = session, target = appLink;
    const route = navigation.ref.getCurrentRoute();
    if (!route) return;
    if (target.routeKey && target.routeKey !== route.key) { setAppLink(null); return; }
    const linkedScreen = target.expenseId ? target.chat ? 'billChat' : target.versions ? 'expenseVersions' : 'expenseDetail' : 'group';
    const restoreRoute = !!target.routeKey || ('groupId' in target && !!target.groupId && route?.name === linkedScreen
      && route.params?.groupId === target.groupId && (route.params?.expenseId ?? undefined) === target.expenseId);
    open(() => browse(`link:${JSON.stringify(target)}`, async current => {
      await draftWrites.current;
      if (!current()) return;
      try {
        const id = 'inviteToken' in target
          ? (await perform(() => request<{ id: string }>(active, `/invites/${encodeURIComponent(String(target.inviteToken))}/claim`, 'POST',
            { command_id: uuid() }))).id
          : target.groupId;
        let group: Group;
        try { group = await fetchGroup(active, id); }
        catch (error) {
          const cached = await readVisibleGroup(await getDatabase(), accountOwner(active), id);
          if (error instanceof ApiError && error.status < 500 || !cached || cached.kind === 'unavailable') throw error;
          group = cached.group;
        }
        group = await withBill(active, group, target.expenseId);
        if (target.settlementId) group = await withPayment(active, group, target.settlementId);
        if (!current() || !await saveReadGroup(active, group, current) || !current()) return;
        showReadGroup(group);
        const bill = target.expenseId && (group.expenses.find(value => value.id === target.expenseId) ?? (group.focused_expense?.id === target.expenseId
          ? group.focused_expense : undefined));
        if (!restoreRoute) navigate(bill ? linkedScreen : 'group', { groupId: group.id, expenseId: bill ? bill.id : null,
          tab: group.is_direct ? 'Friends' : 'Groups' });
        if ('inviteToken' in target) setPushOpportunity({ owner: accountOwner(active), token: active.token, groupId: group.id });
      } catch (error) {
        if (!current()) return;
        if (error instanceof ApiError && error.status === 404) { navigate('home');
          setNotice('This link is unavailable, or your request is waiting for approval.', 'warning'); }
        else throw error;
      } finally {
        // Only read-only group links can retry after session validation.
        const interrupted = 'groupId' in target && (authHeldRef.current || activeSessionRef.current?.token !== active.token);
        if (!interrupted) setAppLink(current => current === target ? null : current);
      }
    }));
  }, [ready, session?.token, authHeld, expired, busy, appLink, navigation.route.key]);
  // Browser history is owned by the navigator. Resolve uncached entries through
  // the same authenticated link loader used by native links and notifications.
  useEffect(() => {
    if (!ready || !session || authHeld || expired || busy || appLink || !groupId || quickSplitRouteId(navigation.route)) return;
    const scope = `${session.token}|${navigation.route.key}`;
    if (resolvedRoute.current === scope) return;
    if (!selected || expenseId && !expense || settlementId && !settlement) {
      resolvedRoute.current = scope;
      setAppLink({ groupId, routeKey: navigation.route.key, expenseId: expenseId ?? undefined, settlementId: settlementId ?? undefined });
    }
  }, [ready, session?.token, authHeld, expired, busy, navigation.route.key, screen, groupId, expenseId, !!selected, !!expense, appLink]);
}
