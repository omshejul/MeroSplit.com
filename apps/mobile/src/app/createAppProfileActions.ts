import { Platform } from 'react-native';
import { accountOwner, refreshGroups, request } from '../api';
import { getDatabase, saveSession } from '../native';
import { updateBrowserSessionMetadata } from '../browserAuth';
import type { Session } from '../types';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppRequests } from './useAppRequests';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppAccountState>,
  | 'ownerRef' | 'activeSessionRef' | 'setMyName' | 'profileRevision' | 'setVpa' | 'upiPrompts' | 'setUpiSetup' | 'scopeGeneration'
>
  & Pick<ReturnType<typeof useAppNavigationState>, 'setSession' | 'navigation' | 'session'>
  & Pick<ReturnType<typeof useAppInteractions>, 'profilePromptSafe'>
  & Pick<ReturnType<typeof useAppRequests>, 'perform'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice'>;

export function createAppProfileActions({
  ownerRef, activeSessionRef, setSession, setMyName, navigation, profileRevision, setVpa, profilePromptSafe, upiPrompts, setUpiSetup, perform,
  session, load, setNotice, scopeGeneration,
}: Inputs) {
  // Only an explicit profile save rewrites native credentials under its write lock.
  async function rememberName(active: Session, displayName: string, persist = true) {
    const current = () => ownerRef.current === accountOwner(active) && activeSessionRef.current?.token === active.token;
    if (!current()) return;
    if (activeSessionRef.current?.displayName !== displayName) {
      const updated = { ...active, displayName };
      if (Platform.OS === 'web') { if (!updateBrowserSessionMetadata(active, updated)) return; } else if (persist) await saveSession(updated);
      if (current()) { activeSessionRef.current = updated; setSession(updated); }
    }
    if (current()) setMyName(displayName || active.email.split('@')[0] || 'You');
  }
  async function readProfile(active: Session) {
    const route = navigation.ref.getRootState(), revision = ++profileRevision.current;
    const me = await request<{ display_name?: string; payment_profile: { vpa: string } | null }>(active, '/me');
    if (revision !== profileRevision.current) return me;
    await rememberName(active, me.display_name ?? active.displayName ?? '', false);
    if (revision === profileRevision.current && activeSessionRef.current?.token === active.token && ownerRef.current === accountOwner(active)) {
      setVpa(me.payment_profile?.vpa ?? '');
      const key = `${accountOwner(active)}|${active.token}`;
      if (!me.payment_profile?.vpa && navigation.ref.getRootState() === route && profilePromptSafe.current
        && !upiPrompts.current.has(key)) { upiPrompts.current.add(key); setUpiSetup(true); }
    }
    return me;
  }
  async function saveName(display_name: string, onlyIfUnnamed = false) {
    await perform(async () => {
      if (!session) throw new Error('Sign in to continue.');
      ++profileRevision.current;
      const active = session, result = await request<{ display_name: string }>(active, '/me/profile', 'PUT', { display_name,
        ...(onlyIfUnnamed ? { only_if_unnamed: true } : {}) });
      if (typeof result.display_name !== 'string' || !result.display_name.trim()) throw new Error('Could not confirm the saved name. Try again.');
      ++profileRevision.current; await rememberName(active, result.display_name);
      try { await refreshGroups(await getDatabase(), active, 'summary'); await load(accountOwner(active)); }
      catch { setNotice('Name saved. Reconnect to refresh your groups.', 'warning'); }
    }, false, 'profile-name');
  }
  async function saveUPI(value: string) {
    await perform(async () => {
      const active = session;
      if (!active || activeSessionRef.current?.token !== active.token) throw new Error('Sign in again.');
      ++profileRevision.current;
      const result = await request<{ vpa: string }>(active, '/me/payment-profile', 'PUT', { vpa: value.trim() });
      if (activeSessionRef.current?.token !== active.token || ownerRef.current !== accountOwner(active)
        || result.vpa !== value.trim()) throw new Error('Could not confirm your UPI ID.');
      ++profileRevision.current; setVpa(result.vpa);
    }, false, 'profile-upi');
  }
  async function refreshProfilePhotos(active: Session) {
    const scope = accountOwner(active), generation = scopeGeneration.current;
    const current = () => scopeGeneration.current === generation && ownerRef.current === scope && activeSessionRef.current?.token === active.token;
    const db = await getDatabase(); if (!current()) return;
    await refreshGroups(db, active, 'summary', undefined, { groupIds: [], current });
    if (current()) await load(scope);
  }
  return {
    readProfile, saveName, saveUPI, refreshProfilePhotos,
  };
}
