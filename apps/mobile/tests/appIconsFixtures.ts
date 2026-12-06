import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import ts from 'typescript';

export const root = new URL('../', import.meta.url), brand = new URL('assets/brand/', root);

export const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

export function source(file: string, names?: string[]) {
  const parsed = ts.createSourceFile(
    file,
    readFileSync(new URL(file, root), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const kept = parsed.statements.filter(
    (node) =>
      !ts.isImportDeclaration(node) &&
      !ts.isTypeAliasDeclaration(node) &&
      (!names ||
        (ts.isFunctionDeclaration(node) && names.includes(node.name?.text ?? '')) ||
        (ts.isVariableStatement(node) && names.some((name) => node.getText(parsed).includes(`${name} =`)))),
  );
  return ts.transpile(kept.map((node) => node.getText(parsed).replace(/^export (?:default )?/, '')).join('\n'), {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
  });
}
