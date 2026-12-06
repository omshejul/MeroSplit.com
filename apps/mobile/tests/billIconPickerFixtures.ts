import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import ts from 'typescript';
import { categoryIcon, expenseCategory, expenseIconChoices, expenseIconGroups, manualCategory } from '../src/categoryIcons.ts';

export type Element = { type: string; props: Record<string, any>; children: any[] };

export function picker(props: Record<string, any>, name = 'BillIconPicker') {
  const source = readFileSync(new URL('../src/BillIconPicker.tsx', import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '')
    .replace(/^export (?:default )?/gm, '');
  const slots: any[] = [];
  let cursor = 0,
    blocked = false;
  const cleanups: (() => void)[] = [];
  const React = {
    createElement: (type: string, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }),
  };
  const env = {
    React,
    Platform: { OS: 'ios' },
    View: 'View',
    SectionList: 'SectionList',
    Icon: 'Icon',
    Text: 'Text',
    SearchField: 'SearchField',
    SectionHeading: 'SectionHeading',
    Button: 'Button',
    IconButton: 'IconButton',
    ErrorText: 'ErrorText',
    useDialogRegistration() {},
    StyleSheet: { absoluteFill: {} },
    categoryIcon,
    expenseIconGroups,
    manualCategory,
    useWindowDimensions: () => ({ width: 393, height: 852, fontScale: props.fontScale ?? 1 }),
    useSafeAreaInsets: () => ({ top: 44, bottom: 34 }),
    useScreenRemovalLock: (value: boolean) => {
      blocked = value;
    },
    useUI: () => ({
      ui: { caption: {}, micro: {} },
      palette: { text: 'white', muted: 'gray', accent: 'purple', soft: 'soft', surface: 'surface', outline: 'line' },
      motion: { enabled: false },
    }),
    useEffect(effect: () => void | (() => void)) {
      const index = cursor++;
      if (index in slots) return;
      slots[index] = true;
      const cleanup = effect();
      if (cleanup) cleanups.push(cleanup);
    },
    useState(initial: any) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (value: any) => {
          slots[index] = typeof value === 'function' ? value(slots[index]) : value;
        },
      ];
    },
    useRef(initial: any) {
      const index = cursor++;
      return (slots[index] ??= { current: initial });
    },
    pageGutter: 16,
    sheetHandle: { width: 36, height: 4 },
    radii: { badge: 12, pill: 999, sheet: 24 },
  };
  const component = new Function(
    'env',
    `with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(
        source,
        { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      )};return ${name};}`,
  )(env);
  const render = () => {
    cursor = 0;
    return component(props);
  };
  return Object.assign(render, { unmount: () => cleanups.forEach((fn) => fn()), blocked: () => blocked });
}

export function nodes(tree: any): Element[] {
  return Array.isArray(tree)
    ? tree.flatMap(nodes)
    : tree && typeof tree === 'object'
      ? [tree, ...nodes(tree.children), ...nodes(tree.props?.ListHeaderComponent)]
      : [];
}

export const find=(tree:any,type:string)=>nodes(tree).find(node=>node.type===type)!;

export const choices=(tree:any)=>find(tree,'SectionList').props.sections.flatMap((section:any)=>section.data.flat());
