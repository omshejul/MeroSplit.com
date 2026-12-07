import { readAppSource } from './appSource.ts';
import ts from 'typescript';

type Element = { type: unknown; props: Record<string, any>; children: unknown[] };

export const React = {
  Fragment: 'Fragment',
  createElement: (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Element => ({
    type,
    props: props ?? {},
    children,
  }),
};

export function elements(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!value || typeof value !== 'object' || !('children' in value)) return [];
  const node = value as Element;
  return [node, ...node.children.flatMap(elements)];
}

export const source = ts.createSourceFile(
  'App.tsx',
  readAppSource(),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

export function appModule(name: string): ts.FunctionDeclaration {
  const declaration = source.statements.find(
    (node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  if (!declaration) throw new Error('Missing App function ' + name);
  return declaration;
}
