import { currencySymbol } from '../src/currency.ts';
import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { appAction, find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('One Export data action invokes once, has no chooser and blocks repeats until sharing finishes', async () => {
  let calls = 0, finish!: () => void;
  const app = harness('src/ExportData.tsx', 'ExportData');
  const props = { busy: false, onExport: () => { calls++; return new Promise<void>(resolve => { finish = resolve; }); } };
  let tree = app.render(props);
  assert.ok(!nodes(tree).some(node => node.type === 'KeyboardDialog'));
  assert.ok(!nodes(tree).some(node => node.type === 'Text'), 'Export stays a single action without routine caption');
  find(tree, 'label', 'Export data').props.onPress(); find(tree, 'label', 'Export data').props.onPress();
  assert.equal(calls, 1); finish(); await tick();
  tree = app.render({ ...props, busy: true }); find(tree, 'label', 'Export data').props.onPress(); assert.equal(calls, 1);
  tree = app.render(props); find(tree, 'label', 'Export data').props.onPress(); assert.equal(calls, 2); finish(); await tick();
});

test('combined export flushes saved work and never shares a stale account result', async () => {
  const calls: any[] = [],
    notices: any[] = [],
    ownerRef = { current: 'owner-a' },
    session = { token: 'session-a' };
  const data = { account_data_status: 'unavailable_offline' };
  const env: Record<string, any> = {
    categoryIcon,
    expenseCategory,
    changedBalance,
    useExpenseIcons: () => ({}),
    animateLayout() {},
    PeopleSheet: 'PeopleSheet',
    currencySymbol,
    browse: async (_key: string, work: any) => work(() => true),
    owner: 'owner-a',
    ownerRef,
    session,
    activeSessionRef: { current: session },
    draftWrites: { current: Promise.resolve() },
    flushChatWrites: async () => {},
    getDatabase: async () => ({}),
    isOnline: () => false,
    portableExport: async () => data,
    setNotice: (...args: any[]) => notices.push(args),
    shareJson: async (...args: any[]) => calls.push(args),
  };
  await appAction('exportData', env)();
  assert.deepEqual(calls, [['merosplit-data', data]]);
  assert.equal(notices.length, 1);
  env.portableExport = async () => {
    ownerRef.current = 'owner-b';
    return data;
  };
  await appAction('exportData', env)();
  assert.equal(calls.length, 1);
});
