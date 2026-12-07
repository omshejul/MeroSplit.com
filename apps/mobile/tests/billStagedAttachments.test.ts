import { currencySymbol } from '../src/currency.ts';
import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { appAction, find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('pre-save file picker stages privately before the durable draft, previews and persists removal before cleanup', async () => {
  const events: string[] = [],
    picked = { uri: 'file:///cache/photo.png', name: 'Photo.png', type: 'image/png', size: 3 },
    staged = { ...picked, uri: 'file:///documents/saved.png' };
  const app = harness('src/DraftAttachment.tsx', 'DraftAttachment', {
    Platform: { OS: 'web' },
    pickMedia: async () => {
      events.push('pick');
      return picked;
    },
    stageMediaUpload: async () => {
      events.push('stage');
      return staged;
    },
    clearPickedMedia: async () => events.push('clear picker'),
    clearStagedMedia: async () => events.push('clear staged'),
  });
  let value: any,
    error = '';
  const props = {
    path: '/groups/g/expenses/e/attachments',
    disabled: false,
    onBusy() {},
    onError: (message: string) => {
      error = message;
    },
    onChange: async (next: any) => {
      events.push(next ? 'persist file' : 'persist removal');
      value = next;
    },
  };
  find(app.render(props), 'accessibilityLabel', 'Add attachment').props.onPress();
  find(app.render(props), 'accessibilityLabel', 'Choose file').props.onPress();
  await tick();
  assert.deepEqual(events, ['pick', 'stage', 'persist file', 'clear picker']);
  assert.equal(value.file.uri, staged.uri);
  const tree = app.render({ ...props, value });
  assert.equal(nodes(tree).find((node) => node.type === 'LocalAttachment')!.props.file, staged);
  find(tree, 'title', 'Remove file').props.onPress();
  const confirm = nodes(app.render({ ...props, value })).find((node) => node.type === 'ConfirmDialog');
  assert.equal(confirm?.props.visible, true);
  confirm!.props.onConfirm();
  await tick();
  assert.equal(value, undefined);
  assert.deepEqual(events.slice(-2), ['persist removal', 'clear staged']);
  assert.equal(error, '');
});

test('bill save preserves both draft and file if enqueue fails, then reuses the same bill/file IDs on retry', async () => {
  const file = { id: 'file-id', path: '/groups/g/expenses/bill-id/attachments', file: { uri: 'file:///staged.png' } };
  const events: string[] = [],
    expense = { id: 'bill-id' };
  let fail = true;
  const env: Record<string, any> = {
    categoryIcon,
    expenseCategory,
    changedBalance,
    useExpenseIcons: () => ({}),
    animateLayout() {},
    PeopleSheet: 'PeopleSheet',
    currencySymbol,
    selected: { group: {} },
    session: {},
    owner: 'owner',
    groupId: 'g',
    expenseId: null,
    reviewCommand: null,
    perform: (action: any) => action(),
    draftWrites: { current: Promise.resolve() },
    getDatabase: async () => ({}),
    expensePayload: (value: any) => value,
    command: (_method: string, _path: string, body: any) => body,
    queue: async (body: any, _replacing: unknown, attachment: unknown) => {
      assert.equal(body.id, 'bill-id');
      assert.equal(attachment, file);
      events.push('queue bill and file');
      if (fail) throw Error('Disk full');
    },
    saveDraft: async () => {
      events.push('clear bill draft');
    },
    setDraft() {},
    setReviewCommand() {},
    setReviewInput() {},
    navigate() {},
    isOnline: () => false,
  };
  const save = appAction('saveExpense', env);
  await assert.rejects(save(expense, file), /Disk full/);
  assert.deepEqual(events, ['queue bill and file']);
  fail = false;
  await save(expense, file);
  assert.deepEqual(events, ['queue bill and file', 'queue bill and file']);
});
