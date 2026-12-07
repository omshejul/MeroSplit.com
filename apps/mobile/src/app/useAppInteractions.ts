import { hasOpenDialogs } from '../KeyboardDialog';
import { type RouteParams, type Screen } from '../routes';
import { AppState } from 'react-native';
import { accountOwner } from '../api';
import useAppUpdates from '../useAppUpdates';
import { restartForUpdate } from '../appUpdate';
import { flushChatWrites } from '../billChat';
import { API_URL } from './appConfig';
import { useRef } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppLedgerView } from './useAppLedgerView';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'screen' | 'tab' | 'ready' | 'session' | 'expired' | 'syncing' | 'storageError' | 'reviewCommand' | 'online' | 'navigation'
>
  & Pick<ReturnType<typeof useAppFeedback>, 'feedbackOpen' | 'busy' | 'reading' | 'pulling' | 'opening' | 'setNotice'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'alertOpen' | 'newPersonInvite' | 'upiSetup' | 'foreground' | 'pushInvitationOpen' | 'returnAttemptId' | 'returns' | 'pushTarget'
  | 'activeSessionRef' | 'lock' | 'draftWrites' | 'profileRevision' | 'scroll' | 'setViewport'
>
  & Pick<ReturnType<typeof useAppAuthState>, 'appLink' | 'authHeld' | 'emailEntry' | 'authEpoch' | 'authHeldRef'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'notices'>;

export function useAppInteractions({
  screen, tab, feedbackOpen, alertOpen, appLink, newPersonInvite, upiSetup, ready, session, expired, authHeld, foreground, busy, syncing, reading,
  pulling, storageError, emailEntry, pushInvitationOpen, returnAttemptId, returns, reviewCommand, pushTarget, activeSessionRef, authEpoch, lock,
  authHeldRef, draftWrites, online, opening, profileRevision, notices, scroll, setViewport, setNotice, navigation,
}: Inputs) {
  const updateSafe = useRef(false);
  const profilePromptSafe = useRef(false);
  profilePromptSafe.current = screen === 'home' && tab === 'Groups' && !feedbackOpen && !alertOpen && !appLink && !newPersonInvite && !upiSetup;
  updateSafe.current = ready && !!session && !expired && !authHeld && foreground && screen === 'home'
    && !busy && !syncing && !reading && !pulling && !storageError && !appLink && !emailEntry && !feedbackOpen && !alertOpen && !upiSetup
    && !pushInvitationOpen && !returnAttemptId && !returns.length && !reviewCommand && !newPersonInvite && !pushTarget;
  async function restartUpdate(reload: () => Promise<void>) {
    const active = activeSessionRef.current, epoch = authEpoch.current;
    await restartForUpdate({ lock, reload,
      safe: () => updateSafe.current && !hasOpenDialogs() && AppState.currentState === 'active' && !authHeldRef.current
        && !!active && activeSessionRef.current?.token === active.token && authEpoch.current === epoch,
      flushWrites: async () => { await draftWrites.current; await flushChatWrites(accountOwner(active!)); },
    });
  }
  const appUpdates = useAppUpdates({ baseUrl: session?.baseUrl ?? API_URL, enabled: ready && !!session && !expired && !authHeld, online, foreground,
    safe: updateSafe.current, busy, onRestart: restartUpdate });
  function engage() { appUpdates.engage(); opening.current = null; ++profileRevision.current; notices.engage(); }
  function measureViewport() { scroll.current?.measureInWindow((x, y, width, height) => setViewport({ x, y, width, height })); }
  function navigate(value: Screen, params?: RouteParams) { setNotice(''); navigation.go(value, params); }
  return {
    profilePromptSafe, appUpdates, engage, measureViewport, navigate,
  };
}
