import { useLinkedProviders } from '../useLinkedProviders';
import { usePushNotifications } from '../PushSettings';
import { useNotificationChannels } from '../useNotificationChannels';
import { useEffect } from 'react';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';

type Inputs = Pick<ReturnType<typeof useAppAuthState>, 'authPending' | 'authHeldRef' | 'authHeld'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'ready' | 'online' | 'expired' | 'screen' | 'tab'>
  & Pick<ReturnType<typeof useAppAccountState>, 'setPushTarget' | 'lock' | 'suppressPush' | 'foreground'>
  & {
  syncQuietly: () => void;
};

export function useAppNotifications({
  authPending, session, setPushTarget, ready, authHeldRef, lock, syncQuietly, suppressPush, foreground, online, expired, authHeld, screen, tab,
}: Inputs) {
  const notificationChannels = useNotificationChannels(authPending ? null : session);
  const push = usePushNotifications(authPending ? null : session, {
    onOpen: async target => { if (session) setPushTarget({ token: session.token, target }); },
    onForeground: async () => { if (ready && session && !authHeldRef.current && !lock.current) syncQuietly(); },
    shouldSuppress: data => suppressPush.current(data),
  }, notificationChannels);
  const providerConnections = useLinkedProviders(authPending ? null : session, ready && foreground && online && !expired && !authHeld);
  useEffect(() => { if (session && screen === 'signInMethods') providerConnections.refresh(); }, [session?.token, screen, tab]);
  return {
    notificationChannels, push, providerConnections,
  };
}
