import { readFileSync } from 'node:fs';
import ts from 'typescript';

export function componentSource(...paths: string[]) {
  return paths.map(path => {
    const file = ts.createSourceFile(path, readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
    return file.statements.filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
      .map(node => node.getText(file).replace(/^export (?:default )?/, '')).join('\n');
  }).join('\n');
}

export const billFormSources = [
  'src/billFormModel.ts', 'src/useBillDraft.ts', 'src/useBillFormLayout.ts', 'src/SelectAllButton.tsx', 'src/BillForm.tsx',
];

export const billSelectionSources = [
  'src/billFormModel.ts', 'src/SelectAllButton.tsx', 'src/PayerFields.tsx', 'src/SplitFields.tsx',
];
