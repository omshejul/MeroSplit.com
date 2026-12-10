import { Linking, Platform } from 'react-native';
import { accountOwner, ApiError, fetchGroup } from '../api';
import { savedSession, saveSession } from '../native';
import { withBill } from '../billRoutes';
import { savedGroupInvite, saveGroupInvite } from '../groupInviteStore';
import { groupInviteToken } from '../groupInvite';
import { forgetEmailProof, subscribeEmailLinks, type EmailLink, type EmailTarget, type EmailLinkInspection } from '../emailLink';
import { inspectEmailLink, resolveEmailLink, renewEmailLink, EmailLinkError } from '../emailLinkApi';
import { inspectNativeEmailLink, resolveNativeEmailLink, renewNativeEmailLink, NativeEmailLinkError } from '../nativeEmailLinkApi';
import { startNativeLinks } from '../appLinks';
import { pauseAccountRequests, resumeAccountRequests } from '../accountRequests';
import { clearMediaPreviews } from '../media';
import type { Session } from '../types';
import { API_URL, type EmailEntry } from './appConfig';
import { useEffect } from 'react';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppAccountState } from './useAppAccountState';
import type { createAppProfileActions } from './createAppProfileActions';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppNotifications } from './useAppNotifications';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppRequests } from './useAppRequests';

type Inputs = Pick<ReturnType<typeof useAppAuthState>,
  | 'emailProof' | 'emailEntryRef' | 'authEpoch' | 'authHeldRef' | 'cookieCheck' | 'setCheckingCookie' | 'setAppLink' | 'setEmailEntry'
  | 'setNativeLinksReady' | 'initialEmailLink' | 'validatedBrowserSession' | 'setChallenge' | 'setCode' | 'setEmailRequested'
  | 'nativeLinksReady' | 'emailEntry' | 'checkingCookie'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'activeSessionRef' | 'setPushTarget' | 'draftWrites' | 'lock' | 'foreground'>
  & Pick<ReturnType<typeof createAppProfileActions>, 'readProfile' | 'saveName'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'changeScope'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'setSession' | 'ready'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy' | 'setNotice'>
  & Pick<ReturnType<typeof useAppRequests>, 'perform'>;

export function useAppEmailLinks({
  emailProof, emailEntryRef, authEpoch, authHeldRef, activeSessionRef, cookieCheck, setCheckingCookie, setAppLink, setPushTarget, setEmailEntry,
  readProfile, saveReadGroup, load, navigate, setNativeLinksReady, initialEmailLink, draftWrites, session, push, changeScope, setSession,
  validatedBrowserSession, setChallenge, setCode, setEmailRequested, ready, nativeLinksReady, busy, lock, foreground, emailEntry, perform,
  setNotice, checkingCookie, saveName,
}: Inputs) {
  function beginEmailLink(link: EmailLink) {
    const previous = emailProof.current;
    if (emailEntryRef.current && previous?.id === link.id && (previous.proof === link.proof || emailEntryRef.current.phase !== 'opening'
      && !previous.proof)) return;
    authEpoch.current++; authHeldRef.current = true; activeSessionRef.current = null;
    emailProof.current = link; cookieCheck.current = false; setCheckingCookie(false); setAppLink(current => current && 'groupInviteToken' in current
      ? current : null); setPushTarget(null);
    void pauseAccountRequests();
    const next: EmailEntry = { id: link.id, phase: 'opening', error: '', sent: false };
    emailEntryRef.current = next; setEmailEntry(next);
  }
  function queueCookieCheck(force = false) {
    if (Platform.OS !== 'web' || authHeldRef.current && !force) return;
    if (force) {
      authEpoch.current++;
      const entry = emailEntryRef.current;
      if (entry) { const next: EmailEntry = { ...entry, phase: 'opening', error: '', sent: false }; emailEntryRef.current = next; setEmailEntry(next); }
    }
    cookieCheck.current = true; authHeldRef.current = true; activeSessionRef.current = null;
    setCheckingCookie(true); void pauseAccountRequests();
  }
  async function openEmailTarget(active: Session, target: EmailTarget, epoch: number) {
    await readProfile(active);
    if (epoch !== authEpoch.current) return;
    if (target.kind === 'group') {
      let group = await fetchGroup(active, target.group_id);
      if (epoch !== authEpoch.current || activeSessionRef.current?.token !== active.token) return;
      group = await withBill(active, group, target.expense_id);
      if (epoch !== authEpoch.current || activeSessionRef.current?.token !== active.token) return;
      if (!await saveReadGroup(active, group, () => epoch === authEpoch.current)) return; await load(accountOwner(active));
      if (epoch !== authEpoch.current || activeSessionRef.current?.token !== active.token) return;
      navigate(target.expense_id ? 'expenseDetail' : 'group', { groupId: group.id, expenseId: target.expense_id ?? null,
        tab: group.is_direct ? 'Friends' : 'Groups' });
    } else navigate('home', { tab: 'Groups' });
    if (epoch === authEpoch.current) { forgetEmailProof(); emailProof.current = null; emailEntryRef.current = null; setEmailEntry(null); }
  }
  useEffect(() => {
    if (Platform.OS !== 'web') return startNativeLinks(Linking, value => {
      if (value.kind === 'email') beginEmailLink(value.link);
      else { if ('groupInviteToken' in value.target) void saveGroupInvite(value.target.groupInviteToken).catch(() => {}); setAppLink(value.target); }
    }, () => { void savedGroupInvite().then(token => { if (token && groupInviteToken('#token=' + encodeURIComponent(token))) setAppLink(current => current
      ?? { groupInviteToken: token }); }).catch(() => {}).finally(() => setNativeLinksReady(true)); });
    if (initialEmailLink.current) void pauseAccountRequests();
    const unsubscribe = subscribeEmailLinks(beginEmailLink);
    const changed = (event: StorageEvent) => {
      if (event.key !== 'merosplit.web.session') return;
      try { if (event.newValue && JSON.parse(event.newValue).token === activeSessionRef.current?.token) return;
        } catch { /* Revalidate rather than trust malformed metadata. */ }
      queueCookieCheck(true);
    };
    window.addEventListener('storage', changed);
    return () => { unsubscribe(); window.removeEventListener('storage', changed); };
  }, []);
  async function finishEmailLink(entry: EmailEntry | null, epoch: number) {
    await pauseAccountRequests(); await draftWrites.current;
    if (epoch !== authEpoch.current) return;
    if (cookieCheck.current) {
      const active = await savedSession();
      if (epoch !== authEpoch.current) return;
      const prior = session;
      if (active?.token !== prior?.token) { await push.clear(); await clearMediaPreviews(); changeScope(active); }
      else { activeSessionRef.current = active; setSession(active); }
      validatedBrowserSession.current = active?.token ?? '';
      cookieCheck.current = false; setCheckingCookie(false);
      if (!entry || !active || active.userId !== prior?.userId || active.baseUrl !== prior.baseUrl) {
        // A later account change supersedes this tab's unfinished link or Name step.
        forgetEmailProof(); initialEmailLink.current = null; emailProof.current = null; emailEntryRef.current = null; setEmailEntry(null);
        authHeldRef.current = false; resumeAccountRequests();
        return;
      }
    }
    if (!entry?.id) throw new Error('This link has expired or was already used.');
    const proof = emailProof.current?.id === entry.id ? emailProof.current.proof : null;
    const prior = Platform.OS === 'web' ? session : await savedSession();
    if (epoch !== authEpoch.current) return;
    let checkedProof = proof;
    if (proof) {
      let inspection: EmailLinkInspection;
      try {
        inspection = Platform.OS === 'web' ? await inspectEmailLink(API_URL, entry.id, proof)
          : await inspectNativeEmailLink(API_URL, entry.id, proof, prior ?? undefined);
      } catch (error) {
        // A consumed link can only resume its already authenticated recipient.
        // Do not exchange the bearer after a failed preview.
        if (!(error instanceof EmailLinkError || error instanceof NativeEmailLinkError) || error.status !== 400
          || entry.switchFromUserId !== undefined) throw error;
        checkedProof = null;
      }
      if (epoch !== authEpoch.current) return;
      if (checkedProof) {
        if (entry.switchFromUserId !== undefined
          && entry.switchFromUserId !== inspection!.currentUserId) throw new Error('Your account changed. Open this link again.');
        if (inspection!.currentUserId !== null && inspection!.currentUserId !== inspection!.userId && entry.switchFromUserId === undefined) {
          const next: EmailEntry = { ...entry, phase: 'switch', inspection: inspection! };
          emailEntryRef.current = next; setEmailEntry(next);
          return;
        }
      }
    }
    const result = Platform.OS === 'web'
      ? await resolveEmailLink(API_URL, { id: entry.id, proof: checkedProof }, () => epoch === authEpoch.current, entry.switchFromUserId)
      : await resolveNativeEmailLink(API_URL, { id: entry.id, proof: checkedProof }, () => epoch === authEpoch.current, prior ?? undefined, undefined,
        entry.switchFromUserId);
    if (!result || epoch !== authEpoch.current) return;
    await saveSession(result.session);
    if (epoch !== authEpoch.current) return;
    if (result.session.token !== prior?.token) await push.clear();
    await clearMediaPreviews(); setPushTarget(null);
    if (epoch !== authEpoch.current) return;
    validatedBrowserSession.current = result.session.token; changeScope(result.session); setChallenge(null); setCode(''); setEmailRequested(false);
    forgetEmailProof(); initialEmailLink.current = null; emailProof.current = { id: entry.id, proof: null };
    const next: EmailEntry = { ...entry, phase: result.needsName ? 'name' : 'target', target: result.target };
    emailEntryRef.current = next; setEmailEntry(next); cookieCheck.current = false; setCheckingCookie(false); resumeAccountRequests();
    if (!result.needsName) await openEmailTarget(result.session, result.target, epoch);
  }
  useEffect(() => {
    if (!ready || !nativeLinksReady || busy || lock.current || !foreground || Platform.OS === 'web' && document.visibilityState !== 'visible') return;
    const entry = emailEntry;
    if (entry?.phase !== 'opening' && !cookieCheck.current) return;
    const epoch = authEpoch.current;
    void perform(() => finishEmailLink(entry, epoch), false).catch(error => {
      if (epoch !== authEpoch.current) return;
      cookieCheck.current = false; setCheckingCookie(false);
      // An expired or used link opens the current page when signed in, otherwise sign-in. No error screen.
      if (entry && (error instanceof EmailLinkError || error instanceof NativeEmailLinkError) && error.status < 500 && error.status !== 429) leaveEmailLink();
      else if (entry) { const next: EmailEntry = { ...(emailEntryRef.current ?? entry), phase: 'error', error: error instanceof ApiError && [403,
        404].includes(error.status) ? 'This page is not available.' : error instanceof Error ? error.message : 'Could not connect. Try again.',
        sent: false }; emailEntryRef.current = next; setEmailEntry(next); }
      else { authHeldRef.current = false; resumeAccountRequests(); setNotice('Could not check this account. Refresh to try again.', 'error'); }
    });
  }, [ready, nativeLinksReady, busy, foreground, emailEntry?.phase, emailEntry?.id, checkingCookie]);
  async function finishEmailName(name: string) {
    const entry = emailEntryRef.current, active = session, epoch = authEpoch.current;
    if (!entry?.target || !active) throw new Error('Open the email link again.');
    await saveName(name, true);
    if (epoch !== authEpoch.current) return;
    const next: EmailEntry = { ...entry, phase: 'target' }; emailEntryRef.current = next; setEmailEntry(next);
    try { await perform(() => openEmailTarget(activeSessionRef.current ?? active, entry.target!, epoch), false); }
    catch (error) { if (epoch === authEpoch.current) { const failed: EmailEntry = { ...entry, phase: 'error', error: error instanceof ApiError && [403,
      404].includes(error.status) ? 'This page is not available.' : 'Could not open this page. Try again.', sent: false }; emailEntryRef.current = failed;
      setEmailEntry(failed); } }
  }
  async function renewCurrentEmailLink() {
    const entry = emailEntryRef.current;
    if (!entry?.id) return;
    await perform(async () => { await (Platform.OS === 'web' ? renewEmailLink : renewNativeEmailLink)(API_URL,
      entry.id!); if (emailEntryRef.current?.id === entry.id) setEmailEntry({ ...entry, error: '', sent: true }); },
      false).catch(() => { if (emailEntryRef.current?.id === entry.id) setEmailEntry({ ...entry, error: 'Could not send a new link. Try again.',
      sent: false }); });
  }
  function retryEmailLink() { const entry = emailEntryRef.current; if (entry) setEmailEntry({ ...entry, phase: 'opening', error: '', sent: false }); }
  function confirmAccountSwitch() {
    const entry = emailEntryRef.current;
    if (busy || entry?.phase !== 'switch' || !entry.inspection?.currentUserId) return;
    const next: EmailEntry = { ...entry, phase: 'opening', switchFromUserId: entry.inspection.currentUserId };
    emailEntryRef.current = next; setEmailEntry(next);
  }
  function cancelAccountSwitch() {
    if (busy) return;
    authEpoch.current++;
    forgetEmailProof(); initialEmailLink.current = null; emailProof.current = null; emailEntryRef.current = null; setEmailEntry(null);
    authHeldRef.current = false; activeSessionRef.current = session;
    resumeAccountRequests(); queueCookieCheck();
  }
  function leaveEmailLink() {
    if (session && !emailEntryRef.current?.target) { cancelAccountSwitch(); return; }
    forgetEmailProof(); initialEmailLink.current = null; emailProof.current = null; emailEntryRef.current = null; setEmailEntry(null);
    authHeldRef.current = false; resumeAccountRequests(); queueCookieCheck();
  }
  return {
    queueCookieCheck, finishEmailName, renewCurrentEmailLink, retryEmailLink, confirmAccountSwitch, cancelAccountSwitch, leaveEmailLink,
  };
}
