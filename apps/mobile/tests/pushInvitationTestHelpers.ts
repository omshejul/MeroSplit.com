import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

export const opportunity = { owner: 'server|one', token: 'session', groupId: 'g', expenseId: 'bill' };

export const value: any = { kind: 'shared', group: { id: 'g', version: 1, expenses: [{ id: 'bill', deleted: false }], transactions: [] } };

export function harness(
  options: {
    os?: string;
    first?: boolean;
    failure?: boolean;
    keyboard?: boolean;
    deferred?: Promise<boolean>;
    updates?: boolean;
    readFailure?: boolean;
    denied?: boolean;
    modal?: boolean
  } = {},
) {
  let cursor = 0, dirty = false, keyboard = options.keyboard ?? false, focused = false, timerId = 0, claims = 0, enables = 0;
  const slots: any[] = [], effects: any[] = [], timers = new Map<number, () => void>(), listeners: Record<string, () => void> = {}, notices: string[] = [];
  const React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) };
  const source = readFileSync(new URL('../src/PushInvitation.tsx', import.meta.url), 'utf8');
  const code = ts.transpile(source.replace(/^import .*;\n/gm, ''), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS });
  const exports: any = {},
    env = {
      React,
      useState: (initial: any) => {
        const i = cursor++;
        if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
        return [slots[i], (v: any) => { const next = typeof v === 'function' ? v(slots[i]) : v; if (next !== slots[i]) { slots[i] = next; dirty = true; } }];
      },
      useRef: (initial: any) => slots[cursor++] ??= { current: initial },
      useEffect: (effect: any, deps: any[]) => {
        const i = cursor++, old = slots[i];
        if (!old || deps.some((x, n) => x !== old.deps[n])) {
          slots[i] = { deps, cleanup: old?.cleanup };
          effects.push(() => { slots[i].cleanup?.(); slots[i].cleanup = effect(); });
        }
      },
      Platform: { OS: options.os ?? 'ios' },
      Keyboard: {
        isVisible: () => keyboard,
        addListener: (key: string, fn: () => void) => { listeners[key] = fn; return { remove() { delete listeners[key]; } }; },
      },
      hasFocusedInput: () => focused,
      request: async (_session: any, path: string) => {
        assert.equal(path, '/me/notifications/preferences');
        if (options.readFailure) throw Error('Offline');
        return { expense_updates: options.updates !== false };
      },
      claimPushInvitation: async () => { claims++; return options.deferred ?? options.first !== false; },
      setTimeout: (fn: () => void, ms: number) => { assert.equal(ms, 1000); timers.set(++timerId, fn); return timerId; },
      clearTimeout: (id: number) => timers.delete(id),
      DialogScrollBody: 'DialogScrollBody',
      hasOpenDialogs: () => options.modal === true,
      useUI: () => ({ ui: { body: {} } }),
      useToast: () => (message: string) => notices.push(message),
      KeyboardDialog: 'KeyboardDialog',
      Dialog: { Title: 'Title', Content: 'Content', Actions: 'Actions' },
      Text: 'Text',
      Button: 'Button',
    };
  new Function(
    'env',
    'exports',
    `with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${code}}`,
  )(env, exports);
  const props: any = {
    owner: 'server|one',
    session: { token: 'session', baseUrl: 'https://server.invalid' },
    eligible: true,
    onVisibility() {},
    push: {
      state: { ready: true, enabled: false, optedIn: false, pendingOff: false, working: false, permission: 'ask' },
      enable: async () => { enables++; if (options.failure) throw Error('Offline'); return !options.denied; },
    },
  };
  let tree: any;
  function render() { do { dirty = false; cursor = 0; tree = exports.default(props); effects.splice(0).forEach(fn => fn()); } while (dirty); return tree; }
  render();
  return {
    props,
    render,
    get claims() { return claims; },
    get enables() { return enables; },
    notices,
    async advance() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(fn => fn());
      await new Promise(resolve => setImmediate(resolve));
      return render();
    },
    keyboard(value: boolean) { keyboard = value; listeners[value ? 'keyboardDidShow' : 'keyboardDidHide']?.(); render(); },
    focus(value: boolean) { focused = value; },
    buttons() { return tree.children.flatMap((n: any) => n?.type === 'Actions' ? n.children : []); },
    unmount() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}

export const tick = () => new Promise(resolve => setImmediate(resolve));
