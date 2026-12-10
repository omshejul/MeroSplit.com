import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import { allNodes, field, form, group, memory, seed, snapshot } from './expenseDraftFixtures.ts';

const flatStyle = (node: any) => ({ flexDirection: 'column', ...Object.assign({}, ...[node.props.style].flat(Infinity)) });

test('folding and resizing the live bill form retains the same durable draft and adapts editors to usable space', async () => {
  const { raw, db } = await memory(),
    window = { width: 800, height: 700, fontScale: 1 };
  const app = form(db, { window });
  let tree = await app.settle();
  const measure = (width: number) => {
    allNodes(tree)
      .find((n) => n.props.testID === 'bill-frame')
      .props.onLayout({ nativeEvent: { layout: { width } } });
    tree = app.render();
  };
  const columns = () => allNodes(tree).find((n) => n.props.testID === 'bill-columns');
  const peopleCard = () => allNodes(tree).find((n) => n.children.filter((child: any) => child?.type === 'BillPeople').length === 2);
  field(tree, 'AmountField', 'Amount (₹)').props.onChangeText('31.25');
  tree = app.render();
  field(tree, 'TextField', 'Description').props.onChangeText('Folded draft');
  tree = app.render();
  measure(320);
  assert.equal(flatStyle(columns()).flexDirection, 'column');
  assert.equal(peopleCard().props.style, false);
  measure(728);
  assert.equal(flatStyle(columns()).flexDirection, 'row');
  assert.deepEqual(peopleCard().props.style, { paddingVertical: 16, gap: 24 });
  assert.ok(
    allNodes(tree)
      .filter((n) => n.type === 'BillPeople')
      .every((n) => n.props.inline),
  );
  window.fontScale = 1.5;
  tree = app.render();
  assert.equal(flatStyle(columns()).flexDirection, 'column');
  window.fontScale = 1;
  window.height = 400;
  tree = app.render();
  assert.equal(flatStyle(columns()).flexDirection, 'column');
  window.height = 700;
  measure(320);
  assert.equal(flatStyle(columns()).flexDirection, 'column');
  assert.equal(field(tree, 'AmountField', 'Amount (₹)').props.value, '31.25');
  assert.equal(field(tree, 'TextField', 'Description').props.value, 'Folded draft');
  await app.writes.current;
  const saved = await readDraft<any>(db, 'account-a', group.id);
  assert.equal(saved.id, 'draft-fixed-id');
  assert.equal(saved.amount, '31.25');
  assert.equal(app.saves.length, 0, 'layout changes must not submit or duplicate a bill');
  app.unmount();
  raw.close();
});

test('an active vertical fold separates wide bill editors and a narrow fold panel keeps the draft on one side', async () => {
  const { raw, db } = await memory(),
    regions = [{ kind: 'division', frame: { x: 450, y: 0, width: 20, height: 700 } }];
  const app = form(db, { window: { width: 1000, height: 700, fontScale: 1 }, regions });
  let tree = await app.settle();
  const measure = () => {
    const frame = allNodes(tree).find((n) => n.props.testID === 'bill-frame');
    frame.props.ref.current = { measureInWindow: (done: any) => done(100) };
    frame.props.onLayout({ nativeEvent: { layout: { width: 728 } } });
    tree = app.render();
  };
  field(tree, 'TextField', 'Description').props.onChangeText('Across the fold');
  tree = app.render();
  measure();
  let columns = allNodes(tree).find((n) => n.props.testID === 'bill-columns');
  assert.equal(flatStyle(columns).flexDirection, 'row');
  assert.ok(100 + columns.children[0].props.style[1].width <= 450);
  assert.ok(100 + columns.children[0].props.style[1].width + flatStyle(columns).gap >= 470);
  regions[0].frame.x = 350;
  tree = app.render();
  measure();
  columns = allNodes(tree).find((n) => n.props.testID === 'bill-columns');
  assert.equal(flatStyle(columns).flexDirection, 'column');
  const container = allNodes(tree).find((n) => Array.isArray(n.props.style) && n.props.style[1]?.marginLeft !== undefined);
  assert.equal(100 + container.props.style[1].marginLeft, 370);
  regions[0].frame.x = 90;
  tree = app.render();
  measure();
  columns = allNodes(tree).find((n) => n.props.testID === 'bill-columns');
  assert.equal(flatStyle(columns).flexDirection, 'column', 'a fold overlapping the form edge must constrain the whole form');
  const edge = allNodes(tree).find((n) => Array.isArray(n.props.style) && n.props.style[1]?.marginLeft !== undefined);
  assert.equal(100 + edge.props.style[1].marginLeft, 110);
  assert.equal(field(tree, 'TextField', 'Description').props.value, 'Across the fold');
  assert.equal(app.saves.length, 0);
  await app.writes.current;
  app.unmount();
  raw.close();
});

test('untouched new and edit forms need no discard confirmation after an empty restore', async () => {
  const { raw, db } = await memory();
  const expense = {
    id: 'saved-bill',
    version: 1,
    description: 'Dinner',
    total: '3100',
    date: '2026-11-01',
    notes: '',
    paid: { self: '3100' },
    shares: { self: '1550', other: '1550' },
    split: { mode: 'equal', values: { self: '1', other: '1' } },
  };
  for (const options of [{}, { expense }]) {
    const app = form(db, options);
    app.render();
    assert.notEqual(app.discard.hasDraft, false, 'unknown storage must remain protected');
    const tree = await app.settle();
    assert.equal(app.discard.hasDraft, false, 'focus without a field change must not create a draft');
    assert.equal(field(tree, 'TextField', 'Description').props.value, options.expense?.description ?? '');
    assert.equal(await readDraft(db, 'account-a', group.id), null);
    app.unmount();
  }
  raw.close();
});

test('field edits protect pending writes immediately and restored drafts stay protected',async()=>{
 const {raw,db}=await memory();let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 const delayed={...db,runAsync:async(sql:string,...args:any[])=>{if(sql.startsWith('INSERT INTO drafts'))await gate;return db.runAsync(sql,...args)}};
 const app=form(delayed);const tree=await app.settle();field(tree,'TextField','Description').props.onChangeText('Dinner');
 assert.equal(app.discard.hasDraft,true,'Back must confirm before SQLite finishes writing');release();await app.writes.current;app.unmount();
 const restored=form(db);await restored.settle();assert.equal(restored.discard.hasDraft,true);restored.unmount();raw.close();
});

test('failed restoration keeps an unknown saved draft protected',async()=>{
 const {raw,db}=await memory();await seed(db,'account-a',group.id,snapshot({groupId:'wrong-group'}));
 const app=form(db);await app.settle();assert.notEqual(app.discard.hasDraft,false);app.unmount();raw.close();
});

test('an unresolved restore stays protected until SQLite confirms there is no saved draft',async()=>{
 const {raw,db}=await memory();let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 const delayed={...db,getFirstAsync:async<T>(sql:string,...args:any[])=>{if(sql.startsWith('SELECT body'))await gate;return db.getFirstAsync<T>(sql,...args)}};
 const app=form(delayed);await app.settle();assert.notEqual(app.discard.hasDraft,false);
 release();await app.settle();assert.equal(app.discard.hasDraft,false);app.unmount();raw.close();
});
