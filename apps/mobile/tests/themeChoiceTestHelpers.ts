import { readFileSync } from 'node:fs';
import ts from 'typescript';

export type Element = { type: any; props: Record<string, any>; children: any[] };

export const React = { Fragment: 'Fragment', createElement: (type: any, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }) };

export const nodes = (value: any): Element[] =>
  Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'children' in value ? [value, ...value.children.flatMap(nodes)] : [];

export const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

export const deferred = <T>() => {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

export function source(file: string, names?: string[]) {
  const parsed = ts.createSourceFile(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const kept = parsed.statements.filter(
    (node) =>
      !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node) && !(ts.isExportDeclaration(node)) &&
      (!names || ts.isFunctionDeclaration(node) && names.includes(node.name?.text ?? '') ||
        (ts.isVariableStatement(node) && names?.some((name) => node.getText(parsed).includes(`${name} =`)))),
  );
  return ts.transpile(kept.map(node => node.getText(parsed).replace(/^export (?:default )?/, '')).join('\n'), {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
  });
}
