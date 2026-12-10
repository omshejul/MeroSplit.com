import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { componentSource } from './sourceHarness.ts';

test('email link opening shows one spinner: its own only while the app-wide busy overlay is hidden', () => {
  const code = ts.transpile(componentSource('src/EmailLinkScreens.tsx'), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const React = { createElement: (type: unknown, props: Record<string, unknown>, ...children: unknown[]) => ({ type, props, children }) };
  const status = new Function('env', `with (env) { ${code}; return EmailLinkStatus; }`)({ React, useUI: () => ({ ui: {} }), View: 'View',
    LoadingState: 'LoadingState' });
  const spinner = (busy: boolean) => status({ opening: true, busy, error: '', sent: false, canRenew: true }).children[0].props.spinner;
  assert.equal(spinner(false), true);
  assert.equal(spinner(true), false);
});
