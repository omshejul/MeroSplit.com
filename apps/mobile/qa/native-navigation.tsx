import React, { useEffect } from 'react';
import Stack, { useAppNavigation as useNavigation, webLinking } from '../src/AppStack';
import { scenario } from './native-entry';

export { NavigationContainer, webLinking } from '../src/AppStack';

let navigation: ReturnType<typeof useNavigation>['ref'] | undefined;
export function useAppNavigation() {
  const value = useNavigation();
  navigation = value.ref;
  return value;
}

export default function AppStack(props: React.ComponentProps<typeof Stack>) {
  useEffect(() => {
    if (props.initialScreen !== 'home' || scenario.route.includes('/invite/join#')) return;
    const state = webLinking.getStateFromPath(scenario.route, webLinking.config);
    const timer = setTimeout(() => {
      if (state && navigation?.isReady()) navigation.resetRoot(state);
    }, 100);
    return () => clearTimeout(timer);
  }, [props.scope, props.initialScreen]);
  return <Stack {...props} />;
}
