import { currencySymbol } from '../src/currency.ts';
import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { accountOwner, expensePayload } from '../src/api.ts';
import { enqueue, enqueueBill, migrate, pendingCommands, replaceCommand } from '../src/storage.ts';
import { enqueueExpenseWithMedia, pendingMediaUpload, saveMediaUpload } from '../src/media.ts';
import { sqliteAdapter } from './sqlite.ts';
import { appAction, find, group, harness, nodes, payerFields, tick } from './billSimplificationFixtures.ts';

async function unmountBeforeBillCommit(commits: boolean) {
  const folder = mkdtempSync(join(tmpdir(), 'bill-inflight-')),
    database = join(folder, 'cache.sqlite'),
    file = join(folder, 'staged.png'),
    bytes = 'pending save attachment';
  writeFileSync(file, bytes);
  let raw = new DatabaseSync(database);
  let entered!: () => void, release!: () => void;
  const saving = new Promise<void>((resolve) => {
      entered = resolve;
    }),
    decision = new Promise<void>((resolve) => {
      release = resolve;
    });
  try {
    const base = sqliteAdapter(raw);
    await migrate(base);
    const db = {
      ...base,
      withExclusiveTransactionAsync: (task: Parameters<typeof base.withExclusiveTransactionAsync>[0]) =>
        base.withExclusiveTransactionAsync(async (tx) => {
          await task(tx);
          entered();
          await decision;
          if (!commits) throw Error('Commit failed');
        }),
    };
    const session = { baseUrl: 'https://inflight.invalid', userId: '7', email: 'seven@example.invalid', token: 'synthetic' },
      owner = accountOwner(session);
    const attachment = {
      id: 'file-id',
      path: '/groups/g/expenses/bill-id/attachments',
      file: { uri: pathToFileURL(file).href, name: 'receipt.png', type: 'image/png', size: Buffer.byteLength(bytes) },
    };
    const env: Record<string, any> = {
      categoryIcon,
      expenseCategory,
      changedBalance,
      useExpenseIcons: () => ({}),
      animateLayout() {},
      PeopleSheet: 'PeopleSheet',
      currencySymbol,
      selected: { group: { ...group, version: 1 } },
      session,
      owner,
      groupId: 'g',
      expenseId: null,
      reviewCommand: null,
      perform: (action: any) => action(),
      draftWrites: { current: Promise.resolve() },
      getDatabase: async () => db,
      expensePayload,
      uuid: () => 'inflight-command',
      enqueueExpenseWithMedia,
      enqueue,
      enqueueBill,
      replaceCommand,
      requireConnectionForTemporaryStorage() {},
      load: async () => {},
      setReviewCommand() {},
      setReviewInput() {},
      navigate() {},
      isOnline: () => false,
    };
    env.command = appAction('command', env);
    env.queue = appAction('queue', env);
    env.saveExpense = appAction('saveExpense', env);
    let completion: Promise<unknown> | undefined,
      cleanups = 0;
    const app = harness('src/BillForm.tsx', 'BillForm', {
      clearStagedMedia: async (value: any) => {
        cleanups++;
        unlinkSync(fileURLToPath(value.uri));
      },
    });
    const props = {
      group,
      selfId: 'self',
      busy: false,
      onSave: (...args: any[]) => {
        const pending = env.saveExpense(...args);
        completion = pending.then(
          () => {},
          () => {},
        );
        return pending;
      },
    };
    const tree = app.render(props);
    app.commit();
    await nodes(tree)
      .find((node) => node.type === 'DraftAttachment')!
      .props.onChange(attachment);
    payerFields(app, props).onChange({ amount: '10.00', description: 'Pending bill' });
    find(app.render(props), 'title', 'Save bill').props.onPress();
    await saving;
    const snapshot = async (connection: any) =>
      JSON.stringify({
        commands: await pendingCommands(connection, owner),
        media: await pendingMediaUpload(connection, session, attachment.path),
      });
    const queuedBeforeCommit = await snapshot(base);
    app.unmount();
    await tick();
    const existedWhilePending = existsSync(file),
      cleanupsWhilePending = cleanups;
    release();
    await completion;
    await tick();
    assert.equal(existedWhilePending, true, 'forced unmount must keep bytes until the save outcome is known');
    assert.equal(cleanupsWhilePending, 0, 'cleanup cannot run while enqueue is still pending');
    raw.close();
    raw = new DatabaseSync(database);
    const reopened = sqliteAdapter(raw);
    await migrate(reopened);
    if (commits) {
      assert.equal(
        await snapshot(reopened),
        queuedBeforeCommit,
        'late commit keeps the exact command, media intent and owner after reopen',
      );
      assert.equal(readFileSync(file, 'utf8'), bytes);
      assert.equal(cleanups, 0);
    } else {
      assert.deepEqual(await pendingCommands(reopened, owner), []);
      assert.equal(await pendingMediaUpload(reopened, session, attachment.path), null);
      assert.equal(existsSync(file), true, 'a failed enqueue leaves the unsaved draft attachment recoverable after unmount');
      assert.equal(cleanups, 0);
    }
  } finally {
    release();
    raw.close();
    rmSync(folder, { recursive: true, force: true });
  }
}

test('forced unmount before enqueue commit preserves the file when the pending save later commits', () => unmountBeforeBillCommit(true));

test('forced unmount before enqueue failure retains the recoverable draft file', () => unmountBeforeBillCommit(false));

test('first-split UPI copy stays optional and saves only a valid address', async () => {
  let dismissed = 0,
    saved = '';
  const app = harness('src/UPISetupDialog.tsx', 'UPISetupDialog', { DialogFocus: 'DialogFocus', NameOnlyForm: 'NameOnlyForm' });
  const props = {
    visible: true,
    busy: false,
    needsName: false,
    afterFirstSplit: true,
    onSaveName: async () => {},
    onSave: async (value: string) => {
      saved = value;
    },
    onSkip: () => dismissed++,
  };
  let tree = app.render(props);
  app.commit();
  assert.ok(JSON.stringify(tree).includes('Add your UPI ID so friends can pay you.'));
  assert.equal(find(tree, 'title', 'Save UPI ID').props.disabled, true);
  nodes(tree)
    .find((node) => node.type === 'CancelDialogActions')!
    .props.onCancel();
  assert.equal(dismissed, 1);
  assert.equal(saved, '');
  find(tree, 'label', 'UPI ID (optional)').props.onChangeText('friend@bank');
  tree = app.render(props);
  find(tree, 'title', 'Save UPI ID').props.onPress();
  await tick();
  assert.equal(saved, 'friend@bank');
  assert.equal(dismissed, 2);
  const name = app.render({ ...props, needsName: true });
  assert.ok(JSON.stringify(name).includes('Your name'));
  assert.ok(!JSON.stringify(name).includes('Add your UPI ID so friends can pay you.'));
  app.unmount();
});
