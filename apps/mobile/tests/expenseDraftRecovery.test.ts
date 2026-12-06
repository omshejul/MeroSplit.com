import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sqliteAdapter } from './sqlite.ts';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import { allNodes, button, field, form, group, memory, persistence, snapshot, tick } from './expenseDraftFixtures.ts';

test('bill drafts lapse after a day, including untimed drafts, and release their staged file',async()=>{
 const {raw,db}=await memory(),writes={current:Promise.resolve()},expired:any[]=[];let clock=Date.parse('2026-12-06T10:00:00Z');
 const store=persistence.expenseDraftStore('a',group.id,null,writes,async()=>db,async(draft:any)=>{expired.push(draft)},()=>clock);
 await store.write(snapshot({amount:'42'}));
 clock+=persistence.EXPENSE_DRAFT_TTL_MS;assert.equal((await store.read())?.amount,'42','a draft is kept for a full day');
 assert.equal((await readDraft<any>(db,'a',group.id))?.savedAt,Date.parse('2026-12-06T10:00:00Z'));
 clock+=1;assert.equal(await store.read(),null);assert.equal(await readDraft(db,'a',group.id),null);
 assert.equal(expired.length,1);assert.equal(expired[0].amount,'42');assert.equal(expired[0].savedAt,undefined);
 await saveDraft(db,'a',group.id,snapshot({amount:'7'}));assert.equal(await store.read(),null,'drafts saved before timestamps existed are dropped');
 assert.equal(await readDraft(db,'a',group.id),null);raw.close();
});

test('a killed quick split restores its bill and original people from the saved route or native launch', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'merosplit-quick-draft-')), file = join(dir, 'draft.sqlite');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const context = { group: { ...group, id: 'quick-cold', quick_split: true }, selfId: 'self',
    people: [{ id: 'other', participant_id: 'original-guest' }], reusable: true };
  let raw = new DatabaseSync(file), db = sqliteAdapter(raw);
  await migrate(db);
  const app = form(db, { group: context.group, quickSplit: true, quickSplitContext: context });
  const tree = await app.settle();
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('31');
  field(app.render(), 'TextField', 'Description').props.onChangeText('Quick lunch');
  await app.writes.current;
  assert.equal((await pendingCommands(db, 'account-a')).length, 0);
  assert.equal(await confirmSync(db, 'account-a'), true);
  app.unmount(); raw.close();

  raw = new DatabaseSync(file); db = sqliteAdapter(raw);
  t.after(() => raw.close());
  const writes = { current: Promise.resolve() };
  const restore = (owner: string, groupId: string | null) => persistence.readQuickSplitDraft(owner, groupId, writes, async () => db);
  assert.equal(await restore('account-b', context.group.id), null);
  assert.equal(await restore('account-a', 'quick-other'), null);
  assert.deepEqual(await restore('account-a', null), context);
  const saved = await restore('account-a', context.group.id);
  assert.deepEqual(saved, context);
  const cold = form(db, { group: saved.group, selfId: saved.selfId, quickSplit: true, quickSplitContext: saved });
  assert.equal(field(await cold.settle(), 'TextField', 'Description').props.value, 'Quick lunch');
  assert.equal(field(cold.render(), 'AmountField', 'Amount (₹)').props.value, '31');
  assert.equal(await cold.discard.current?.(), true);
  assert.equal(await restore('account-a', context.group.id), null);
  assert.equal(await restore('account-a', null), null);
  cold.unmount();
});

test('expired and queued quick splits leave no recoverable draft context', async () => {
  const { raw, db } = await memory(), writes = { current: Promise.resolve() };
  const context = { group: { ...group, id: 'quick-test', quick_split: true }, selfId: 'self',
    people: [{ id: 'other', name: 'Guest' }], reusable: false };
  const { id } = context.group;
  const stored = snapshot({ groupId: id, quickSplitContext: context });
  try {
    await saveDraft(db, 'a', id, { ...stored, savedAt: Date.now() - persistence.EXPENSE_DRAFT_TTL_MS - 1 });
    let expired = false;
    assert.equal(await persistence.readQuickSplitDraft('a', null, writes, async () => db, async () => { expired = true; }), null);
    assert.equal(expired, true);
    assert.equal(await readDraft(db, 'a', id), null);

    await saveDraft(db, 'a', id, { ...stored, savedAt: Date.now() });
    await enqueueBill(db, 'a', { command_id: 'cmd', group_id: id, method: 'POST', path: '/quick-splits/expenses',
      body: { id: stored.id }, state: 'pending', error: null });
    assert.equal((await pendingCommands(db, 'a')).length, 1);
    assert.equal(await persistence.readQuickSplitDraft('a', id, writes, async () => db), null);
  } finally { raw.close(); }
});

test('editing a saved bill uses its attachment gallery and never stages a file through the create form', async () => {
  const { raw, db } = await memory();
  const expense = {
    id: 'saved-bill', version: 1, description: 'Dinner', total: '2000', date: '2026-11-01', notes: '',
    paid: { self: '2000' }, split: { mode: 'equal', values: { self: '1', other: '1' } },
  };
  const gallery = { type: 'BillAttachments', props: {}, children: [] };
  const app = form(db, { expense, existingAttachments: gallery });
  try {
    const tree = await app.settle();
    assert.ok(allNodes(tree).includes(gallery));
    assert.equal(field(tree, 'DraftAttachment', null), null);
    button(tree, 'Save bill').props.onPress();
    await tick();
    assert.equal(app.saves.length, 1);
    assert.equal(app.saves[0][0].id, expense.id);
    assert.equal(app.saves[0][1], undefined);
  } finally {
    app.unmount();
    raw.close();
  }
});
