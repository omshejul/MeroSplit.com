import { hydrateExpenseIcons } from '../expenseIconCache';
import { accountOwner } from '../api';
import { getDatabase, isOnline } from '../native';
import {
  storageRevision, confirmedSync, readGroup, listGroups, pendingCommands, listLegacyGroups, listLegacyRecoveries, listUnavailableGroups,
} from '../storage';
import { listPaymentReturns } from '../paymentReturnStorage';
import { saveGroupInvite } from '../groupInviteStore';
import { forgetGroupInvite } from '../groupInvite';
import type { Session } from '../types';
import { useRef } from 'react';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppLedgerView } from './useAppLedgerView';

type Inputs = Pick<ReturnType<typeof useAppAccountState>,
  | 'scopeGeneration' | 'setUpiSetup' | 'setUpiAfterSplit' | 'ownerRef' | 'activeSessionRef' | 'setLegacy' | 'setRecoveries'
  | 'setUnavailable' | 'setLegacySelf' | 'setVpa' | 'setMyName' | 'setQuickDraft' | 'setReturns' | 'setReturnAttemptId' | 'setActivity'
  | 'setActivityError' | 'activityOwner' | 'groupVersions'
>
  & Pick<ReturnType<typeof useAppFeedback>, 'setFeedbackOpen' | 'setNotice'>
  & Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'setVerifiedEmptyOwner' | 'setEmptyChatScope' | 'invitationStatus' | 'setShowArchived' | 'setShowHidden'
  | 'setNeedsInvitation' | 'setSession' | 'setExpired' | 'setGroups' | 'setCommands' | 'setLastConfirmed' | 'setSyncProblem' | 'setSyncing'
  | 'setPendingFiles' | 'setDownloadingOwner' | 'initialScreen' | 'googleReturn' | 'setNavigationScope' | 'setReviewCommand'
  | 'setReviewInput'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'setAppLink'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'activeGroupRef'>;

export function useAppStorageView({
  scopeGeneration, setFeedbackOpen, setUpiSetup, setUpiAfterSplit, session, setAppLink, setVerifiedEmptyOwner, setEmptyChatScope, ownerRef,
  activeSessionRef, invitationStatus, setShowArchived, setShowHidden, setNeedsInvitation, setSession, setExpired, setGroups, setCommands,
  setLegacy, setRecoveries, setUnavailable, setLegacySelf, setVpa, setLastConfirmed, setSyncProblem, setSyncing, setPendingFiles,
  setDownloadingOwner, initialScreen, googleReturn, setNavigationScope, setMyName, setQuickDraft, setReviewCommand, setReviewInput, setReturns,
  setReturnAttemptId, setActivity, setActivityError, activityOwner, groupVersions, setNotice, activeGroupRef,
}: Inputs) {
  function changeScope(value: Session | null) {
    ++scopeGeneration.current;
    setFeedbackOpen(false); setUpiSetup(false); setUpiAfterSplit(false);
    if (!value && session) { forgetGroupInvite(); void saveGroupInvite(null).catch(() => {}); setAppLink(null); }
    setVerifiedEmptyOwner(''); setEmptyChatScope('');
    ownerRef.current = value ? accountOwner(value) : '';
    activeSessionRef.current = value;
    publishedStorage.current = { scope: '', view: '', changes: '' }; loadGeneration.current++;
    invitationStatus.current = 'absent';
    setShowArchived(false); setShowHidden(false); setNeedsInvitation(false); setSession(value); setExpired(false); setGroups([]); setCommands([]);
      setLegacy([]); setRecoveries([]); setUnavailable([]); setLegacySelf({});
    setVpa(''); setLastConfirmed(null); setSyncProblem(false); setSyncing(false); setPendingFiles(0); setDownloadingOwner('');
    initialScreen.current = value ? googleReturn.current === 'connect' ? 'signInMethods' : 'home' : 'login';
    setNavigationScope(scope => scope + 1); googleReturn.current = null;
    setMyName(value?.displayName || value?.email.split('@')[0] || 'You');
    setQuickDraft(null); setReviewCommand(null); setReviewInput(undefined); setReturns([]); setReturnAttemptId(null); setActivity(null); setActivityError('');
      activityOwner.current = ''; groupVersions.current = '';
    void load(ownerRef.current).catch(error => setNotice(error.message, 'error'));
  }
  const publishedStorage = useRef({ scope: '', view: '', changes: '' });
  const loadGeneration = useRef(0);
  async function publishIfChanged() {
    const db = await getDatabase(), revision = await storageRevision(db);
    if (publishedStorage.current.scope !== ownerRef.current || publishedStorage.current.changes !== revision) await load();
  }
  async function load(scope = ownerRef.current) {
    if (!scope) return;
    const db = await getDatabase();
    await hydrateExpenseIcons(db, scope).catch(() => {});
    const revision = await storageRevision(db);
    const view = `${isOnline()}|${activeGroupRef.current}`;
    if (publishedStorage.current.scope === scope && publishedStorage.current.view === view && publishedStorage.current.changes === revision) return;
    const generation = ++loadGeneration.current;
    const [rows, queue, older, backups, hidden, savedReturns] = await Promise.all([listGroups(db, scope), pendingCommands(db, scope), listLegacyGroups(db),
      listLegacyRecoveries(db, scope), listUnavailableGroups(db, scope), listPaymentReturns(db, scope)]);
    if (ownerRef.current === scope) {
      const full = !isOnline() && activeGroupRef.current ? await readGroup(db, scope, activeGroupRef.current) : null;
      if (ownerRef.current !== scope || generation !== loadGeneration.current) return;
      if (full?.kind === 'shared') { const index = rows.findIndex(row => row.group.id === full.group.id && row.group.version === full.group.version);
        if (index >= 0) rows[index] = full; }
      const confirmed = await confirmedSync(db, scope);
      if (ownerRef.current !== scope || generation !== loadGeneration.current) return;
      setLastConfirmed(confirmed);
      const media = await db.getFirstAsync<{ n: number }>("SELECT count(*) AS n FROM drafts WHERE owner=? AND group_id LIKE 'media-upload:%' AND body<>?",
        scope, 'null');
      if (ownerRef.current !== scope || generation !== loadGeneration.current) return;
      setPendingFiles(media?.n ?? 0);
      const versions = rows.map(row => `${row.group.id}:${row.group.version}`).sort().join('|');
      if (groupVersions.current !== versions) {
        const ids = new Set(rows.map(row => row.group.id));
        if (groupVersions.current.split('|').some(value => value && !ids.has(value.split(':')[0]))) setActivity(null);
        groupVersions.current = versions; activityOwner.current = '';
      }
      if (generation !== loadGeneration.current) return;
      const same = <T,>(a: T, b: T): boolean => JSON.stringify(a) === JSON.stringify(b);
      setGroups(previous => {
        const stable = rows.map(row => previous.find(old => old.group.id === row.group.id && same(old, row)) ?? row);
        return stable.length === previous.length && stable.every((row, i) => row === previous[i]) ? previous : stable;
      });
      setCommands(previous => same(previous, queue) ? previous : queue);
      setLegacy(previous => same(previous, older) ? previous : older); setRecoveries(previous => same(previous, backups) ? previous : backups);
      setUnavailable(previous => same(previous, hidden) ? previous : hidden); setReturns(previous => same(previous, savedReturns) ? previous : savedReturns);
      publishedStorage.current = { scope, view, changes: revision };
    }
  }
  return {
    changeScope, publishIfChanged, load,
  };
}
