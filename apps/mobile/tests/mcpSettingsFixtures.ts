import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

type Element = { type: unknown; props: Record<string, any>; children: unknown[] };

export const turn = () => new Promise<void>(resolve => setImmediate(resolve));

export function elements(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!value || typeof value !== 'object' || !('children' in value)) return [];
  const node = value as Element; return [node, ...node.children.flatMap(elements)];
}

export function one(tree: unknown, type: string) {
  const rows = elements(tree).filter(node => node.type === type && (type !== 'SettingsRow' || node.props.label === 'Connect an assistant'));
  assert.equal(rows.length, 1, type);
  return rows[0];
}

export const session = { token: 'synthetic-one', baseUrl: 'https://example.invalid/', email: 'one@example.invalid', userId: '1' };

export function harness(os = 'ios') {
  const slots: any[] = [],
    effects: (() => void)[] = [],
    calls: any[] = [],
    copies: string[] = [],
    busy: boolean[] = [],
    loading: boolean[] = [];
  const viewport = { height: 667, width: 375, fontScale: 1 },
    insets = { top: 20, bottom: 0, left: 0, right: 0 };
  const listeners = new Map<string, (event: any) => void>();
  let index = 0,
    focused = 0;
  let input = { session, busy: false, onBusyChange: (value: boolean) => busy.push(value) };
  let request: (session: unknown, path: string, method: string) => Promise<unknown> = async () => ({ connections: [] });
  let copy: () => Promise<void> = async () => {};
  const React = {
    Fragment: 'Fragment',
    createElement: (type: unknown, props: object | null, ...children: unknown[]): Element => ({
      type,
      props: props ?? {},
      children,
    }),
    useState(initial: unknown) {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [
        slots[i],
        (value: unknown) => {
          slots[i] = value;
        },
      ];
    },
    useRef(initial: unknown) {
      const i = index++;
      return (slots[i] ??= { current: initial });
    },
    useEffect(effect: () => (() => void) | void, deps: unknown[]) {
      const i = index++,
        prior = slots[i];
      if (!prior || deps.some((value, j) => !Object.is(value, prior.deps[j]))) {
        slots[i] = { deps, cleanup: prior?.cleanup };
        effects.push(() => {
          prior?.cleanup?.();
          slots[i].cleanup = effect();
        });
      }
    },
  };
  const shared = withSharedUI({
    React,
    Dialog: { Title: 'Title', Actions: 'Actions' },
    View: 'View',
    Text: 'Text',
    Button: 'Button',
    ErrorText: 'ErrorText',
    useUI: () => ({ ui: {} }),
  });
  const modules: Record<string, unknown> = {
    './ConfirmDialog': { ConfirmDialog: 'ConfirmDialog' },
    './Card': { Card: 'Card' },
    './LoadingOverlay': {
      useLoading(value: boolean) {
        loading.push(value);
      },
    },
    './UIStates': { LoadingState: 'LoadingState', EmptyState: 'EmptyState', ErrorState: shared.ErrorState },
    react: { __esModule: true, ...React, default: shared.React },
    'react-native-safe-area-context': { useSafeAreaInsets: () => insets },
    'react-native': { useWindowDimensions: () => viewport, View: 'View', Platform: { OS: os } },
    'react-native-paper': { Text: 'Text', Dialog: { Title: 'Title', Actions: 'Actions' } },
    './clipboard': {
      copyText: (value: string) => {
        copies.push(value);
        return copy();
      },
    },
    './appLinks': { APP_ORIGIN: 'https://merosplit.com' },
    './api': {
      request: (active: unknown, path: string, method = 'GET') => {
        calls.push({ session: active, path, method });
        return request(active, path, method);
      },
    },
    './KeyboardDialog': {
      __esModule: true,
      default: 'KeyboardDialog',
      Dialog: { Title: 'Title', Actions: 'Actions' },
      DialogScrollBody: 'ScrollBody',
      CloseDialogActions: 'CloseDialogActions',
    },
    './ui': {
      Button: 'Button',
      ErrorText: 'ErrorText',
      SettingsRow: 'SettingsRow',
      Icon: 'Icon',
      SectionHeading: 'SectionHeading',
      useUI: () => ({ ui: {}, palette: { soft: '#2D2536' } }),
    },
  };
  const exports: any = {},
    source = readFileSync(new URL('../src/MCPSettings.tsx', import.meta.url), 'utf8');
  const code = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React });
  new Function('require', 'exports', 'document', 'requestAnimationFrame', code)(
    (name: string) => {
      assert.ok(name in modules, name);
      return modules[name];
    },
    exports,
    {
      addEventListener: (name: string, fn: (event: any) => void) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    },
    (fn: () => void) => fn(),
  );
  return {
    calls,
    copies,
    busy,
    loading,
    listeners,
    viewport,
    insets,
    copyWith(handler: typeof copy) {
      copy = handler;
    },
    respond(handler: typeof request) {
      request = handler;
    },
    render(next: Partial<typeof input> = {}) {
      input = { ...input, ...next };
      index = 0;
      const tree = exports.default(input);
      one(tree, 'SettingsRow').props.rowRef.current = { focus: () => focused++ };
      return tree;
    },
    async flush() {
      effects.splice(0).forEach((effect) => effect());
      await turn();
    },
    focusCount: () => focused,
    unmount() {
      slots.forEach((slot) => slot?.cleanup?.());
    },
  };
}
