import { endSession, fetchGroup } from '../api';
import { withBill } from '../billRoutes';
import type { Session } from '../types';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppRequests } from './useAppRequests';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppActivity } from './useAppActivity';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppNotifications } from './useAppNotifications';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'ready' | 'session'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy' | 'setNotice'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppAccountState>, 'pushTarget' | 'setPushTarget' | 'draftWrites'>
  & Pick<ReturnType<typeof useAppRequests>, 'open' | 'browse'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppActivity>, 'showReadGroup'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push'>;

export function useAppPushRouting({
  ready, busy, authHeld, pushTarget, setPushTarget, session, open, browse, draftWrites, saveReadGroup, showReadGroup, navigate, setNotice, push,
}: Inputs) {
  useEffect(() => {
    if (!ready || busy || authHeld || !pushTarget) return;
    setPushTarget(null);
    if (!session || pushTarget.token !== session.token) return;
    const active = session;
    open(() => browse(`push:${JSON.stringify(pushTarget.target)}`, async current => {
      await draftWrites.current;
      if (!current()) return;
      let target = pushTarget.target;
      if (target) {
        try {
          let group = await fetchGroup(active, target.group.id);
          group = await withBill(active, group, target.expenseId ?? undefined);
          target = { group, ...(target.chat ? { chat: true } : {}), expenseId: group.expenses.some(value => value.id === target?.expenseId && (target?.chat
            || !value.deleted)) || group.focused_expense?.id === target.expenseId ? target.expenseId : null };
        } catch { target = null; }
      }
      if (!current()) return;
      if (target && !await saveReadGroup(active, target.group, current)) return;
      if (!current()) return;
      if (target) {
        showReadGroup(target.group);
        navigate(target.expenseId ? target.chat ? 'billChat' : 'expenseDetail' : 'group', { groupId: target.group.id, expenseId: target.expenseId,
          tab: 'Groups' });
      } else setNotice('This bill is no longer available. Your groups are still here.');
    }));
  }, [ready, busy, authHeld, pushTarget, session?.token]);
  async function endPushSession(active: Session) {
    await push.disable().catch(() => {});
    await endSession(active);
    await push.clear(); setPushTarget(null);
  }
  return {
    endPushSession,
  };
}
