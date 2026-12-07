import { readAppSource } from './appSource.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { syncOutbox, accountOwner, ApiError, request, refreshGroups } from '../src/api.ts';

// Ported from Root's independent PR52 production-callsite/SQLite reproduction.
export const app = ts.createSourceFile(
  'App.tsx',
  readAppSource(),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

export function production(name: string, env: any) {
  let found: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node; ts.forEachChild(node, visit); }
  const source = name === 'reverseExpense'
    ? ts.createSourceFile('billRoutes.ts', readFileSync(new URL('../src/billRoutes.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
    : app;
  visit(source); assert.ok(found);
  const code = ts.transpile(found.getText(source), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  return new Function('env', `with(env){${code};return ${name}}`)(env);
}

export function gate() { let resolve!: () => void; const promise = new Promise<void>(yes => { resolve = yes; }); return { promise, resolve }; }

export const session = { baseUrl: 'https://synthetic.invalid', userId: '1', email: 'fixture@example.invalid', token: 'old-synthetic-session' };

export const owner = accountOwner(session);

export const group: any = {
  id: 'g',
  name: 'Synthetic',
  version: 1,
  participants: [],
  expenses: [],
  settlements: [],
  balances: {},
  transfers: [],
  activity: [],
  read_mode: 'summary',
  history: {},
  totals: {},
};
