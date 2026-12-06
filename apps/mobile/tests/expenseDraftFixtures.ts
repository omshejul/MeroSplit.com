import { componentSource, billFormSources } from './sourceHarness.ts';
import { currencySymbol } from '../src/currency.ts';
import { withSharedUI } from './componentHarness.ts';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { sqliteAdapter } from './sqlite.ts';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import * as accounting from '../src/accounting.ts';
import * as defaults from '../src/expenseDefaults.ts';
import { shortPersonName } from '../src/billTargets.ts';
import { usableFoldRegion } from '../src/foldGeometry.ts';

export const group: any = {
  id: 'group-one',
  name: 'Trip',
  version: 1,
  participants: [
    { id: 'self', name: 'You' },
    { id: 'other', name: 'Other' },
  ],
  expenses: [],
  settlements: [],
  balances: {},
  transfers: [],
  activity: [],
};

export const tick = () => new Promise<void>(resolve => setImmediate(resolve));

const draftModule = new URL('../src/expenseDraft.ts', import.meta.url);

export const persistence = existsSync(draftModule) ? await import(draftModule.href) : {};

export function form(db: any, options: any = {}) {
  let cursor = 0;
  const state: any[] = [],
    deps: any[][] = [],
    cleanup: any[] = [],
    effects: (() => void)[] = [];
  const writes = { current: Promise.resolve() },
    discard = { current: null as null | (() => Promise<boolean>), hasDraft: undefined as boolean | undefined };
  const media: any[] = [],
    saves: any[] = [];
  const env: any = {
    animateLayout() {},
    currencySymbol,
    shortPersonName,
    SettingsRow: 'SettingsRow',
    Switch: 'Switch',
    ...accounting,
    ...persistence,
    ...defaults,
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props || {}, children }) },
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in state)) state[id] = typeof initial === 'function' ? initial() : initial;
      return [
        state[id],
        (v: any) => {
          state[id] = typeof v === 'function' ? v(state[id]) : v;
        },
      ];
    },
    useRef: (initial: any) => {
      const id = cursor++;
      return (state[id] ??= { current: initial });
    },
    useContext: () => discard,
    useId: () => 'amount-accessory',
    Platform: { OS: 'ios' },
    InputAccessoryView: 'InputAccessoryView',
    ScreenDraftDiscard: {},
    useEffect: (fn: () => any, values: any[]) => {
      const id = cursor++;
      if (!deps[id] || values.some((v, i) => v !== deps[id][i])) {
        effects.push(() => {
          cleanup[id]?.();
          cleanup[id] = fn();
        });
        deps[id] = values;
      }
    },
    useWindowDimensions: () => options.window ?? { fontScale: 1, height: 667 },
    useFoldRegions: () => options.regions ?? [],
    usableFoldRegion,
    StyleSheet: { create: (v: any) => v },
    View: 'View',
    Text: 'Text',
    Form: 'Form',
    PayerFields: 'PayerFields',
    SplitFields: 'SplitFields',
    AmountField: 'AmountField',
    TextField: 'TextField',
    DateField: 'DateField',
    Button: 'Button',
    ErrorText: 'ErrorText',
    BillPeople: 'BillPeople',
    DraftAttachment: 'DraftAttachment',
    NotesField: 'NotesField',
    Checkbox: { Item: 'Checkbox' },
    RadioChoice: 'RadioChoice',
    useUI: () => ({ ui: {}, palette: {} }),
    Crypto: { randomUUID: () => 'draft-fixed-id' },
    useScreenRemovalLock: () => {},
    getDatabase: async () => db,
    readDraft,
    saveDraft,
    clearStagedMedia: async (f: any) => {
      media.push(f);
    },
  };
  const body = componentSource(...billFormSources);
  const component = new Function(
    'env',
    `with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(
        body,
        { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      )};return BillForm;}`,
  )(withSharedUI(env));
  const props = {
    group,
    selfId: 'self',
    owner: 'account-a',
    writes,
    busy: false,
    onSave: async (...args: any[]) => {
      saves.push(args);
      args[2]?.();
    },
    ...options,
  };
  const render = () => {
    cursor = 0;
    return component(props);
  };
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      render();
      effects.splice(0).forEach((fn) => fn());
      await tick();
    }
    return render();
  };
  return { render, settle, writes, discard, media, saves, unmount: () => cleanup.forEach((fn) => fn?.()) };
}

export function field(tree: any, type: string, label: string | null): any {
  if (tree?.type === type && (label === null || tree.props.label === label)) return tree;
  if (Array.isArray(tree)) {
    for (const x of tree) {
      const r = field(x, type, label);
      if (r) return r;
    }
  } else
    for (const x of tree?.children ?? []) {
      const r = field(x, type, label);
      if (r) return r;
    }
  return null;
}

// Drafts written by the form carry savedAt; seeded rows need it too or they count as expired.
export const seed = (db:any,owner:string,key:string,value:any) => saveDraft(db,owner,key,{...value,savedAt:Date.now()});

export const snapshot = (changes: any = {}) => ({
  schemaVersion: 1,
  groupId: group.id,
  expenseId: null,
  id: 'draft-fixed-id',
  expenseVersion: 0,
  description: 'Draft',
  amount: '31',
  date: '2026-10-27',
  notes: 'Keep these notes',
  payerIds: ['self'],
  payerAmounts: { self: '31' },
  mode: 'shares',
  participantIds: ['self', 'other'],
  splitValues: { self: '2', other: '1' },
  ...changes,
});

export const memory = async () => {const raw=new DatabaseSync(':memory:'),db=sqliteAdapter(raw);await migrate(db);return{raw,db}};

export const allNodes = (tree:any):any[] => Array.isArray(tree) ? tree.flatMap(allNodes) : tree?.children ? [tree,...tree.children.flatMap(allNodes)] : [];

export const button = (tree: any, title: string): any => {
  if (tree?.type === 'Button' && tree.props.title === title) return tree;
  if (Array.isArray(tree)) {
    for (const x of tree) {
      const r = button(x, title);
      if (r) return r;
    }
  } else
    for (const x of tree?.children ?? []) {
      const r = button(x, title);
      if (r) return r;
    }
  return null;
};
