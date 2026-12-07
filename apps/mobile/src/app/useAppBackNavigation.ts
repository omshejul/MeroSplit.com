import { BackHandler } from 'react-native';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppAuthState } from './useAppAuthState';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'screen' | 'tab' | 'showArchived' | 'showHidden' | 'setShowArchived' | 'setShowHidden' | 'motion' | 'navigation' | 'session'
  | 'methodsRow'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'homeGroupOffset' | 'owner' | 'ownerRef' | 'scroll'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeldRef'>;

export function useAppBackNavigation({
  screen, tab, showArchived, showHidden, homeGroupOffset, owner, setShowArchived, setShowHidden, ownerRef, scroll, motion, navigation, session,
  methodsRow, authHeldRef,
}: Inputs) {
  function back() {
    if (screen === 'home' && tab === 'Groups' && (showArchived || showHidden)) {
      const y = homeGroupOffset.current.owner === owner ? homeGroupOffset.current.y : 0;
      setShowArchived(false); setShowHidden(false);
      requestAnimationFrame(() => { if (ownerRef.current === owner) scroll.current?.scrollTo({ y, animated: motion.enabled }); });
      return;
    }
    navigation.back(!!session);
    if (screen === 'signInMethods') requestAnimationFrame(() => methodsRow.current?.focus());
  }
  useEffect(() => {
    const event = BackHandler.addEventListener('hardwareBackPress', () => {
      if (authHeldRef.current) return true;
      if (screen === 'home' && tab === 'Groups' && (showArchived || showHidden)) { back(); return true; }
      return false;
    });
    return () => event.remove();
  }, [screen, tab, showArchived, showHidden]);
  return {
    back,
  };
}
