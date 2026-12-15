import { BackHandler } from 'react-native';
import { useEffect } from 'react';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAuthState } from './useAppAuthState';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'screen' | 'navigation' | 'session' | 'methodsRow'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeldRef'>;

export function useAppBackNavigation({ screen, navigation, session, methodsRow, authHeldRef }: Inputs) {
  function back() {
    navigation.back(!!session);
    if (screen === 'signInMethods') requestAnimationFrame(() => methodsRow.current?.focus());
  }
  useEffect(() => {
    const event = BackHandler.addEventListener('hardwareBackPress', () => authHeldRef.current);
    return () => event.remove();
  }, [authHeldRef]);
  return { back };
}
