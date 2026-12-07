import { readPrefetch, readScope } from '../prefetch';
import { accountOwner, ApiError, fetchGroup, request, prefetchRead } from '../api';
import { getDatabase, isOnline } from '../native';
import { readGroup, readVisibleGroup } from '../storage';
import { withPayment } from '../groupPaymentDetail';
import { withBill } from '../billRoutes';
import type { Group, Session, ActivityPage, ActivityTarget } from '../types';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppRequests } from './useAppRequests';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppInteractions } from './useAppInteractions';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'ready' | 'online' | 'expired' | 'syncing' | 'screen' | 'groupId' | 'setExpired' | 'tab' | 'setEmptyChatScope' | 'setGroups'
>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'foreground' | 'activeSessionRef' | 'ownerRef' | 'setActivity' | 'activityOwner' | 'owner' | 'activity' | 'setActivityError'
  | 'activityError'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'pending' | 'visibleBills' | 'browseCurrent' | 'liveRevision' | 'setLedgerRevision'>
  & Pick<ReturnType<typeof useAppRequests>, 'background' | 'browse'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>;

export function useAppActivity({
  session, ready, foreground, online, expired, authHeld, busy, syncing, activeSessionRef, ownerRef, setActivity, activityOwner, screen, selected,
  pending, visibleBills, owner, groupId, browseCurrent, activity, setActivityError, setExpired, background, browse, tab, activityError,
  liveRevision, setEmptyChatScope, setGroups, setLedgerRevision, saveReadGroup, navigate,
}: Inputs) {
  useEffect(() => {
    const enabled = !!session && ready && foreground && online && !expired && !authHeld && !busy && !syncing;
    readPrefetch.configure(session && !authHeld ? readScope(session) : '', enabled);
    if (!enabled || !session) return;
    const active = session, scope = accountOwner(active);
    const timer = setTimeout(() => {
      void prefetchRead<ActivityPage>(active, '/activity?limit=50').then(page => {
        if (!page || page.read_mode !== 'activity' || !Array.isArray(page.items) || activeSessionRef.current?.token !== active.token
          || ownerRef.current !== scope) return;
        setActivity(previous => previous ?? { ...page, firstPage: true });
        if (activityOwner.current !== scope) activityOwner.current = scope;
      });
      for (const path of ['/me', '/me/notifications/preferences', '/me/chat-conversations?limit=20']) void prefetchRead(active, path);
    }, 600);
    return () => clearTimeout(timer);
  }, [session?.token, session?.baseUrl, ready, foreground, online, expired, authHeld, busy, syncing]);
  useEffect(() => () => readPrefetch.configure('', false), []);

  // Warm only three visible, uncached bill details after scrolling settles.
  useEffect(() => {
    if (!session || screen !== 'group' || !selected || busy || !foreground || !online || authHeld || expired || pending.length
      || visibleBills.scope !== `${owner}|${groupId}`) return;
    const active = session, group = selected.group;
    const timer = setTimeout(() => {
      for (const id of visibleBills.ids.slice(0, 3)) {
        if (!group.expenses.some(bill => bill.id === id)) void prefetchRead(active, `/groups/${group.id}/expenses/${encodeURIComponent(id)}?version=${
          group.version}`);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [session?.token, screen, groupId, selected?.group.version, visibleBills, foreground, online, authHeld, expired, busy, pending.length]);

  async function refreshActivity(more = false, signal?: AbortSignal, force = false): Promise<boolean> {
    const active = session, context = browseCurrent.current, previous = activity;
    if (!active) return false;
    if (force) readPrefetch.invalidate(readScope(active));
    const read = async (current = () => true) => {
      if (!more) setActivityError('');
      try {
        const cursor = more ? previous?.next_cursor : null;
        if (more && !cursor) return false;
        let page = await request<ActivityPage>(active, `/activity?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, 'GET', undefined, 'json',
          signal);
        if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
        if (page.read_mode !== 'activity' || !Array.isArray(page.items) || more && page.revision !== previous?.revision) throw new ApiError(409,
          'Activity changed. Refresh to see the latest.');
        if (!more && previous && previous.items.length > page.items.length) {
          const rows = [...page.items], cursors = new Set<string>();
          const last = previous.items.at(-1)?.id, target = previous.items.length;
          while (page.next_cursor && rows.length < target + 50 && (rows.length < target || !rows.some(item => item.id === last))) {
            if (cursors.has(page.next_cursor)) throw new ApiError(409, 'Activity changed. Refresh to see the latest.');
            cursors.add(page.next_cursor);
            const next = await request<ActivityPage>(active, `/activity?limit=50&cursor=${encodeURIComponent(page.next_cursor)}`, 'GET', undefined, 'json',
              signal);
            if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
            if (next.read_mode !== 'activity' || next.revision !== page.revision || !Array.isArray(next.items)) throw new ApiError(409,
              'Activity changed. Refresh to see the latest.');
            const ids = new Set(rows.map(item => item.id)), added = next.items.filter(item => !ids.has(item.id));
            rows.push(...added); page = next;
            if (!added.length) break;
          }
          page = { ...page, items: rows };
        }
        const added = more ? page.items.filter(item => !previous?.items.some(old => old.id === item.id)) : page.items;
        activityOwner.current = accountOwner(active);
        setActivity({ ...page, items: more ? [...(previous?.items ?? []), ...added] : added, firstPage: more ? previous?.firstPage ?? false : true });
        return added.length > 0;
      } catch (error) {
        if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
        if (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) { setActivity(null); activityOwner.current = ''; }
        if (!more || error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) setActivityError(error instanceof ApiError
          && error.status === 409 ? 'Activity changed. Refresh to see the latest.' : 'Could not load activity. Try again.');
        if (error instanceof ApiError && error.status === 401) setExpired(true);
        throw error;
      }
    };
    return more ? read() : activity || readPrefetch.peek(readScope(active), '/activity?limit=50') ? background(read, false) : browse('activity', read, false);
  }
  useEffect(() => {
    if (ready && session && !authHeld && !expired && foreground && screen === 'home' && tab === 'Activity' && !busy && activityOwner.current !== owner
      && !activityError) void refreshActivity().catch(() => {});
  }, [ready, session?.token, authHeld, expired, foreground, screen, tab, busy, owner, activityError, liveRevision]);
  function chatInboxEmptyChanged(active: Session, empty: boolean) {
    const account = accountOwner(active), scope = `${account}|${active.token}`;
    if (ownerRef.current !== account) return;
    if (!empty) setEmptyChatScope(previous => previous === scope ? '' : previous);
    else if (activeSessionRef.current?.token === active.token) setEmptyChatScope(scope);
  }
  function showReadGroup(group: Group) {
    setGroups(rows => [...rows.filter(row => row.group.id !== group.id), { kind: 'shared', group }]);
    setLedgerRevision(value => value + 1);
  }
  async function openActivityTarget(target: ActivityTarget, chat = false) {
    await browse(`activity:${target.groupId}:${target.kind}:${target.kind === 'bill' ? target.expenseId : target.kind === 'payment' ? target.settlementId : ''
      }:${chat}:${target.kind === 'bill' ? target.activityEditId ?? '' : ''}`, async current => {
      if (!session) return;
      const active = session;
      let group: Group;
      if (isOnline()) group = await fetchGroup(active, target.groupId);
      else {
        const db = await getDatabase(), scope = accountOwner(active);
        const [visible, complete] = await Promise.all([readVisibleGroup(db, scope, target.groupId), readGroup(db, scope, target.groupId)]);
        if (!current()) return;
        if (visible?.kind !== 'shared') throw new Error('This record is not available offline. Connect to download it.');
        group = complete?.kind === 'shared' && complete.group.version === visible.group.version ? complete.group : visible.group;
        const downloaded = target.kind === 'bill' ? group.expenses.some(value => value.id === target.expenseId)
          || group.focused_expense?.id === target.expenseId
          : target.kind === 'payment' ? group.settlements.some(value => value.id === target.settlementId)
            || group.focused_settlement?.id === target.settlementId : true;
        if (!downloaded) throw new Error('These details have not downloaded. Connect to open this record.');
      }
      if (target.kind === 'bill') group = await withBill(active, group, target.expenseId);
      if (target.kind === 'payment') group = await withPayment(active, group, target.settlementId);
      if (!current()) return;
      if (!await saveReadGroup(active, group, current)) return;
      if (current()) showReadGroup(group);
      if (current()) navigate(target.kind === 'bill' ? chat ? 'billChat' : 'expenseDetail' : target.kind === 'payment' ? 'paymentDetail' : 'group',
        { groupId: group.id, expenseId: target.kind === 'bill' ? target.expenseId : null, settlementId: target.kind === 'payment' ? target.settlementId : null,
        ...(target.kind === 'bill' && !chat && target.activityEditId ? { activityEditId: target.activityEditId } : {}) });
    });
  }
  return {
    refreshActivity, chatInboxEmptyChanged, showReadGroup, openActivityTarget,
  };
}
