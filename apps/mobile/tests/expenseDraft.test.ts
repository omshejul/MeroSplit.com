import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from './sqlite.ts';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import { allNodes, field, form } from './expenseDraftFixtures.ts';

test('actual new bill field callbacks survive background/unmount and real SQLite cold remount', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'merosplit-draft-')),
    file = join(dir, 'draft.sqlite');
  let raw = new DatabaseSync(file);
  let db = sqliteAdapter(raw);
  await migrate(db);
  const app = form(db);
  let tree = await app.settle();
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('31');
  tree = app.render();
  field(tree, 'TextField', 'Description').props.onChangeText('Cold launch draft');
  tree = app.render();
  field(tree, 'DateField', 'Date').props.onChange('2026-11-01', '14:09');
  tree = app.render();
  allNodes(tree)
    .find((n) => n.props.title === 'Add note')
    .props.onPress();
  tree = app.render();
  field(tree, 'NotesField', null).props.onChange('**Raw notes**\n\n| Item | Amount |\n| --- | ---: |\n| Dinner | ₹500 |');
  await app.writes.current;
  const stored = await readDraft<any>(db, 'account-a', 'group-one');
  assert.equal(stored?.amount, '31', 'unsaved bill must reach SQLite before background or process death');
  assert.equal(stored?.description, 'Cold launch draft');
  assert.equal(stored?.time, '14:09');
  app.unmount();
  raw.close();
  raw = new DatabaseSync(file);
  db = sqliteAdapter(raw);
  const cold = form(db);
  tree = await cold.settle();
  assert.equal(field(tree, 'AmountField', 'Amount (₹)').props.value, '31');
  assert.equal(field(tree, 'TextField', 'Description').props.value, 'Cold launch draft');
  assert.equal(field(tree, 'DateField', 'Date').props.time, '14:09');
  assert.equal(
    field(tree, 'NotesField', null).props.value,
    '**Raw notes**\n\n| Item | Amount |\n| --- | ---: |\n| Dinner | ₹500 |',
  );
  assert.equal(cold.saves.length, 0, 'restoring must not enqueue financial writes');
  cold.unmount();
  raw.close();
  rmSync(dir, { recursive: true, force: true });
});
