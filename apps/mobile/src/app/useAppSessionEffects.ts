import { quickSplitRouteId } from '../routes';
import { AppState, Platform } from 'react-native';
import { accountOwner, ApiError, request } from '../api';
import { getDatabase, savedSession, retireSyncPause } from '../native';
import { pendingCommands } from '../storage';
import { readQuickSplitDraft } from '../expenseDraft';
import { clearStagedMedia } from '../media';
import { useEffect } from 'react';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppRequests } from './useAppRequests';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'authEpoch' | 'authHeldRef' | 'setEmail' | 'appLink' | 'validatedBrowserSession'>
  & Pick<ReturnType<typeof useAppNavigationState>,
  | 'screen' | 'session' | 'expired' | 'setStorageError' | 'setReady' | 'ready' | 'navigation' | 'online' | 'setExpired' | 'lastConfirmed'
  | 'syncProblem'
>
  & Pick<ReturnType<typeof useAppRequests>, 'background' | 'syncQuietly'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'readProfile'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'resumeQuickSplit' | 'activeSessionRef' | 'owner' | 'pushTarget' | 'quickDraft' | 'ownerRef' | 'draftWrites' | 'setQuickDraft' | 'lock'
  | 'deferredSync' | 'foreground'
>
  & Pick<ReturnType<typeof useAppStorageView>, 'changeScope' | 'load'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice' | 'busy'>
  & {
  queueCookieCheck: (force?: boolean) => void;
};

export function useAppSessionEffects({
  authHeld, screen, session, expired, background, readProfile, authEpoch, resumeQuickSplit, changeScope, setStorageError, authHeldRef,
  activeSessionRef, setEmail, setReady, ready, owner, navigation, appLink, pushTarget, quickDraft, ownerRef, draftWrites, setQuickDraft, navigate,
  setNotice, load, online, queueCookieCheck, lock, syncQuietly, deferredSync, validatedBrowserSession, foreground, setExpired, lastConfirmed,
  syncProblem, busy,
}: Inputs) {
  useEffect(() => {
    if (authHeld || screen !== 'profile' || !session || expired) return;
    const active = session;
    void background(() => readProfile(active), false).catch(() => {});
  }, [screen, session?.token, expired, authHeld]);
  async function restore() {
    const epoch = authEpoch.current;
    try {
      const [value] = await Promise.all([savedSession(), retireSyncPause(), getDatabase()]);
      // Native links can arrive before SecureStore hydration finishes. Keep
      // that saved identity available to rotate its session and device binding.
      if (epoch !== authEpoch.current && Platform.OS === 'web') return;
      resumeQuickSplit.current = value && Platform.OS !== 'web' ? accountOwner(value) : '';
      changeScope(value); setStorageError('');
      if (authHeldRef.current) activeSessionRef.current = null;
      if (value) setEmail(value.email);
    } catch (error) { if (epoch === authEpoch.current || Platform.OS !== 'web') setStorageError(error instanceof Error ? error.message
      : 'Could not open saved records. Retry without clearing app data.'); }
    finally { setReady(true); }
  }
  useEffect(() => { void restore(); }, []);
  useEffect(() => {
    if (!ready || !owner || authHeld || expired) return;
    const route = navigation.route, localId = quickSplitRouteId(route);
    const resume = resumeQuickSplit.current === owner && route.name === 'home' && !!route.key && !appLink && !pushTarget;
    if (appLink || pushTarget) resumeQuickSplit.current = '';
    if (!resume && (!localId || quickDraft?.owner === owner && quickDraft.groupId === localId)) return;
    if (resume) resumeQuickSplit.current = '';
    let cancelled = false;
    const current = () => !cancelled && ownerRef.current === owner && !authHeldRef.current
      && navigation.ref.getCurrentRoute()?.key === route.key;
    void readQuickSplitDraft(owner, localId, draftWrites, getDatabase, async draft => {
      if (draft.attachment) await clearStagedMedia(draft.attachment.file);
    }).then(context => {
      if (!current()) return;
      if (localId) setQuickDraft({ owner, groupId: localId, context });
      else if (context) {
        setQuickDraft({ owner, groupId: context.group.id, context });
        navigate('expense', { groupId: context.group.id, expenseId: null, fromAddBill: true });
      }
    }).catch(() => {
      if (!current()) return;
      if (localId) setQuickDraft({ owner, groupId: localId, context: null, failed: true });
      else setNotice('Could not restore this saved quick split.', 'error');
    });
    return () => { cancelled = true; };
  }, [ready, owner, authHeld, expired, navigation.route.key, appLink, pushTarget, quickDraft]);

  useEffect(() => { if (ready && owner) void load().catch(error => setNotice(error.message, 'error')); }, [owner, ready, online]);
  useEffect(() => {
    if (!ready || !session || authHeld || expired) return;
    const reconnect = () => { if (authHeldRef.current) return; if (Platform.OS === 'web') queueCookieCheck(); else if (!lock.current) syncQuietly();
      else deferredSync.current = true; };
    if (Platform.OS === 'web' && validatedBrowserSession.current === session.token) { if (!lock.current) syncQuietly(); else deferredSync.current = true;
      } else reconnect();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') reconnect(); });
    if (Platform.OS === 'web') window.addEventListener('online', reconnect);
    return () => { listener.remove(); if (Platform.OS === 'web') window.removeEventListener('online', reconnect); };
  }, [owner, ready, expired, session?.token, authHeld]);
  useEffect(() => {
    if (!ready || !session || !foreground || authHeld || expired) return;
    let stopped = false, checking = false;
    const active = session;
    const timer = setInterval(async () => {
      if (stopped || checking || lock.current || authHeldRef.current || activeSessionRef.current?.token !== active.token) return;
      checking = true;
      try {
        const queue = await pendingCommands(await getDatabase(), accountOwner(active));
        // Retry unsent changes only. Reading a ledger never starts a refresh timer.
        if (queue[0]?.state !== 'pending') return;
        const me = await request<{ id: number | string }>(active, '/me');
        if (stopped || activeSessionRef.current?.token !== active.token || authHeldRef.current) return;
        if (String(me.id) !== active.userId) { if (Platform.OS === 'web') queueCookieCheck(); return; }
        if (!lock.current) { if (Platform.OS === 'web') queueCookieCheck(); else syncQuietly(); }
        else deferredSync.current = true;
      } catch (error) { if (!stopped && error instanceof ApiError && error.status === 401) setExpired(true); }
      finally { checking = false; }
    }, 15_000);
    return () => { stopped = true; clearInterval(timer); };
  }, [ready, session?.token, foreground, authHeld, expired, lastConfirmed, syncProblem]);
  useEffect(() => {
    if (ready && session && !authHeld && !expired && !busy && deferredSync.current) { deferredSync.current = false; syncQuietly(); }
  }, [ready, session?.token, authHeld, expired, busy]);
  return {
    restore,
  };
}
