import { groupSettingReview } from '../src/groupSettingReview.ts';
import { withSharedUI } from './componentHarness.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { validateExpense } from '../src/accounting.ts';
import type { Expense, Group } from '../src/types.ts';

export type Element = { type: string; props: Record<string, any>; children: any[] };

export const React = {
  Fragment: 'Fragment',
  createElement: (type: string, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }),
};

export function evaluate(code: string, env: object) {
  return new Function('env', `with(env){${ts.transpile(code, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })}}`)(
    withSharedUI({ React, Text: 'Text', ...env }),
  );
}

export function component(file: string, name: string, props: object): Element {
  const source = ts.createSourceFile(file, readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = source.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(source).replace(/^export (?:default )?/, ''))
    .join('\n');
  return evaluate(`${body};return ${name}(props);`, {
    props, useState: (value: unknown) => [value, () => {}], groupSettingReview, View: 'View', Text: 'Text', Button: 'Button',
    DetailDialog: 'DetailDialog', SectionHeading: 'SectionHeading', useUI: () => ({ ui: {}, palette: {} }),
    useMemo: (fn: () => unknown) => fn(), StyleSheet: { create: (value: unknown) => value }, radii: {}, validateExpense,
  });
}

export function elements(tree: any): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return tree && typeof tree === 'object' && 'children' in tree ? [tree, ...elements(tree.children)] : [];
}

export const bill: Expense = {
  id: 'bill',
  version: 2,
  description: 'Latest bill',
  total: '800',
  paid: { a: '800' },
  shares: { a: '400', b: '400' },
  split: { mode: 'equal', values: { a: '1', b: '1' } },
  date: '2026-10-26',
  category: 'other',
  notes: '',
  deleted: false,
};

export const group: Group = {
  id: 'g',
  name: 'Trip',
  version: 3,
  participants: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
  expenses: [bill],
  settlements: [],
  activity: [],
  balances: { a: '400', b: '-400' },
  transfers: [],
};
