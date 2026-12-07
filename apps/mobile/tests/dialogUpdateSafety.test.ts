import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('visible modal focus scopes block update restart until every modal closes', () => {
  const source = ts.createSourceFile(
    'KeyboardDialog.tsx',
    readFileSync(new URL('../src/KeyboardDialog.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = source.statements
    .filter((node) =>
      [
        'let openDialogs',
        'const listeners',
        'export const hasOpenDialogs',
        'export function subscribeDialogs',
        'export function useDialogRegistration',
      ].some((prefix) => node.getText(source).startsWith(prefix)),
    )
    .map((node) => node.getText(source).replace(/^export (default )?/, ''))
    .join('\n');
  let cleanup: (() => void) | undefined;
  const env = {
    useLayoutEffect(effect: () => void | (() => void)) {
      cleanup = effect() || undefined;
    },
  };
  const { useDialogRegistration, hasOpenDialogs, subscribeDialogs } = new Function(
    'env',
    `with(env){${ts.transpile(
        body,
        { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
      )};return {useDialogRegistration,hasOpenDialogs,subscribeDialogs};}`,
  )(env);
  function mount(props: any): (() => void) | undefined {
    cleanup = undefined;
    useDialogRegistration(props.active);
    return cleanup;
  }
  assert.equal(hasOpenDialogs(), false);
  mount({ active: false });
  assert.equal(hasOpenDialogs(), false);
  const observed: boolean[] = [],
    unsubscribe = subscribeDialogs(() => observed.push(hasOpenDialogs()));
  const first = mount({ active: true }),
    second = mount({ active: true });
  assert.equal(hasOpenDialogs(), true);
  first!();
  assert.equal(hasOpenDialogs(), true);
  second!();
  assert.equal(hasOpenDialogs(), false);
  assert.deepEqual(observed, [true, true, true, false]);
  unsubscribe();
  const later = mount({ active: true });
  later!();
  assert.equal(observed.length, 4);
});
