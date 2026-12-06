import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

export type Element = { type: unknown; props: Record<string, any>; children: unknown[] };

export const React = {
  Fragment: 'Fragment',
  createElement: (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Element => ({
    type,
    props: props ?? {},
    children,
  }),
};

export const Mascot = () => null;

export function read(file: string) {
  return ts.createSourceFile(
    file,
    readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
}

export function execute(code: string, env: Record<string, any>) {
  return new Function(
    'env',
    `with(env) { const StaggerItem = 'StaggerItem'; ${ts.transpile(code, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })} }`,
  )(withSharedUI(env));
}

export function productionFunction(file: string, name: string, env: Record<string, any>) {
  const source = read(file);
  let found = '';
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(source).replace(/^export (default )?/, '');
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found);
  return execute(`${found}; return ${name};`, { React, ...env });
}
