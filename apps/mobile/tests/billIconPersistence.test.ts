import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { categoryIcon, expenseCategory, expenseIconChoices, expenseIconGroups, manualCategory } from '../src/categoryIcons.ts';
import { previewPending } from '../src/ledger.ts';
import { expensePayload } from '../src/api.ts';
import { migrate, saveGroup, enqueueBill, pendingCommands, readVisibleGroup } from '../src/storage.ts';
import { sqliteAdapter } from './sqlite.ts';
import type { Command, Expense, Group } from '../src/types.ts';
import { choices, find, picker } from './billIconPickerFixtures.ts';

function saveIcon(env: Record<string, any>) {
  const path = '../src/billRoutes.ts';
  const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  let found: ts.FunctionDeclaration | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'changeExpenseIcon') found = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found);
  return new Function(
    'env',
    `with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(
        found.getText(source),
        { target: ts.ScriptTarget.ES2022 },
      )};return changeExpenseIcon;}`,
  )(env);
}

test('manual icon survives a real SQLite restart and changes no financial fields', async () => {
  const folder = mkdtempSync(join(homedir(), '.codex/tmp/bill-icon-test-')),
    path = join(folder, 'data.sqlite');
  let raw = new DatabaseSync(path),
    db = sqliteAdapter(raw);
  const expense: Expense = {
    id: 'bill',
    version: 1,
    description: 'Lunch',
    total: '30000',
    paid: { a: '30000' },
    shares: { a: '10000', b: '10000', c: '10000' },
    split: { mode: 'equal', values: { a: '1', b: '1', c: '1' } },
    date: '2026-10-19',
    category: 'general',
    category_auto: true,
    notes: 'Original note',
    deleted: false,
  };
  const group: Group = {
    id: 'g',
    name: 'Trip',
    owner_id: 1,
    version: 1,
    participants: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ],
    expenses: [expense],
    settlements: [],
    activity: [],
    balances: { a: '20000', b: '-10000', c: '-10000' },
    transfers: [],
  };
  try {
    await migrate(db);
    await saveGroup(db, 'owner', group, 'shared');
    let accepted = false;
    const save = saveIcon({
      selected: { group },
      draftWrites: { current: Promise.resolve() },
      groupId: 'g',
      expenseIconChoices,
      expensePayload,
      perform: async (action: () => Promise<void>) => action(),
      command: (method: Command['method'], path: string, body: any) => ({
        command_id: 'icon-edit',
        group_id: 'g',
        base_version: 1,
        method,
        path,
        body,
        state: 'pending',
        error: null,
      }),
      queue: async (value: Command, _a: any, _b: any, onQueued: () => void) => {
        await enqueueBill(db, 'owner', value);
        onQueued();
      },
    });
    await save(expense, 'transport', () => {
      accepted = true;
    });
    assert.ok(accepted);
    raw.close();
    raw = new DatabaseSync(path);
    db = sqliteAdapter(raw);
    await migrate(db);
    const commands = await pendingCommands(db, 'owner');
    assert.equal(commands.length, 1);
    assert.deepEqual(commands[0].body, { ...expensePayload(expense, true), category: 'transport', category_auto: false });
    assert.equal((await pendingCommands(db, 'another-account')).length, 0);
    const saved = await readVisibleGroup(db, 'owner', 'g');
    assert.ok(saved);
    const projected = previewPending(saved.group, commands),
      updated = projected.expenses[0];
    assert.equal(updated.category, 'transport');
    assert.equal(updated.category_auto, false);
    assert.deepEqual(projected.balances, group.balances);
    assert.equal(
      expenseCategory({ ...updated, groupId: 'g', title: 'Lunch' }, { [JSON.stringify(['g', 'bill', 'Lunch'])]: 'food' }),
      'transport',
    );
  } finally {
    raw.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('icon saves reject unavailable, archived and reversed choices and skip an unchanged manual icon', async () => {
  const expense = { id: 'bill', category: 'food', category_auto: false, deleted: false };
  let writes = 0,
    accepted = 0;
  const env: any = {
    selected: { group: { archived: false } },
    expenseIconChoices,
    perform: async (action: () => Promise<void>) => action(),
    draftWrites: { current: Promise.resolve() },
    queue: async () => {
      writes++;
    },
    command() {},
    expensePayload,
  };
  const save = saveIcon(env);
  await save(expense, 'food', () => {
    accepted++;
  });
  assert.equal(accepted, 1);
  assert.equal(writes, 0);
  await assert.rejects(
    save(expense, 'not-an-icon', () => {}),
    /available icon/,
  );
  env.selected.group.archived = true;
  await assert.rejects(
    save(expense, 'general', () => {}),
    /cannot be changed/,
  );
  env.selected.group.archived = false;
  await assert.rejects(
    save({ ...expense, deleted: true }, 'general', () => {}),
    /cannot be changed/,
  );
  assert.equal(writes, 0);
});

test('large text uses fewer columns so labels fit without shrinking text', () => {
  const render = picker({ fontScale: 1.3, category: 'food', onClose() {}, onSelect: async () => {} });
  assert.equal(
    Math.max(
      ...find(render(), 'SectionList').props.sections.flatMap((section: any) => section.data.map((row: any[]) => row.length)),
    ),
    3,
  );
  assert.equal(choices(render()).length, 62);
  render.unmount();
});

test('category search filters specific choices and clearing restores the full catalog',()=>{
 const render=picker({category:'general',onClose(){},onSelect:async()=>{}});
 find(render(),'SearchField').props.onChangeText('mortgage');
 assert.deepEqual(choices(render()).map((item:any)=>item.category),['mortgage']);
 find(render(),'SearchField').props.onChangeText('no such category');
 assert.equal(choices(render()).length,0);
 assert.equal(find(render(),'SectionList').props.ListEmptyComponent.children[0],'No matching categories');
 find(render(),'SearchField').props.onChangeText('');assert.equal(choices(render()).length,62);
 render.unmount();
});

test('sections cover every category once and search keeps only matching group headings',()=>{
 const render=picker({category:'general',onClose(){},onSelect:async()=>{}});
 const all=choices(render()).map((item:any)=>item.category);
 assert.equal(all.length,new Set(all).size);assert.deepEqual(new Set(all),new Set(expenseIconChoices.map(item=>item.category)));
 assert.deepEqual(find(render(),'SectionList').props.sections.map((section:any)=>section.title),expenseIconGroups.map(group=>group.title));
 const list = find(render(), 'SectionList');
 for (const section of list.props.sections) {
  const heading = list.props.renderSectionHeader({ section });
  assert.equal(heading.type, 'SectionHeading');
  assert.deepEqual(heading.children, [section.title]);
 }
 find(render(),'SearchField').props.onChangeText('mortgage');
 assert.deepEqual(find(render(),'SectionList').props.sections.map((section:any)=>section.title),['Home']);
 find(render(),'SearchField').props.onChangeText('utilities');
 assert.deepEqual(find(render(),'SectionList').props.sections.map((section:any)=>section.title),['Utilities']);
 assert.equal(choices(render()).length, 6);
 render.unmount();
});
