import { useLoading } from './LoadingOverlay';
import KeyboardDialog, { Dialog, CancelDialogActions } from './KeyboardDialog';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { NavigationContainer, StackActions, getPathFromState, getStateFromPath, useIsFocused, useNavigationContainerRef, usePreventRemove,
  type NavigationAction } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';

import { Button, radii, useUI } from './ui';
import { ScreenDraftDiscard, ScreenRemovalLock, type DraftDiscard } from './screenRemoval';
import { contentRoute, destination, routeParents, routePaths, sameRoute, screenNames, type AppRoute, type RouteParams, type Routes,
  type Screen } from './routes';
import { NativeSheetProvider, NativeSheetScreen } from './NativeSheet';

export { NavigationContainer };
const Stack = createNativeStackNavigator<Routes>();
const initial: AppRoute = { name: 'home', params: { tab: 'Groups' } };
type AppAction = NavigationAction & { appNavigation?: true };
type RenderScreen = (route: AppRoute, focused: boolean, onQueued: () => void) => React.ReactNode;
const SceneContext = createContext<{ render: RenderScreen; blocked: boolean }>({ render: () => null, blocked: false });

export const webLinking = {
  enabled: Platform.OS === 'web', prefixes: [], config: { screens: routePaths },
  getPathFromState(state: Parameters<typeof getPathFromState>[0], options: Parameters<typeof getPathFromState>[1]) {
    const routes = state.routes.map(route => {
      if (!route.params || !('initialParticipantIds' in route.params)) return route;
      const { initialParticipantIds, ...params } = route.params;
      return { ...route, params };
    });
    return getPathFromState({ ...state, routes } as typeof state, options);
  },
  getStateFromPath(path: string, options: Parameters<typeof getStateFromPath>[1]) {
    const parsed = getStateFromPath<Routes>(path, options);
    if (!parsed) return parsed;
    const entry = parsed.routes[parsed.index ?? parsed.routes.length - 1] as AppRoute;
    const route: AppRoute = entry.params?.tab === 'Account'
      ? { ...entry, name: entry.name === 'home' ? 'profile' : entry.name, params: { ...entry.params, tab: 'Groups' } }
      : entry;
    const parents = routeParents(route);
    return { ...parsed, routes: [...parents, route], index: parents.length };
  },
};

export function useAppNavigation() {
  const ref = useNavigationContainerRef<Routes>();
  const subscribe = useCallback((listener: () => void) => ref.addListener('state', listener), [ref]);
  const state = useSyncExternalStore(subscribe, () => ref.current?.getRootState(), () => undefined);
  const route: AppRoute = state ? contentRoute(state) : initial;
  const afterSheet = useRef<{ name: Screen; params?: RouteParams; ownerKey?: string } | null>(null);
  useEffect(() => {
    if (!afterSheet.current || !state || state.routes[state.index].name === 'sheet') return;
    const target = afterSheet.current; afterSheet.current = null;
    // A replaced account/navigation scope must never replay a previous sheet's action.
    if (contentRoute(state).key === target.ownerKey) go(target.name, target.params);
  }, [state]);
  function go(name: Screen, params?: RouteParams) {
    if (!ref.isReady()) return;
    const current = ref.getRootState();
    if (!current) return;
    if (current.routes[current.index].name === 'sheet') {
      afterSheet.current = { name, params, ownerKey: contentRoute(current).key };
      ref.dispatch({ ...StackActions.pop(1), appNavigation: true } as AppAction);
      return;
    }
    const from = current.routes[current.index] as AppRoute;
    if (from.name === 'expenseDetail' && from.params?.activityEditId && name !== 'expenseDetail') {
      ref.dispatch({ type: 'SET_PARAMS', source: from.key, payload: { params: { activityEditId: undefined } } });
    }
    const target = destination(from, name, params);
    if (target.params?.revealRecord) {
      target.params.revealRequest = from.key;
      const index = current.routes.findIndex(value => sameRoute(value as AppRoute, target));
      if (index >= 0) {
        const group = current.routes[index];
        // Keep the mounted group and remove the detail screens above it.
        ref.dispatch({ type: 'RESET', payload: { ...current, index, routes: [
          ...current.routes.slice(0, index), { ...group, params: target.params },
        ] }, appNavigation: true } as AppAction);
        return;
      }
    }
    if (name === 'home' && current.routes[current.index].name === 'home') {
      ref.dispatch({ type: 'SET_PARAMS', payload: { params: target.params }, source: current.routes[current.index].key, appNavigation: true } as AppAction);
      return;
    }
    const index = current.routes.findLastIndex(value => sameRoute(value as AppRoute, target));
    if (index >= 0) {
      ref.dispatch({ ...StackActions.popTo(name, target.params), appNavigation: true } as AppAction);
    } else {
      const parents = routeParents(target), parent = parents.at(-1);
      if (!parent || sameRoute(current.routes[current.index] as AppRoute, parent)
        || current.routes[0].name === 'home' && (current.routes[0].params as RouteParams)?.tab === 'Activity' && !current.routes.some(route =>
          route.name === 'group') && ['expenseDetail', 'paymentDetail', 'billChat'].includes(name)) {
        ref.dispatch({ ...StackActions.push(name, target.params), appNavigation: true } as AppAction);
      } else {
        // Link/notification entry has a real parent stack even when opened cold.
        const routes = parents.map(parent => current.routes.find(value => sameRoute(value as AppRoute, parent)) ?? parent);
        ref.dispatch({ type: 'RESET', payload: { index: routes.length, routes: [...routes, target] }, appNavigation: true } as AppAction);
      }
    }
  }
  function back(signedIn: boolean) {
    if (!ref.isReady()) return;
    if (ref.canGoBack()) ref.goBack();
    else {
      const current = ref.getCurrentRoute() as AppRoute;
      go(routeParents(current).at(-1)?.name ?? (signedIn ? 'home' : 'login'));
    }
  }
  function complete(name: Screen, params?: RouteParams) {
    const current = ref.getRootState();
    if (current && contentRoute(current).key === route.key) go(name, params);
  }
  return { ref, route, go, back, complete };
}

function RouteScene({ route, navigation }: NativeStackScreenProps<Routes, Screen>) {
  const { render, blocked } = useContext(SceneContext), focused = useIsFocused();
  const [localBlocked, setLocalBlocked] = useState(false), [pending, setPending] = useState<NavigationAction | null>(null);
  const [discarding, setDiscarding] = useState(false), discardLock = useRef(false);
  useLoading(discarding);
  const [deferred, setDeferred] = useState<NavigationAction | null>(null);
  const [queued, setQueued] = useState(false), committed = useRef(false), draftDiscard: DraftDiscard = useRef<(() => Promise<boolean>) | null>(null);
  const onQueued = useCallback(() => { committed.current = true; setQueued(true); }, []);
  const draft = route.name === 'expense' && !queued;
  useEffect(() => {
    if (!deferred) return;
    if (!focused || !navigation.isFocused()) { setDeferred(null); return; }
    if (blocked || localBlocked || discarding) return;
    setDeferred(null);
    if (draft && !committed.current && draftDiscard.hasDraft !== false) setPending(deferred);
    else navigation.dispatch(deferred);
  }, [deferred, blocked, localBlocked, discarding, draft, focused, navigation]);
  usePreventRemove(blocked || localBlocked || discarding || draft, ({ data }) => {
    if (blocked || localBlocked || discarding) {
      // Completion and link actions share the same locks. Replay only while
      // this scene is still current, after its form and app work have settled.
      if ((data.action as AppAction).appNavigation) setDeferred(data.action);
      return;
    }
    if (!draft || committed.current || draftDiscard.hasDraft === false) { navigation.dispatch(data.action); return; }
    setPending(data.action);
  });
  return <ScreenRemovalLock.Provider value={setLocalBlocked}><ScreenDraftDiscard.Provider value={draftDiscard}>
    {render(route, focused, onQueued)}
    <KeyboardDialog label="Discard draft" visible={!!pending} dismissable={!discarding} onDismiss={() => { if (!discardLock.current) setPending(null); }}>

        <Dialog.Title>Do you want to discard the draft?</Dialog.Title>
        <CancelDialogActions disabled={blocked || localBlocked || discarding} onCancel={() => { if (!discardLock.current) setPending(null); }}>
          <Button title="Discard" kind="destructive" icon="remove" disabled={blocked || localBlocked || discarding} onPress={() => {
            if (!pending || blocked || localBlocked || discardLock.current) return;
            discardLock.current = true; setDiscarding(true);
            void (async () => {
              try {
                if (await draftDiscard.current?.() !== false && navigation.isFocused()) navigation.dispatch(pending);
                setPending(null);
              } finally { discardLock.current = false; setDiscarding(false); }
            })();
          }} />
        </CancelDialogActions>

    </KeyboardDialog>
  </ScreenDraftDiscard.Provider></ScreenRemovalLock.Provider>;
}

export default function AppStack({ render, blocked, initialScreen, scope }: { render: RenderScreen; blocked: boolean; initialScreen: Screen; scope: string }) {
  const { palette, motion } = useUI();
  const sheetOptions = {
    presentation: Platform.OS === 'web' ? 'transparentModal' as const : 'formSheet' as const,
    sheetAllowedDetents: [0.65, 0.9], sheetGrabberVisible: true, sheetCornerRadius: radii.sheet,
    contentStyle: { backgroundColor: Platform.OS === 'web' ? 'transparent' : palette.surface },
  };
  return (
    <NativeSheetProvider>
      <SceneContext.Provider value={{ render, blocked }}>
        <Stack.Navigator screenOptions={{
          headerShown: false, contentStyle: { backgroundColor: palette.background },
          animation: motion.enabled ? 'default' : 'none', gestureEnabled: !blocked,
        }}>
          <Stack.Group navigationKey={scope}>
            {[initialScreen, ...screenNames.filter(name => name !== initialScreen && name !== 'sheet')].map(name => (
              <Stack.Screen key={name} name={name} initialParams={{ tab: 'Groups' }}
                component={RouteScene} options={name === 'expenseIcon' ? sheetOptions : undefined} />
            ))}
            <Stack.Screen name="sheet" component={SheetScene} options={{ ...sheetOptions, sheetAllowedDetents: 'fitToContents' }} />
          </Stack.Group>
        </Stack.Navigator>
      </SceneContext.Provider>
    </NativeSheetProvider>
  );
}

function SheetScene(props: NativeStackScreenProps<Routes, 'sheet'>) {
  return <NativeSheetScreen {...props} blocked={useContext(SceneContext).blocked} />;
}
