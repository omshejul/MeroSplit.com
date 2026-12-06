import { readFileSync } from 'node:fs';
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

// Execute the production Profile expression from AppContent's rendered ScrollView.
// Importing or testing MCPSettings alone cannot satisfy this host-level check.
export const source = ts.createSourceFile(
  'App.tsx',
  readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

export const app = source.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'AppContent')!;
