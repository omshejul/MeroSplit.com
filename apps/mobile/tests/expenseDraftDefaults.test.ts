import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import * as defaults from '../src/expenseDefaults.ts';
import { allNodes, button, field, form, group, memory, persistence, seed, snapshot, tick } from './expenseDraftFixtures.ts';

test('multiple payer mode survives a draft reload with one selected payer', async () => {
 const {raw,db}=await memory(),writes={current:Promise.resolve()};
 const store=persistence.expenseDraftStore('a',group.id,null,writes,async()=>db);
 const saved=snapshot({multiplePayers:true,payerIds:['self'],payerAmounts:{self:'12.50'}});
 await store.write(saved);assert.deepEqual(await store.read(),saved);
 await seed(db,'a',group.id,snapshot({multiplePayers:'invalid'}));
 await assert.rejects(store.read(),/Could not restore/);raw.close();
});

test('adjustment draft restores signed inputs and saves canonical paise with exact shares', async () => {
 const {raw,db}=await memory();
 await seed(db,'account-a',group.id,snapshot({amount:'31',mode:'adjustment',splitValues:{self:'1',other:'-2'}}));
 const app=form(db);const tree=await app.settle();button(tree,'Save bill').props.onPress();await tick();await app.writes.current;
 assert.equal(app.saves.length,1);assert.deepEqual(app.saves[0][0].split,{mode:'adjustment',values:{self:'100',other:'-200'}});
 assert.equal(await readDraft(db,'account-a',group.id),null);app.unmount();raw.close();
});

test('ledger defaults prefill only fresh bills, retaining drafts and existing expense values', async () => {
  const { raw, db } = await memory();
  const preset = {
    payerIds: ['other'],
    participantIds: ['self', 'other'],
    allParticipants: true,
    mode: 'percent' as const,
    splitValues: { self: '25', other: '75' },
  };
  await defaults.saveExpenseDefaults(db, 'account-a', group.id, preset);
  const fresh = form(db);
  let tree = await fresh.settle();
  const people = (title: string) => {
    const walk = (node: any): any =>
      node?.props?.title === title
        ? node
        : Array.isArray(node)
          ? node.map(walk).find(Boolean)
          : (node?.children ?? []).map(walk).find(Boolean);
    return walk(tree);
  };
  assert.equal(people('Who paid?').props.summary, 'Other');
  assert.equal(people('Split between').children[0](undefined, false).props.draft.mode, 'percent');
  assert.equal(fresh.discard.hasDraft, false);
  field(tree, 'TextField', 'Description').props.onChangeText('Keep my draft');
  await fresh.writes.current;
  fresh.unmount();
  await defaults.saveExpenseDefaults(db, 'account-a', group.id, { ...preset, payerIds: ['self'], mode: 'equal', splitValues: {} });
  const restored = form(db);
  tree = await restored.settle();
  assert.equal(people('Who paid?').props.summary, 'Other');
  assert.equal(field(tree, 'TextField', 'Description').props.value, 'Keep my draft');
  restored.unmount();
  const expense = {
    id: 'accepted',
    version: 2,
    description: 'Dinner',
    total: '10000',
    date: '2026-11-01',
    notes: '',
    paid: { other: '10000' },
    split: { mode: 'shares', values: { self: '1', other: '3' } },
  };
  const edit = form(db, { expense });
  tree = await edit.settle();
  assert.equal(people('Who paid?').props.summary, 'Other');
  assert.equal(people('Split between').children[0](undefined, false).props.draft.mode, 'shares');
  edit.unmount();
  raw.close();
});

test('a suggested split prefills the selected people and keeps any restored draft', async () => {
  const { raw, db } = await memory();
  const members = [...group.participants, { id: 'guest', name: 'Guest' }, { id: 'extra', name: 'Extra' }];
  await defaults.saveExpenseDefaults(db, 'account-a', group.id, {
    payerIds: ['other'],
    participantIds: ['self', 'other', 'guest', 'extra'],
    allParticipants: true,
    mode: 'shares',
    splitValues: { self: '2', other: '1', guest: '1', extra: '1' },
  });
  const options = { group: { ...group, participants: members }, initialParticipantIds: ['self', 'other', 'guest'] };
  const split = (tree: any) => allNodes(tree).find((node) => node.props.title === 'Split between').children[0](undefined, false).props.draft;
  const app = form(db, options);
  const tree = await app.settle();
  assert.deepEqual(split(tree).payerIds, ['self']);
  assert.deepEqual(split(tree).participantIds, ['self', 'other', 'guest']);
  assert.equal(split(tree).mode, 'shares');
  field(tree, 'TextField', 'Description').props.onChangeText('Saved participants');
  await app.writes.current;
  app.unmount();
  const restored = form(db, { ...options, initialParticipantIds: ['self', 'extra'] });
  assert.deepEqual(split(await restored.settle()).participantIds, ['self', 'other', 'guest']);
  restored.unmount();
  raw.close();
});

test('multiple default payers follow total changes until paid amounts are edited, including cold restore', async () => {
  const { raw, db } = await memory();
  await defaults.saveExpenseDefaults(db, 'account-a', group.id, {
    payerIds: ['self', 'other'],
    participantIds: ['self', 'other'],
    allParticipants: true,
    mode: 'equal',
    splitValues: {},
  });
  const app = form(db);
  let tree = await app.settle();
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('10.01');
  await app.writes.current;
  let saved = await readDraft<any>(db, 'account-a', group.id);
  assert.deepEqual(saved.payerAmounts, { other: '5.01', self: '5.00' });
  assert.equal(saved.equalDefaultPayers, true);
  app.unmount();
  const cold = form(db);
  tree = await cold.settle();
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('20');
  tree = cold.render();
  const payer = (() => {
    const walk = (n: any): any =>
      n?.props?.title === 'Who paid?'
        ? n
        : Array.isArray(n)
          ? n.map(walk).find(Boolean)
          : (n?.children ?? []).map(walk).find(Boolean);
    return walk(tree);
  })();
  payer.children[0](() => {}).props.onChange({ payerAmounts: { self: '12', other: '8' } });
  tree = cold.render();
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('30');
  await cold.writes.current;
  saved = await readDraft<any>(db, 'account-a', group.id);
  assert.deepEqual(saved.payerAmounts, { self: '12', other: '8' });
  assert.equal(saved.equalDefaultPayers, false);
  cold.unmount();
  raw.close();
});
