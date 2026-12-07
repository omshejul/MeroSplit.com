import { Platform } from 'react-native';
import { requestEmailCode, confirmEmailCode } from '../api';
import { saveSession } from '../native';
import { type GoogleAuthenticate, type GoogleProcess } from '../googleSignIn';
import { requestEmailLink } from '../emailLinkApi';
import { pauseAccountRequests, resumeAccountRequests } from '../accountRequests';
import { readBrowserSession } from '../browserAuth';
import { clearMediaPreviews } from '../media';
import type { Session } from '../types';
import { API_URL } from './appConfig';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppPushRouting } from './useAppPushRouting';
import type { useAppNotifications } from './useAppNotifications';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppAuthState>,
  | 'email' | 'setEmailRequested' | 'setChallenge' | 'setCode' | 'setRetryAt' | 'setClock' | 'challenge' | 'authEpoch' | 'authHeldRef'
  | 'setCheckingCookie' | 'code' | 'validatedBrowserSession' | 'emailEntryRef'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'activeSessionRef' | 'draftWrites'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'session'>
  & Pick<ReturnType<typeof useAppPushRouting>, 'endPushSession'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push' | 'providerConnections'>
  & Pick<ReturnType<typeof useAppStorageView>, 'changeScope'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'syncAccount'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice'>;

export function createAppSignInActions({
  email, setEmailRequested, setChallenge, setCode, setRetryAt, setClock, challenge, authEpoch, authHeldRef, activeSessionRef, setCheckingCookie,
  draftWrites, code, session, endPushSession, push, validatedBrowserSession, changeScope, syncAccount, emailEntryRef, providerConnections,
  setNotice,
}: Inputs) {
  async function sendSignInLink() {
    const value = await requestEmailLink(API_URL, email);
    setEmailRequested(true); setChallenge(value); setCode(''); setRetryAt(Date.now() + value.retryAfter * 1000); setClock(Date.now());
  }
  async function sendSignInCode() {
    setEmailRequested(false);
    const value = await requestEmailCode(API_URL, email);
    setChallenge(value); setRetryAt(Date.now() + value.retryAfter * 1000); setCode(''); setClock(Date.now());
  }
  async function finishSignIn() {
    if (!challenge) return;
    const intendedEmail = email.trim().toLowerCase();
    const epoch = ++authEpoch.current;
    if (Platform.OS === 'web') { authHeldRef.current = true; activeSessionRef.current = null; setCheckingCookie(true); await pauseAccountRequests(); }
    try {
      await draftWrites.current;
      if (epoch !== authEpoch.current) return;
      let value: Session;
      try { value = await confirmEmailCode(API_URL, challenge.challengeId, code); }
      catch (error) {
        if (Platform.OS !== 'web' || epoch !== authEpoch.current) throw error;
        // An accepted response can be lost after its cookie reached the browser.
        const current = await readBrowserSession(API_URL, null);
        if (!current || current.email.toLowerCase() !== intendedEmail) throw error;
        value = current;
      }
      if (epoch !== authEpoch.current) return;
      await saveSession(value);
      if (epoch !== authEpoch.current) return;
      if (session && session.token !== value.token) { if (Platform.OS !== 'web') await endPushSession(session); else await push.clear();
        await clearMediaPreviews(); }
      if (epoch !== authEpoch.current) return;
      validatedBrowserSession.current = value.token; changeScope(value); setChallenge(null); setCode('');
      if (Platform.OS === 'web') { resumeAccountRequests(); setCheckingCookie(false); authHeldRef.current = false; }
      await syncAccount(value);
    } finally {
      if (Platform.OS === 'web' && epoch === authEpoch.current && !emailEntryRef.current) { authHeldRef.current = false; setCheckingCookie(false);
        resumeAccountRequests(); }
    }
  }
  async function finishGoogleSignIn(process: GoogleProcess, authenticate: GoogleAuthenticate, provider = 'Google') {
    const active = activeSessionRef.current;
    if (process === 'connect' && !active) throw new Error('Your signed-in account changed. Try again.');
    const epoch = process === 'login' ? ++authEpoch.current : authEpoch.current;
    const current = () => epoch === authEpoch.current && activeSessionRef.current?.token === active?.token;
    if (process === 'login' && Platform.OS === 'web') { authHeldRef.current = true; setCheckingCookie(true); await pauseAccountRequests(); }
    try {
      await draftWrites.current;
      if (!current()) return;
      const value = await authenticate(current);
      if (!value || !current()) return;
      if (process === 'connect') { providerConnections.refresh(); setNotice(`${provider} connected.`, 'success'); return; }
      await saveSession(value);
      if (!current()) return;
      if (active && active.token !== value.token) { if (Platform.OS !== 'web') await endPushSession(active); else await push.clear();
        await clearMediaPreviews(); }
      if (!current()) return;
      validatedBrowserSession.current = value.token; changeScope(value); setChallenge(null); setCode('');
      if (Platform.OS === 'web') { resumeAccountRequests(); setCheckingCookie(false); authHeldRef.current = false; }
      await syncAccount(value);
    } finally {
      if (Platform.OS === 'web' && process === 'login' && epoch === authEpoch.current && !emailEntryRef.current) { authHeldRef.current = false;
        setCheckingCookie(false); resumeAccountRequests(); }
    }
  }
  return {
    sendSignInLink, sendSignInCode, finishSignIn, finishGoogleSignIn,
  };
}
