import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url);
const sharedControls = new Set(['Button.tsx', 'KeyboardInput.tsx', 'KeyboardInput.web.tsx']);

test('mobile screens use the shared input and press controls', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter(name => /\.tsx?$/.test(name) && !sharedControls.has(name));
  const violations: string[] = [];
  for (const file of ['../App.tsx', ...files]) {
    const source = ts.createSourceFile(file, readFileSync(new URL(file, src), 'utf8'), ts.ScriptTarget.Latest, true);
    for (const declaration of source.statements.filter(ts.isImportDeclaration)) {
      const module = declaration.moduleSpecifier;
      if (!ts.isStringLiteral(module) || module.text !== 'react-native') continue;
      const imports = declaration.importClause?.namedBindings;
      if (!imports || !ts.isNamedImports(imports)) continue;
      for (const item of imports.elements) {
        const imported = (item.propertyName ?? item.name).text;
        if (imported === 'TextInput' || imported === 'Pressable') violations.push(`${file} imports ${imported}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});
