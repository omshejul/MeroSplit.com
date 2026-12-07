import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { componentSource } from './sourceHarness.ts';

const source = ts.transpile(componentSource('src/useAppConfirmation.tsx'), {
  target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.React,
});

test('app confirmation executes once and cannot follow a user to another route', () => {
  let intended: unknown = null;
  const presented = { current: null };
  const env = {
    useState: () => [intended, (next: unknown) => { intended = next; }],
    useRef: () => presented,
    useEffect: (effect: () => void) => effect(),
    ConfirmDialog: 'ConfirmDialog',
    React: { createElement: (type: string, props: Record<string, unknown>) => ({ type, props }) },
  };
  const load = new Function('env', `with(env){${source};return useAppConfirmation;}`)(env);
  const calls: unknown[] = [];
  const confirmAction = async () => {};
  const render = (scope: string) => load(scope, true, false, (action: unknown) => calls.push(action));

  render('settings').confirm('Sign out?', '', confirmAction, 'Sign out');
  const stale = render('settings').confirmation;
  assert.equal(stale.props.kind, 'destructive');
  assert.equal(render('groups').confirmation, null);
  stale.props.onConfirm();
  assert.deepEqual(calls, []);

  render('groups').confirm('Recover records?', '', confirmAction, 'Recover', 'primary');
  const current = render('groups').confirmation;
  assert.equal(current.props.kind, 'primary');
  current.props.onConfirm();
  current.props.onConfirm();
  assert.deepEqual(calls, [confirmAction]);
});
