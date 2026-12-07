import { readPrefetch, readScope } from '../prefetch';
import { accountOwner, ApiError, refreshGroups, request, syncOutbox, cacheOfflineGroups } from '../api';
import { getDatabase } from '../native';
import { confirmSync } from '../storage';
import { retryAccountMediaUploads } from '../media';
import type { Session } from '../types';
import { useRef } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { createAppProfileActions } from './createAppProfileActions';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'invitationStatus' | 'setNeedsInvitation' | 'invitationRequest' | 'setSyncing' | 'setSyncProblem' | 'setVerifiedEmptyOwner'
  | 'setExpired' | 'offlineDownload' | 'setDownloadingOwner' | 'session'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'scopeGeneration' | 'groupVersions' | 'ownerRef' | 'activeSessionRef'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeldRef'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'readProfile'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'publishIfChanged'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'setLiveRevision' | 'activeGroupRef'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice'>;

export function useAppAccountRefresh({
  invitationStatus, setNeedsInvitation, invitationRequest, scopeGeneration, groupVersions, ownerRef, activeSessionRef, authHeldRef, setSyncing,
  setSyncProblem, setVerifiedEmptyOwner, readProfile, load, setLiveRevision, activeGroupRef, navigate, setNotice, setExpired, publishIfChanged,
  offlineDownload, setDownloadingOwner, session,
}: Inputs) {
  const accountRefresh = useRef<{ scope: string; token: string; generation: number; groups?: string[]; promise: Promise<void> } | null>(null);
  function updateInvitation(status: typeof invitationStatus.current) {
    const visible = status === 'shown';
    const wasVisible = invitationStatus.current === 'shown';
    invitationStatus.current = status;
    if (visible === wasVisible) return;
    setNeedsInvitation(visible);
  }

  async function refreshInvitation(active: Session, current: () => boolean) {
    const revision = ++invitationRequest.current;
    try {
      const entry = await request<{ needs_invitation: boolean }>(active, '/me/bill-email-entry');
      if (current() && revision === invitationRequest.current && (!entry.needs_invitation || invitationStatus.current !== 'dismissed')) {
        updateInvitation(entry.needs_invitation ? 'shown' : 'absent');
      }
    } catch { /* The ledger remains usable if this optional entry hint is unavailable. */ }
  }
  function syncAccount(active: Session, groupIds?: string[]): Promise<void> {
    const scope = accountOwner(active), existing = accountRefresh.current, generation = scopeGeneration.current;
    if (existing?.scope === scope && existing.token === active.token && existing.generation === generation) {
      if (!existing.groups || groupIds && groupIds.every(id => existing.groups!.includes(id))) return existing.promise;
      return existing.promise.then(() => syncAccount(active, groupIds));
    }
    const promise = runAccountRefresh(active, groupIds).finally(() => { if (accountRefresh.current?.promise === promise) accountRefresh.current = null; });
    accountRefresh.current = { scope, token: active.token, generation, groups: groupIds, promise };
    return promise;
  }
  async function runAccountRefresh(active: Session, groupIds?: string[]) {
    const beforeVersions = groupVersions.current;
    const syncingScope = accountOwner(active), generation = scopeGeneration.current;
    const current = () => scopeGeneration.current === generation && ownerRef.current === syncingScope && activeSessionRef.current?.token === active.token
      && !authHeldRef.current;
    if (!current()) return;
    setSyncing(true); setSyncProblem(false);
    try {
    if (!groupIds) setVerifiedEmptyOwner('');
    const db = await getDatabase(), scope = accountOwner(active);
    if (!current()) return;
    if (!groupIds) await readProfile(active);
    if (!current()) return;
    if (!groupIds) await refreshInvitation(active, current);
    let writeError: unknown;
    try { if (!groupIds) await syncOutbox(db, active, 'summary', undefined, current); } catch (error) { if (error instanceof ApiError
      && error.status === 401) throw error; writeError = error; }
    if (!current()) return;
    if (!groupIds && !writeError && await retryAccountMediaUploads(db, active, undefined, current)) setSyncProblem(true);
    if (!current()) return;
    const removed = await refreshGroups(db, active, 'summary', undefined, { groupIds, current });
    readPrefetch.invalidate(readScope(active));
    await load(scope);
    if (!current()) return;
    if (groupVersions.current !== beforeVersions) setLiveRevision(value => value + 1);
    if (activeGroupRef.current && removed.includes(activeGroupRef.current)) { navigate('home'); setNotice('You no longer have access to that group.',
      'warning'); }
    if (writeError) throw writeError;
    if (current() && !groupIds) { setVerifiedEmptyOwner(scope); void downloadOffline(active); }
    } catch (error) { if (current()) { if (error instanceof ApiError && error.status === 401) setExpired(true); setSyncProblem(true);
      await publishIfChanged().catch(() => {}); } throw error; }
    finally { if (current()) setSyncing(false); }
  }
  async function downloadOffline(active: Session) {
    if (offlineDownload.current) return;
    const scope = accountOwner(active), current = () => ownerRef.current === scope && activeSessionRef.current?.token === active.token && !authHeldRef.current;
    const job = (async () => {
      await Promise.resolve();
      if (!current()) return;
      setDownloadingOwner(scope);
      try {
        const db = await getDatabase();
        await cacheOfflineGroups(db, active, current);
        const confirmed = await confirmSync(db, scope, current);
        if (!current()) return;
        setSyncProblem(!confirmed); await load(scope);
      } catch { if (current()) setSyncProblem(true); }
      finally { if (ownerRef.current === scope) setDownloadingOwner(''); }
    })();
    offlineDownload.current = job;
    try { await job; } finally { if (offlineDownload.current === job) offlineDownload.current = null; }
  }
  async function sync() {
    if (!session) throw new Error('Sign in to continue.');
    await syncAccount(session);
  }
  return {
    updateInvitation, refreshInvitation, syncAccount, sync,
  };
}
