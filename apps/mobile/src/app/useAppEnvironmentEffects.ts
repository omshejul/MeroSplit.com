import { subscribeConnection } from '../connectivity';
import { AppState, Platform } from 'react-native';
import { storageIsDurable, isOnline } from '../native';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppInteractions } from './useAppInteractions';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'ready' | 'session' | 'expired' | 'commands' | 'pendingFiles' | 'setOnline'>
  & Pick<ReturnType<typeof useAppAccountState>, 'foreground' | 'activityOwner' | 'setForeground'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld' | 'challenge' | 'emailRequested' | 'setClock'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'notices'>
  & Pick<ReturnType<typeof useAppInteractions>, 'measureViewport' | 'engage' | 'navigate'>;

export function useAppEnvironmentEffects({
  ready, session, foreground, expired, authHeld, notices, activityOwner, setForeground, measureViewport, engage, commands, pendingFiles, setOnline,
  navigate, challenge, emailRequested, setClock,
}: Inputs) {
  useEffect(() => { if (ready && session && foreground && !expired && !authHeld) notices.engage(); }, [ready, session?.token, foreground, expired, authHeld]);
  useEffect(() => {
    const update = () => { const active = AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible');
      if (active) activityOwner.current = ''; setForeground(active); if (active) requestAnimationFrame(measureViewport); };
    const listener = AppState.addEventListener('change', update);
    if (Platform.OS === 'web') { document.addEventListener('visibilitychange', update); window.addEventListener('resize',
      measureViewport); window.addEventListener('pointerdown', engage, true); window.addEventListener('keydown', engage, true); }
    return () => { listener.remove(); if (Platform.OS === 'web') { document.removeEventListener('visibilitychange',
      update); window.removeEventListener('resize', measureViewport); window.removeEventListener('pointerdown', engage,
      true); window.removeEventListener('keydown', engage, true); } };
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || storageIsDurable() || !commands.length && !pendingFiles) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [commands.length, pendingFiles]);
  useEffect(() => {
    const update = () => setOnline(isOnline());
    if (Platform.OS !== 'web') return subscribeConnection(update);
    const unsubscribe = subscribeConnection(update);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { unsubscribe(); window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  function openProfile() { navigate('profile'); }
  useEffect(() => {
    if (!challenge && !emailRequested) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge, emailRequested]);
  return {
    openProfile,
  };
}
