import test from 'node:test';
import assert from 'node:assert/strict';
import { historyTime, historyValue, historyActions, historyLabels } from '../src/expenseHistory.ts';
import { component, page, version } from './expenseHistoryFixtures.ts';

test('actual payer and split allocations retain zero-share participants and recorded labels', () => {
  const names = { a: 'Asha', b: 'Noor', c: 'Not involved' };
  assert.equal(historyValue('total', '276000', names, 'INR'), '₹2,760.00');
  assert.equal(historyValue('paid', { a: '276000', b: '0' }, names, 'INR'), 'Asha ₹2,760.00');
  const split = historyValue('split', { definition: { mode: 'percent', values: { a: '100', b: '0' } }, shares: { a: '276000', b: '0', c: '0' } }, names, 'INR');
  assert.match(split, /Asha ₹2,760.00 \(100%\)/); assert.match(split, /Noor ₹0.00 \(0%\)/); assert.doesNotMatch(split, /Not involved/);
  assert.match(historyValue('paid', { absent: '1' }, {}, 'INR'), /Name not recorded/);
  assert.equal(historyValue('notes', null, {}, 'INR'), 'Not recorded');
  assert.equal(historyValue('notes', '', {}, 'INR'), 'Empty');
});

test('relative times use actual server time and handle invalid and future timestamps', () => {
  const now = Date.parse('2026-10-21T01:00:00Z');
  assert.equal(historyTime('2026-10-21T00:48:00Z', now), '12 min. ago');
  assert.equal(historyTime('2026-10-21T01:00:01Z', now), 'Just now');
  assert.equal(historyTime('invalid', now), 'Time not recorded');
});

test('actual history row survives the minute refresh when Hermes has no RelativeTimeFormat', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'RelativeTimeFormat')!;
  const app = component(async () => page());
  await app.commit();
  Object.defineProperty(Intl, 'RelativeTimeFormat', { ...descriptor, value: undefined });
  try {
    const created = version('native-history'), timestamp = Date.parse(created.created_at);
    for (const [age, label] of [[0, 'Just now'], [59_000, 'Just now'], [60_000, '1 min. ago'], [120_000, '2 min. ago'],
      [3_600_000, '1 hr. ago'], [7_200_000, '2 hr. ago'], [86_400_000, 'yesterday'], [172_800_000, '2 days ago']] as const) {
      const row = app.row({ version: created, now: timestamp + age });
      assert.equal(row.children[0].children[2].children[0], label);
    }
  } finally {
    Object.defineProperty(Intl, 'RelativeTimeFormat', descriptor);
    app.unmount();
  }
});

test('screen fetches only its entity via GET, preserves newest order and accessible actual values', async () => {
  const calls: any[] = [], app = component(async (...args) => { calls.push(args); return page(); });
  let tree = app.render(); assert.equal(tree.props.ListEmptyComponent, undefined, 'check local cache before showing network progress');
  await app.commit(); tree = app.render();
  assert.equal(calls.length, 1); assert.equal(calls[0][1], '/groups/group/expenses/bill/versions?limit=20'); assert.equal(calls[0][2], 'GET');
  assert.equal(tree.props.data[0].version.id, 'edit');
  const row = app.row(tree.props.data[0]);
  assert.equal(row.children[1].props.accessibilityLabel, 'From Dinner. To Dinner at Olive.');
  app.unmount();
});
