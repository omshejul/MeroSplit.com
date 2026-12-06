import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { ApiError } from '../src/api.ts';

export const app = ts.createSourceFile(
  'App.tsx',
  readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

export function production(name: string, env: any, source = app) {
  if (name === 'runAccountRefresh')
    env = { groupVersions: { current: '' }, setLiveRevision() {}, readPrefetch: { invalidate() {} }, readScope: () => '', ...env };
  let found: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found, name);
  return new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';${ts.transpile(
        found.getText(source).replace(/^export (?:default )?/, ''),
        { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      )};return ${name}}`,
  )(withSharedUI(env));
}

export const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) };

export function nodes(tree: any): any[] { return Array.isArray(tree) ? tree.flatMap(nodes) : tree?.children ? [tree, ...tree.children.flatMap(nodes)] : []; }

export function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }

export function fixture() {
  const response = deferred<any>(),
    active = { token: 'A' },
    group = { id: 'g', version: 1 };
  const state: any = { busy: false, reading: 0, route: {}, navigations: [], saved: [] };
  const env: any = {
    ApiError,
    appUpdates: { engage() {} },
    session: active,
    selected: { group },
    pending: [],
    lock: { current: false },
    scopeGeneration: { current: 0 },
    browseCurrent: { current: 'route-one' },
    activeSessionRef: { current: active },
    ownerRef: { current: 'owner' },
    owner: 'owner',
    profileRevision: { current: 0 },
    opening: { current: null },
    openRequests: { current: new Map() },
    submissions: { current: new Set() },
    authHeldRef: { current: false },
    navigation: { ref: { getRootState: () => state.route, getCurrentRoute: () => ({ key: state.route.key ?? 'route-one' }) } },
    setBusyRoutes: (v: string[]) => (state.busy = v.length > 0),
    setReading: (v: any) => (state.reading = typeof v === 'function' ? v(state.reading) : v),
    setBusy: (v: boolean) => (state.busy = v),
    setNotice() {},
    setExpired() {},
    publishIfChanged: async () => {},
    withBill: () => response.promise,
    withPayment: () => response.promise,
    getDatabase: async () => ({ withExclusiveTransactionAsync: async (work: any) => work({}) }),
    accountOwner: () => 'owner',
    readVisibleGroup: async () => null,
    saveGroup: async (_db: any, _owner: any, value: any) => state.saved.push(value),
    navigate: (...args: any[]) => state.navigations.push(args),
  };
  env.setSubmission = production('setSubmission', env);
  env.perform = production('perform', env);
  env.background = production('background', env);
  env.browse = production('browse', env);
  env.saveReadGroup = production('saveReadGroup', env);
  return { env, state, response, group };
}
