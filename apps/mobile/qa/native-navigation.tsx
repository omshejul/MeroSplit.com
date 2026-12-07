import React, { useEffect } from 'react';
import Stack, { useAppNavigation as useNavigation, webLinking } from '../src/AppStack';
import { markScenarioReady, scenario } from './native-entry';

export { NavigationContainer, webLinking } from '../src/AppStack';

let navigation: ReturnType<typeof useNavigation>['ref'] | undefined;
export function useAppNavigation() {
  const value = useNavigation();
  navigation = value.ref;
  return value;
}

export default function AppStack({ qaReady, ...props }: React.ComponentProps<typeof Stack> & { qaReady?: boolean }) {
  useEffect(() => {
    if (!qaReady) return;
    const activeScenario = scenario;
    const destination = activeScenario.route.includes('/invite/join#') ? '/app' : activeScenario.route;
    const state = webLinking.getStateFromPath(destination, webLinking.config);
    if (!state) throw new Error(`Unknown QA navigation route: ${destination}`);
    let timer: ReturnType<typeof setTimeout>;
    function navigate() {
      if (activeScenario !== scenario) return;
      if (navigation?.isReady()) {
        navigation.resetRoot(state);
        timer = setTimeout(() => { if (activeScenario === scenario) markScenarioReady(); }, 100);
      } else {
        timer = setTimeout(navigate, 25);
      }
    }
    timer = setTimeout(navigate, 25);
    return () => clearTimeout(timer);
  }, [qaReady, props.scope]);
  return <Stack {...props} />;
}
