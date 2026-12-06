import test from 'node:test';
import assert from 'node:assert/strict';
import type { Command } from '../src/types.ts';
import { component, elements, group } from './nativeConflictRecoveryTestHelpers.ts';

test('stale group setting has an actionable review instead of the bill-only dead end', () => {
  const setting: Command = {
    command_id: 'setting',
    group_id: 'g',
    method: 'POST',
    path: '/groups/g/simplify',
    body: { command_id: 'setting', version: 1, simplify_debts: false },
    state: 'conflict',
    error: 'This group changed. Refresh and try again.',
    attempted: true,
  };
  const screen = component('SavedChangeScreen.tsx', 'SavedChangeScreen', {
    command: setting,
    group: { ...group, simplify_debts: true, can_change_simplify: true },
    busy: false,
    onDiscard() {},
    onEditSaved() {},
    onApplySetting() {},
  });
  assert.ok(
    elements(screen).some(node => node.type === 'Button' && node.props.title === 'Apply saved setting'),
    'a reviewed setting must offer recovery without discarding the saved intent or later bills',
  );
  assert.ok(!JSON.stringify(screen).includes('This action cannot be edited here'));
});
