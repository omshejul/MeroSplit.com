import { withSharedUI } from './componentHarness.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from './sqlite.ts';
import { migrate, saveGroup, readExpenseHistory, saveExpenseHistory, forgetExpenseHistory } from '../src/storage.ts';
import { historyTime, historyValue, historyActions, historyLabels } from '../src/expenseHistory.ts';
import { ApiError, accountOwner } from '../src/api.ts';
import type { ExpenseVersion, ExpenseHistoryPage } from '../src/expenseHistory.ts';

export const session = { userId: '1', baseUrl: 'https://synthetic.invalid', email: 'a@example.invalid', token: 'synthetic' };

export const version = (id = 'edit'): ExpenseVersion => ({
  id,
  sequence: 3,
  created_at: '2026-10-21T00:00:00Z',
  actor_name: 'Asha',
  currency: 'INR',
  names: { a: 'Asha', b: 'Noor' },
  kind: 'edited',
  changes: [{ field: 'description', before: 'Dinner', after: 'Dinner at Olive' }],
  labels_recorded: true,
});

export const page = (id = 'edit'): ExpenseHistoryPage => ({
  group_id: 'group',
  expense_id: 'bill',
  items: [version(id)],
  next_before: null,
  legacy_gap: false,
  version: 3,
});

export const tick = async () => { for (let i = 0; i < 150; i++) await Promise.resolve(); };

export function component(send: (...args: any[]) => Promise<any>) {
  const raw = new DatabaseSync(':memory:'),
    db = sqliteAdapter(raw);
  const ready = (async () => {
    await migrate(db);
    for (const userId of ['1', '2'])
      await saveGroup(
        db,
        accountOwner({ ...session, userId }),
        {
          id: 'group',
          name: 'Dinner',
          version: 3,
          participants: [],
          expenses: [],
          settlements: [],
          balances: {},
          transfers: [],
          activity: [],
        },
        'shared',
      );
  })();
  let cursor = 0,
    invalidations = 0;
  const state: any[] = [],
    dependencies: Record<number, any[]> = {},
    cleanup: Record<number, any> = {};
  let effects: (() => void)[] = [];
  const env = {
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props || {}, children }) },
    pageContentStyle: {},
    Platform: { OS: 'native' },
    View: 'View',
    Text: 'Text',
    FlatList: 'FlatList',
    LoadingSpinner: 'LoadingSpinner',
    Button: 'Button',
    ErrorText: 'ErrorText',
    StyleSheet: { create: (x: any) => x, hairlineWidth: 1 },
    useUI: () => ({ ui: { micro: { fontSize: 12 } }, palette: {} }),
    historyTime,
    historyValue,
    historyActions,
    historyLabels,
    ApiError,
    accountOwner,
    request: send,
    getDatabase: async () => {
      await ready;
      return db;
    },
    readExpenseHistory,
    saveExpenseHistory,
    forgetExpenseHistory,
    setInterval: () => 1,
    clearInterval: () => {},
    useRef: (initial: any) => {
      const id = cursor++;
      return (state[id] ??= { current: initial });
    },
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in state)) state[id] = initial;
      return [
        state[id],
        (value: any) => {
          state[id] = typeof value === 'function' ? value(state[id]) : value;
        },
      ];
    },
    useEffect: (fn: () => any, values: any[]) => {
      const id = cursor++;
      if (!dependencies[id] || values.some((v, i) => v !== dependencies[id][i])) {
        effects.push(() => {
          cleanup[id]?.();
          cleanup[id] = fn();
        });
        dependencies[id] = values;
      }
    },
  };
  const hook = ts.createSourceFile(
    'useScrollPagination.ts',
    readFileSync(new URL('../src/useScrollPagination.ts', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const hookBody = hook.statements
    .filter((n) => !ts.isImportDeclaration(n) && !ts.isExportDeclaration(n))
    .map((n) => n.getText(hook).replace(/^export /, ''))
    .join('\n');
  Object.assign(env, {
    useScrollPagination: new Function(
      'env',
      `with(env){${ts.transpile(hookBody, { target: ts.ScriptTarget.ES2022 })};return useScrollPagination;}`,
    )(withSharedUI(env)),
  });
  const filename = 'BillVersionHistory.tsx';
  const source = ts.createSourceFile(
    filename,
    readFileSync(new URL(`../src/${filename}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const body = source.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getText(source).replace(/^export (?:default )?/, ''))
    .join('\n');
  const js = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const methods = new Function('env', `with(env){${js};return {BillVersionHistory,VersionHistoryRow};}`)(withSharedUI(env));
  return {
    render: (changes: any = {}) => {
      cursor = 0;
      return methods.BillVersionHistory({
        session,
        groupId: 'group',
        billId: 'bill',
        groupVersion: 3,
        title: 'Dinner',
        active: true,
        online: true,
        onInvalidated: () => {
          invalidations++;
        },
        ...changes,
      });
    },
    cacheHistory: async (value: ExpenseHistoryPage, before?: number) => {
      await ready;
      return saveExpenseHistory(db, accountOwner(session), 'group', 'bill', value, before);
    },
    row: methods.VersionHistoryRow,
    invalidations: () => invalidations,
    commit: async () => {
      const run = effects;
      effects = [];
      run.forEach((fn) => fn());
      await tick();
    },
    unmount: () => {
      Object.values(cleanup).forEach((fn) => fn?.());
      raw.close();
    },
  };
}

export const footerButton = (tree: any, title: string): any => {
  const find = (node: any): any => node?.props?.title === title ? node : (Array.isArray(node) ? node : node?.children || []).map(find).find(Boolean);
  return find(tree.props.ListFooterComponent);
};
