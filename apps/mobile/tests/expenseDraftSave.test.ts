import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import { allNodes, button, field, form, group, memory, persistence, seed, snapshot, tick } from './expenseDraftFixtures.ts';

test('save clears only after durable handoff and duplicate taps cannot enqueue twice', async () => {
  const { raw, db } = await memory();
  await seed(db, 'account-a', group.id, snapshot({ mode: 'equal', splitValues: {} }));
  const app = form(db);
  const tree = await app.settle();
  const save = button(tree, 'Save bill');
  save.props.onPress();
  save.props.onPress();
  await tick();
  await app.writes.current;
  assert.equal(app.saves.length, 1);
  assert.equal(await readDraft(db, 'account-a', group.id), null);
  app.unmount();
  raw.close();
});

test('invalid Save shows an inline Description error without moving focus, preserves the draft and saves after correction',async()=>{
 const {raw,db}=await memory(),saved=snapshot({description:'',mode:'equal',splitValues:{}});
 await seed(db,'account-a',group.id,saved);
 const app=form(db);let tree=await app.settle();let focused=0;
 const description=field(tree,'TextField','Description');assert.ok(description.props.ref,'Description exposes its native focus target');
 description.props.ref.current={focus:()=>focused++};
 button(tree,'Save bill').props.onPress();await tick();tree=app.render();
 assert.equal(focused,0);assert.equal(app.saves.length,0);assert.equal(app.discard.hasDraft,true);
 assert.deepEqual({...await readDraft<any>(db,'account-a',group.id),savedAt:undefined},{...saved,savedAt:undefined});
 assert.equal(field(tree,'AmountField','Amount (₹)').props.value,'31');
 const input=field(tree,'TextField','Description'),siblings=allNodes(tree);
 assert.equal(input.props.error, 'Enter a description of up to 200 characters.');
 assert.ok(!siblings.some(node => node?.type === 'ErrorText' && node.children.some(Boolean)), 'description error appears once, beside the field');
 input.props.onChangeText('Dinner');await app.writes.current;tree=app.render();
 assert.equal(field(tree,'TextField','Description').props.error,undefined);
 button(tree,'Save bill').props.onPress();await tick();await app.writes.current;
 assert.equal(app.saves.length,1);assert.equal(app.saves[0][0].description,'Dinner');assert.equal(app.saves[0][0].total,'3100');assert.equal(focused,0);
 assert.equal(await readDraft(db,'account-a',group.id),null);app.unmount();raw.close();
});

test('a failed bill save preserves draft and attachment for the next cold mount', async () => {
  const { raw, db } = await memory();
  await seed(db, 'account-a', group.id, snapshot({ mode: 'equal', splitValues: {} }));
  const app = form(db, {
    onSave: async () => {
      throw Error('Synthetic queue failure');
    },
  });
  const tree = await app.settle();
  button(tree, 'Save bill').props.onPress();
  await tick();
  await app.writes.current;
  assert.equal((await readDraft<any>(db, 'account-a', group.id))?.amount, '31');
  const failed = app.render();
  const error = allNodes(failed).find((node) => node.type === 'ErrorText' && node.children.includes('Synthetic queue failure'));
  const save = button(failed, 'Save bill');
  const actionGroup = allNodes(failed).find((node) => node.children.includes(error) && node.children.includes(save));
  assert.ok(actionGroup && actionGroup.children.indexOf(error) < actionGroup.children.indexOf(save));
  app.unmount();
  assert.equal(app.media.length, 0);
  raw.close();
});

test('a malformed or mismatched persisted scope is retained and blocks unsafe restore', async () => {
  const { raw, db } = await memory(),
    writes = { current: Promise.resolve() };
  await seed(db, 'a', group.id, snapshot({ groupId: 'other-group' }));
  const store = persistence.expenseDraftStore('a', group.id, null, writes, async () => db);
  await assert.rejects(store.read(), /Could not restore/);
  assert.equal((await readDraft<any>(db, 'a', group.id))?.groupId, 'other-group');
  raw.close();
});

test('SQLite persistence failure keeps prior draft and the next revision can recover without financial commands', async () => {
  const { raw, db } = await memory();
  await seed(db, 'a', group.id, snapshot({ amount: '3' }));
  let fail = true;
  const failing = {
    ...db,
    runAsync: async (sql: string, ...args: any[]) => {
      if (fail && sql.startsWith('INSERT INTO drafts')) {
        fail = false;
        throw Error('Synthetic storage failure');
      }
      return db.runAsync(sql, ...args);
    },
  };
  const store = persistence.expenseDraftStore('a', group.id, null, { current: Promise.resolve() }, async () => failing);
  await assert.rejects(store.write(snapshot({ amount: '31' })), /Synthetic/);
  assert.equal((await readDraft<any>(db, 'a', group.id))?.amount, '3');
  await store.write(snapshot({ amount: '32' }));
  assert.equal((await store.read())?.amount, '32');
  assert.equal((await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM outbox'))?.n, 0);
  raw.close();
});
