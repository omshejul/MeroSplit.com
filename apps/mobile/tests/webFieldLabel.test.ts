import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('HTML field labels retain a sans-serif fallback before custom fonts load and preserve their input association', () => {
  const source = ts.createSourceFile(
    'FieldLabel.web.tsx',
    readFileSync(new URL('../src/FieldLabel.web.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = source.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(source).replace(/^export default /, '')).join('\n');
  const React = { createElement: (type: string, props: any, ...children: any[]) => ({ type, props, children }) };
  const shared = '"Stack Sans Text", system-ui, sans-serif';
  const code = ts.transpile(body, { jsx: ts.JsxEmit.React }) + ';return FieldLabel;';
  const useUI = () => ({ ui: { label: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: 'muted' } } });
  const component = new Function('React', 'fieldLabelGap', 'appFontFamily', 'useUI', code)(React, 7, shared, useUI);
  const label = component({ nativeID: 'description', children: 'Description' });
  assert.equal(label.type, 'label');
  assert.equal(label.props.htmlFor, 'description');
  assert.equal(label.props.style.fontFamily, shared);
  assert.equal(label.props.style.lineHeight, '20px');
  assert.equal(label.props.style.color, 'muted');
  assert.equal(label.props.style.marginBottom, 7);
  assert.equal(label.props.style.fontWeight, '500');
});
