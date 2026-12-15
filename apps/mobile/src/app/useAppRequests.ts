import { supportsPullToRefresh } from '../routes';
import { usePullToRefresh } from '../usePullToRefresh';
import { ApiError } from '../api';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppAuthState } from './useAppAuthState';

type Inputs = Pick<ReturnType<typeof useAppFeedback>,
  | 'submissions' | 'setBusyRoutes' | 'setNotice' | 'setReading' | 'openRequests' | 'opening' | 'startLoading' | 'setPulling' | 'busy'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'lock' | 'activeSessionRef' | 'scopeGeneration' | 'owner' | 'ownerRef'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'navigation' | 'setExpired' | 'session' | 'screen' | 'tab' | 'groupId' | 'expired'>
  & Pick<ReturnType<typeof useAppStorageView>, 'publishIfChanged'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'browseCurrent' | 'activeGroupRef' | 'setLedgerRevision'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeldRef' | 'authHeld'>
  & {
  sync: () => Promise<void>;
  refreshActivity: (more?: boolean, signal?: AbortSignal, force?: boolean) => Promise<boolean>;
};

export function useAppRequests({
  submissions, lock, setBusyRoutes, navigation, activeSessionRef, setNotice, setExpired, publishIfChanged, session, scopeGeneration, setReading,
  browseCurrent, authHeldRef, openRequests, opening, startLoading, sync, setPulling, screen, tab, refreshActivity, owner, groupId, ownerRef,
  activeGroupRef, setLedgerRevision, expired, authHeld, busy,
}: Inputs) {
  function setSubmission(value: boolean, key: string) {
    if (value) submissions.current.add(key); else submissions.current.delete(key);
    lock.current = submissions.current.size > 0; setBusyRoutes([...submissions.current]);
  }
  async function perform<T,>(action: () => Promise<T>, reportError = true, actionKey?: string): Promise<T> {
    const route = navigation.ref.getCurrentRoute()?.key ?? 'initial';
    const key = actionKey ? `${route}|${actionKey}` : route;
    if (submissions.current.has(key) || submissions.current.has(`${route}|attachments`) || lock.current
      && !submissions.current.size) throw new Error('Please wait for the current action.');
    const active = activeSessionRef.current;
    setSubmission(true, key); setNotice('');
    try { return await action(); }
    catch (error) { if (activeSessionRef.current?.token === active?.token) { const expired = error instanceof ApiError
      && error.status === 401; if (expired) setExpired(true); if (navigation.ref.getCurrentRoute()?.key === route && (reportError
      || expired)) setNotice(expired ? 'Sign in again to continue. Your saved changes are safe.' : error instanceof Error ? error.message
      : 'Could not save. Please try again.', 'error'); } throw error; }
    finally { await publishIfChanged().catch(() => {}); setSubmission(false, key); }
  }
  // Reads can finish in the background without owning a form's submission lock.
  async function background<T>(action: () => Promise<T>, reportError: boolean | (() => boolean) = true): Promise<T> {
    const active = session, route = navigation.ref.getRootState(), generation = scopeGeneration.current;
    setReading(value => value + 1);
    try { return await action(); }
    catch (error) {
      if (scopeGeneration.current === generation && activeSessionRef.current?.token === active?.token) {
        const expired = error instanceof ApiError && error.status === 401;
        if (expired) setExpired(true);
        if (navigation.ref.getRootState() === route && ((typeof reportError === 'function' ? reportError() : reportError) || expired)) setNotice(expired
          ? 'Sign in again to continue. Your saved changes are safe.' : error instanceof Error ? error.message : 'Could not load. Try again.', 'error');
      }
      throw error;
    } finally { await publishIfChanged().catch(() => {}); setReading(value => value - 1); }
  }
  // Coalesce repeated taps and let only the latest target open its destination.
  async function browse<T>(key: string, action: (current: () => boolean) => Promise<T>, reportError = true): Promise<T> {
    const active = session, context = browseCurrent.current, route = navigation.ref.getRootState(), generation = scopeGeneration.current;
    if (activeSessionRef.current?.token !== active?.token || authHeldRef.current) throw new Error('This account changed. Reopen the screen.');
    const identity = `${generation}|${active?.token}|${context}|${key}`;
    const existing = openRequests.current.get(identity);
    if (existing && existing.route === route) { opening.current = existing; return existing.promise as Promise<T>; }
    const entry = { route, promise: Promise.resolve() as Promise<unknown> };
    opening.current = entry;
    openRequests.current.set(identity, entry);
    const current = () => scopeGeneration.current === generation && opening.current === entry && activeSessionRef.current?.token === active?.token
      && !authHeldRef.current && navigation.ref.getRootState() === route;
    const stopLoading = startLoading();
    const promise = background(() => action(current), () => reportError && current()); entry.promise = promise;
    try { return await promise; } finally { stopLoading(); if (opening.current === entry) opening.current = null;
      if (openRequests.current.get(identity) === entry) openRequests.current.delete(identity); }
  }
  const launch = (action: () => Promise<unknown>) => { void perform(action).catch(() => {}); };
  const open = (action: () => Promise<unknown>) => { void action().catch(() => {}); };
  const syncQuietly = () => { void background(sync, false).catch(() => {}); };
  // Only a user's own pull shows the native refresh spinner; background work uses the header.
  function pullToRefresh() {
    setPulling(true);
    const refresh = screen === 'home' && tab === 'Activity' ? refreshActivity(false, undefined, true) : background(sync, false);
    const scope = `${owner}|${groupId}`;
    void refresh.then(() => { if (`${ownerRef.current}|${activeGroupRef.current}` === scope) setLedgerRevision(value => value + 1);
      }).catch(() => {}).finally(() => setPulling(false));
  }
  usePullToRefresh(!!session && !expired && !authHeld && !busy && supportsPullToRefresh(screen), pullToRefresh);
  return {
    setSubmission, perform, background, browse, launch, open, syncQuietly, pullToRefresh,
  };
}
