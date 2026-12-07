import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { React, Dialog } from './billSimplificationFixtures.ts';
import { withSharedUI } from './componentHarness.ts';

export function billDiscardDialog(env: Record<string, any>) {
  const source = ts.createSourceFile(
    'AppStack.tsx',
    readFileSync(new URL('../src/AppStack.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let expression: ts.JsxElement | undefined;
  function visit(node: ts.Node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === 'KeyboardDialog') expression = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(expression);
  const code = ts.transpile(`const dialog = ${expression!.getText(source)}`, {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
  });
  return new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code};return dialog;}`)(
    withSharedUI({
      React,
      Dialog,
      PersonInviteDialog: 'PersonInviteDialog',
      useToast: () => () => {},
      DetailDialog: 'DetailDialog',
      setDiscarding() {},
      draftDiscard: { current: null },
      discarding: false,
      discardLock: { current: false },
      blocked: false,
      localBlocked: false,
      pending: env.discardBill ? { type: 'GO_BACK' } : null,
      setPending: (value: unknown) => env.setDiscardBill(!!value),
      KeyboardDialog: 'KeyboardDialog',
      BottomSheet: 'BottomSheet',
      DialogFocus: 'DialogFocus',
      CancelDialogActions: 'CancelDialogActions',
      Button: 'Button',
      ...env,
      navigation: { isFocused: () => true, dispatch: () => env.navigate('group') },
    }),
  );
}
