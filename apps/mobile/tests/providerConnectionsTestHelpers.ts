import { readAppSource } from './appSource.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

export function load(name: string, mocks: Record<string, unknown>) {
  const source = readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true });
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', code)(
    (name: string) => {
      if (name === './LoadingOverlay') return { useLoading() {} };
      assert.ok(name in mocks, 'unexpected dependency ' + name);
      return mocks[name];
    },
    module,
    module.exports,
  );
  return module.exports;
}

export const a = { baseUrl: 'https://example.invalid', userId: '1', token: 'session-a', email: 'a@example.invalid' };

export const b = { ...a, userId: '2', token: 'session-b', email: 'b@example.invalid' };

export const response = (providers: string[], auto_link = true) => ({
  auto_link,
  accounts: providers.map((provider, index) => ({
    id: String(index + 1),
    provider,
    uid: provider + '-identity',
    email: provider + '@example.invalid',
    can_disconnect: true,
  })),
});

export const tick = () => new Promise(resolve => setImmediate(resolve));

export function harness() {
  let cursor = 0;
  const values: any[] = [], deps: any[] = [], cleanups: any[] = [], effects: any[] = [], calls: any[] = [];
  const react = {
    useState(initial: any) {
      const slot = cursor++;
      if (!(slot in values)) values[slot] = initial;
      return [values[slot], (next: any) => { values[slot] = typeof next === 'function' ? next(values[slot]) : next; }];
    },
    useRef(initial: any) { const slot = cursor++; return values[slot] ??= { current: initial }; },
    useCallback(callback: any, next: any[]) {
      const slot = cursor++;
      if (!deps[slot] || next.some((value, i) => value !== deps[slot][i])) { deps[slot] = next; values[slot] = callback; }
      return values[slot];
    },
    useEffect(effect: any, next: any[]) {
      const slot = cursor++;
      if (!deps[slot] || next.some((value, i) => value !== deps[slot][i])) {
        deps[slot] = next;
        effects.push(() => { cleanups[slot]?.(); cleanups[slot] = effect(); });
      }
    },
  };
  const reader = load('src/linkedProviders.ts', {
    './api': {
      cachedRead: () => undefined,
      invalidateRead() {},
      rememberRead() {},
      request: (session: unknown, path: string, method = 'GET', body?: unknown) =>
        new Promise((resolve, reject) => calls.push({ session, path, method, body, resolve, reject })),
    },
  });
  const hook = load('src/useLinkedProviders.ts', { react, 'react-native': { Platform: { OS: 'web' } }, './linkedProviders': reader }).useLinkedProviders;
  return {
    calls,
    render(session: any, enabled = true) { cursor = 0; const value = hook(session, enabled); for (const effect of effects.splice(0)) effect(); return value; },
    close() { for (const cleanup of cleanups) cleanup?.(); },
  };
}

export function appConnect(scope: Record<string, unknown>, name = 'finishGoogleSignIn') {
  const source = ts.createSourceFile('App.tsx', readAppSource(), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let node: ts.FunctionDeclaration | undefined;
  function walk(value: ts.Node) { if (ts.isFunctionDeclaration(value) && value.name?.text === name) node = value; ts.forEachChild(value, walk); }
  walk(source);assert.ok(node, 'actual App auth completion owner');
  const code = ts.transpile(node.getText(source), { target: ts.ScriptTarget.ES2022 });
  return new Function(...Object.keys(scope), code + ';return ' + name + ';')(...Object.values(scope));
}
