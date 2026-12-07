import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import * as routes from '../src/routes.ts';

// Real router/state and URL codec, with only the native rendering boundary supplied.
export const native = createRequire(import.meta.url).resolve('@react-navigation/native/package.json');

export const core = createRequire(native).resolve('@react-navigation/core/package.json');

export const { StackRouter, StackActions, CommonActions } = await import(pathToFileURL(createRequire(core).resolve('@react-navigation/routers')).href);

export const { getStateFromPath } = await import(pathToFileURL(join(dirname(core), 'lib/module/getStateFromPath.js')).href);

export const source = ts.createSourceFile(
  'AppStack.tsx',
  readFileSync(new URL('../src/AppStack.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

export const code = ts.transpile(
  source.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
    .map(node => node.getText(source).replace(/^export (?:default )?/, ''))
    .join('\n'),
  { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
);

export const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }), Fragment: 'Fragment' };

export const nodes = (tree: any): any[] => Array.isArray(tree) ? tree.flatMap(nodes) : tree?.children ? [tree, ...tree.children.flatMap(nodes)] : [];

export function module(env: Record<string, any> = {}) {
  const context = { render: () => null, blocked: false };
  const scope = {
    ...routes,
    React,
    StackActions,
    getStateFromPath,
    Platform: { OS: 'web' },
    createContext: () => context,
    createNativeStackNavigator: () => ({ Navigator: 'Navigator', Screen: 'Screen', Group: 'Group' }),
    useUI: () => ({ palette: {}, motion: { enabled: true } }),
    KeyboardDialog: 'KeyboardDialog',
    DialogFocus: 'DialogFocus',
    Dialog: { Title: 'Title' },
    CancelDialogActions: 'CancelDialogActions',
    Button: 'Button',
    NativeSheetProvider: 'NativeSheetProvider',
    NativeSheetScreen: 'NativeSheetScreen',
    ScreenDraftDiscard: { Provider: 'DraftDiscard' },
    ScreenRemovalLock: { Provider: 'Lock' },
    useCallback: (fn: any) => fn,
    ...env,
  };
  return new Function(
    'env',
    `with(env){ const radii = env.radii ?? { sheet: 24 };` +
    ` const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';` +
    `${code};return {useAppNavigation,RouteScene,AppStack,webLinking};}`,
  )(scope);
}

export function navigationHarness() {
  const router = StackRouter({ initialRouteName: 'home' });
  const config = { routeNames: routes.screenNames, routeParamList: { home: { tab: 'Groups' } }, routeGetIdList: {} };
  let state = router.getInitialState(config), actions: any[] = [], intercept: ((action: any) => void) | undefined;
  const apply = (action: any) => {
    const next = router.getStateForAction(state, action, config);
    if (next) state = next.stale === false ? next : router.getRehydratedState(next, config);
  };
  const ref: any = {
    isReady: () => true,
    addListener: () => () => {},
    getRootState: () => state,
    getCurrentRoute: () => state.routes[state.index],
    canGoBack: () => state.index > 0,
    goBack: () => ref.dispatch(CommonActions.goBack()),
    dispatch: (action: any) => { actions.push(action); if (intercept) intercept(action); else apply(action); },
  };
  ref.current = ref;
  let cursor=0;
  const slots:any[]=[],effects:(()=>void)[]=[];
  const api = module({
    useNavigationContainerRef: () => ref,
    useSyncExternalStore: (_subscribe: any, snapshot: any) => snapshot(),
    useRef:(initial:any)=>slots[cursor++]??={current:initial},
    useEffect:(effect:()=>void)=>effects.push(effect),
  });
  return {
    apply,
    intercept: (handler: (action: any) => void) => { intercept = handler; },
    navigation: () => {cursor=0;const value=api.useAppNavigation();effects.splice(0).forEach(effect=>effect());return value;},
    state: () => state,
    names: () => state.routes.map((route: any) => route.name),
    actions,
    reset: (route: routes.AppRoute) => ref.dispatch(CommonActions.reset({ index: 0, routes: [route] })),
  };
}

export function sceneHarness(
  name: routes.Screen = 'expense',
  accept: (action: any) => void = () => {},
  key = 'exact-form-instance',
  current = () => true,
) {
  let cursor = 0, values: any[] = [], prevent = false, callback: any, focused = true, blocked = false;
  const dispatched: any[] = [], rendered: any[] = [], effects: (() => void)[] = [];
  const dispatch = (action: any) => { dispatched.push(action); accept(action); };
  const navigation = { dispatch, isFocused: () => focused && current() };
  const api = module({
    useEffect: (fn: () => void) => effects.push(fn),
    useState: (initial: any) => { const id = cursor++; if (!(id in values)) values[id] = initial; return [values[id], (value: any) => values[id] = value]; },
    useRef: (initial: any) => values[cursor++] ??= { current: initial },
    useContext: () => ({ render: (...args: any[]) => { rendered.push(args); return { type: 'Form', props: {}, children: [] }; }, blocked }),
    useIsFocused: () => focused,
    usePreventRemove: (enabled: boolean, fn: any) => { prevent = enabled; callback = fn; },
  });
  const route = { key, name, params: { groupId: 'g' } };
  return {
    render: () => { cursor = 0; return api.RouteScene({ route, navigation }); },
    remove: (action: any) => { if (prevent) callback({ data: { action } }); else dispatch(action); },
    dispatched,
    rendered,
    flush: () => effects.splice(0).forEach(fn => fn()),
    blocked: (value: boolean) => { blocked = value; },
    focus: (value: boolean) => { focused = value; },
    prevented: () => prevent,
  };
}
