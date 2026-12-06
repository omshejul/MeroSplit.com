import { componentSource, billFormSources } from './sourceHarness.ts';
import { currencySymbol } from '../src/currency.ts';
import test from 'node:test';
import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { sqliteAdapter } from './sqlite.ts';
import { confirmSync, enqueueBill, migrate, pendingCommands, readDraft, saveDraft } from '../src/storage.ts';
import * as accounting from '../src/accounting.ts';
import * as defaults from '../src/expenseDefaults.ts';
import { shortPersonName } from '../src/billTargets.ts';
import { usableFoldRegion } from '../src/foldGeometry.ts';

const group: any = { id:'group-one', name:'Trip', version:1, participants:[{id:'self',name:'You'},{id:'other',name:'Other'}],expenses:[],settlements:[],balances:{},transfers:[],activity:[] };
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const draftModule = new URL('../src/expenseDraft.ts', import.meta.url);
const persistence = existsSync(draftModule) ? await import(draftModule.href) : {};
function form(db: any, options: any = {}) {
  let cursor=0; const state:any[]=[], deps:any[][]=[], cleanup:any[]=[], effects:(()=>void)[]=[];
  const writes={current:Promise.resolve()}, discard={current:null as null|(()=>Promise<boolean>),hasDraft:undefined as boolean|undefined};
  const media:any[]=[], saves:any[]=[];
  const env:any={animateLayout() {}, currencySymbol, shortPersonName, SettingsRow: 'SettingsRow', Switch: 'Switch',...accounting,...persistence,...defaults, React:{createElement:(type:any,props:any,...children:any[])=>({type,props:props||{},children})},
    useState:(initial:any)=>{const id=cursor++;if(!(id in state))state[id]=typeof initial==='function'?initial():initial;return[state[id],(v:any)=>{state[id]=typeof v==='function'?v(state[id]):v}]},
    useRef:(initial:any)=>{const id=cursor++;return state[id]??={current:initial}},
    useContext:()=>discard, useId:()=> 'amount-accessory', Platform:{OS:'ios'}, InputAccessoryView:'InputAccessoryView', ScreenDraftDiscard:{},
    useEffect:(fn:()=>any, values:any[])=>{const id=cursor++;if(!deps[id]||values.some((v,i)=>v!==deps[id][i])){effects.push(()=>{cleanup[id]?.();cleanup[id]=fn()});deps[id]=values}},
    useWindowDimensions:()=>options.window??({fontScale:1,height:667}),useFoldRegions:()=>options.regions??[],usableFoldRegion,StyleSheet:{create:(v:any)=>v},View:'View',Text:'Text',Form:'Form',PayerFields:'PayerFields',SplitFields:'SplitFields',AmountField:'AmountField',TextField:'TextField',DateField:'DateField',Button:'Button',ErrorText:'ErrorText',BillPeople:'BillPeople',DraftAttachment:'DraftAttachment',NotesField:'NotesField',Checkbox:{Item:'Checkbox'},RadioChoice:'RadioChoice',
    useUI:()=>({ui:{},palette:{}}),Crypto:{randomUUID:()=> 'draft-fixed-id'},useScreenRemovalLock:()=>{}, getDatabase:async()=>db,readDraft,saveDraft,
    clearStagedMedia:async(f:any)=>{media.push(f)},
  };
  const body = componentSource(...billFormSources);
  const component=new Function('env',`with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile(body,{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React})};return BillForm;}`)(withSharedUI(env));
  const props={group,selfId:'self',owner:'account-a',writes,busy:false,onSave:async(...args:any[])=>{saves.push(args);args[2]?.()},...options};
  const render=()=>{cursor=0;return component(props)};
  const settle=async()=>{for(let i=0;i<5;i++){render();effects.splice(0).forEach(fn=>fn());await tick()}return render()};
  return {render,settle,writes,discard,media,saves,unmount:()=>cleanup.forEach(fn=>fn?.())};
}
function field(tree:any,type:string,label:string|null):any {if(tree?.type===type&&(label===null||tree.props.label===label))return tree;if(Array.isArray(tree)){for(const x of tree){const r=field(x,type,label);if(r)return r}}else for(const x of tree?.children??[]){const r=field(x,type,label);if(r)return r}return null;}

test('actual new bill field callbacks survive background/unmount and real SQLite cold remount',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'merosplit-draft-')),file=join(dir,'draft.sqlite');let raw=new DatabaseSync(file);let db=sqliteAdapter(raw);await migrate(db);
  const app=form(db);let tree=await app.settle();field(tree,'AmountField','Amount (₹)').props.onChangeText('31');tree=app.render();field(tree,'TextField','Description').props.onChangeText('Cold launch draft');tree=app.render();field(tree,'DateField','Date').props.onChange('2026-11-01','14:09');tree=app.render();allNodes(tree).find(n => n.props.title === 'Add note').props.onPress(); tree=app.render();field(tree,'NotesField',null).props.onChange('**Raw notes**\n\n| Item | Amount |\n| --- | ---: |\n| Dinner | ₹500 |');await app.writes.current;
  const stored=await readDraft<any>(db,'account-a','group-one');assert.equal(stored?.amount,'31','unsaved bill must reach SQLite before background or process death');assert.equal(stored?.description,'Cold launch draft');assert.equal(stored?.time,'14:09');app.unmount();raw.close();
  raw=new DatabaseSync(file);db=sqliteAdapter(raw);const cold=form(db);tree=await cold.settle();assert.equal(field(tree,'AmountField','Amount (₹)').props.value,'31');assert.equal(field(tree,'TextField','Description').props.value,'Cold launch draft');assert.equal(field(tree,'DateField','Date').props.time,'14:09');assert.equal(field(tree,'NotesField',null).props.value,'**Raw notes**\n\n| Item | Amount |\n| --- | ---: |\n| Dinner | ₹500 |');assert.equal(cold.saves.length,0,'restoring must not enqueue financial writes');cold.unmount();raw.close();rmSync(dir,{recursive:true,force:true});
});

// Drafts written by the form carry savedAt; seeded rows need it too or they count as expired.
const seed = (db:any,owner:string,key:string,value:any) => saveDraft(db,owner,key,{...value,savedAt:Date.now()});
const snapshot = (changes:any={}) => ({schemaVersion:1,groupId:group.id,expenseId:null,id:'draft-fixed-id',expenseVersion:0,description:'Draft',amount:'31',date:'2026-10-27',notes:'Keep these notes',payerIds:['self'],payerAmounts:{self:'31'},mode:'shares',participantIds:['self','other'],splitValues:{self:'2',other:'1'},...changes});
const memory = async () => {const raw=new DatabaseSync(':memory:'),db=sqliteAdapter(raw);await migrate(db);return{raw,db}};
const flatStyle = (node: any) => ({ flexDirection: 'column', ...Object.assign({}, ...[node.props.style].flat(Infinity)) });
const allNodes = (tree:any):any[] => Array.isArray(tree) ? tree.flatMap(allNodes) : tree?.children ? [tree,...tree.children.flatMap(allNodes)] : [];

test('folding and resizing the live bill form retains the same durable draft and adapts editors to usable space',async()=>{
 const {raw,db}=await memory(),window={width:800,height:700,fontScale:1};
 const app=form(db,{window});let tree=await app.settle();
 const measure=(width:number)=>{allNodes(tree).find(n=>n.props.testID==='bill-frame').props.onLayout({nativeEvent:{layout:{width}}});tree=app.render();};
 const columns=()=>allNodes(tree).find(n=>n.props.testID==='bill-columns');
 field(tree,'AmountField','Amount (₹)').props.onChangeText('31.25');tree=app.render();
 field(tree,'TextField','Description').props.onChangeText('Folded draft');tree=app.render();
 measure(320);assert.equal(flatStyle(columns()).flexDirection,'column');
 measure(728);assert.equal(flatStyle(columns()).flexDirection,'row');
 assert.ok(allNodes(tree).filter(n=>n.type==='BillPeople').every(n=>n.props.inline));
 window.fontScale=1.5;tree=app.render();assert.equal(flatStyle(columns()).flexDirection,'column');
 window.fontScale=1;window.height=400;tree=app.render();assert.equal(flatStyle(columns()).flexDirection,'column');
 window.height=700;measure(320);assert.equal(flatStyle(columns()).flexDirection,'column');
 assert.equal(field(tree,'AmountField','Amount (₹)').props.value,'31.25');assert.equal(field(tree,'TextField','Description').props.value,'Folded draft');
 await app.writes.current;const saved=await readDraft<any>(db,'account-a',group.id);assert.equal(saved.id,'draft-fixed-id');assert.equal(saved.amount,'31.25');assert.equal(app.saves.length,0,'layout changes must not submit or duplicate a bill');
 app.unmount();raw.close();
});
test('an active vertical fold separates wide bill editors and a narrow fold panel keeps the draft on one side',async()=>{
 const {raw,db}=await memory(),regions=[{kind:'division',frame:{x:450,y:0,width:20,height:700}}];
 const app=form(db,{window:{width:1000,height:700,fontScale:1},regions});let tree=await app.settle();
 const measure=()=>{const frame=allNodes(tree).find(n=>n.props.testID==='bill-frame');frame.props.ref.current={measureInWindow:(done:any)=>done(100)};frame.props.onLayout({nativeEvent:{layout:{width:728}}});tree=app.render();};
 field(tree,'TextField','Description').props.onChangeText('Across the fold');tree=app.render();measure();
 let columns=allNodes(tree).find(n=>n.props.testID==='bill-columns');
 assert.equal(flatStyle(columns).flexDirection,'row');
 assert.ok(100+columns.children[0].props.style[1].width<=450);
 assert.ok(100+columns.children[0].props.style[1].width+flatStyle(columns).gap>=470);
 regions[0].frame.x=350;tree=app.render();measure();columns=allNodes(tree).find(n=>n.props.testID==='bill-columns');
 assert.equal(flatStyle(columns).flexDirection,'column');
 const container=allNodes(tree).find(n=>Array.isArray(n.props.style)&&n.props.style[1]?.marginLeft!==undefined);
 assert.equal(100+container.props.style[1].marginLeft,370);
 regions[0].frame.x=90;tree=app.render();measure();columns=allNodes(tree).find(n=>n.props.testID==='bill-columns');
 assert.equal(flatStyle(columns).flexDirection,'column','a fold overlapping the form edge must constrain the whole form');
 const edge=allNodes(tree).find(n=>Array.isArray(n.props.style)&&n.props.style[1]?.marginLeft!==undefined);
 assert.equal(100+edge.props.style[1].marginLeft,110);
 assert.equal(field(tree,'TextField','Description').props.value,'Across the fold');
 assert.equal(app.saves.length,0);await app.writes.current;app.unmount();raw.close();
});
const button = (tree:any,title:string):any => {if(tree?.type==='Button'&&tree.props.title===title)return tree;if(Array.isArray(tree)){for(const x of tree){const r=button(x,title);if(r)return r}}else for(const x of tree?.children??[]){const r=button(x,title);if(r)return r}return null};

test('untouched new and edit forms need no discard confirmation after an empty restore',async()=>{
 const {raw,db}=await memory();
 const expense={id:'saved-bill',version:1,description:'Dinner',total:'3100',date:'2026-11-01',notes:'',paid:{self:'3100'},shares:{self:'1550',other:'1550'},split:{mode:'equal',values:{self:'1',other:'1'}}};
 for(const options of [{},{expense}]){
  const app=form(db,options);app.render();assert.notEqual(app.discard.hasDraft,false,'unknown storage must remain protected');
  const tree=await app.settle();assert.equal(app.discard.hasDraft,false,'focus without a field change must not create a draft');
  assert.equal(field(tree,'TextField','Description').props.value,options.expense?.description??'');
  assert.equal(await readDraft(db,'account-a',group.id),null);app.unmount();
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

test('account, group and new/edit scopes retain independent complete drafts and split modes',async()=>{
 const {raw,db}=await memory(),writes={current:Promise.resolve()};
 const make=(owner='a',id='group-one',bill:string|null=null)=>persistence.expenseDraftStore(owner,id,bill,writes,async()=>db);
 await make().write(snapshot());await make('b').write(snapshot({description:'Another account'}));await make('a','group-two').write(snapshot({groupId:'group-two',description:'Another group'}));await make('a','group-one','saved-bill').write(snapshot({id:'saved-bill',expenseId:'saved-bill',mode:'exact',splitValues:{self:'21',other:'10'}}));
 assert.deepEqual(await make().read(),snapshot());assert.equal((await make('b').read())?.description,'Another account');assert.equal((await make('a','group-two').read())?.description,'Another group');assert.equal((await make('a','group-one','saved-bill').read())?.mode,'exact');raw.close();
});

test('deferred database acquisition serializes writes and cannot resurrect a discarded draft',async()=>{
 const {raw,db}=await memory(),writes={current:Promise.resolve()};let release!:()=>void;const gate=new Promise<void>(r=>release=r);let reads=0;
 const store=persistence.expenseDraftStore('a',group.id,null,writes,async()=>{if(++reads===1)await gate;return db});
 const first=store.write(snapshot({amount:'3'}));await tick();const second=store.write(snapshot({amount:'31'}));const discard=store.write(null);release();await Promise.all([first,second,discard]);assert.equal(await readDraft(db,'a',group.id),null);
 const value=snapshot();const saving=store.write(value);value.amount='999';await saving;assert.equal((await store.read())?.amount,'31','queued writes snapshot their own revision');raw.close();
});

test('a late hydration read never overwrites a newer draft revision',async()=>{
 const {raw,db}=await memory(),writes={current:Promise.resolve()};await seed(db,'a',group.id,snapshot({amount:'3'}));let release!:()=>void;const gate=new Promise<void>(r=>release=r);
 const delayed={...db,getFirstAsync:async<T>(sql:string,...args:any[])=>{const row=await db.getFirstAsync<T>(sql,...args);if(sql.startsWith('SELECT body'))await gate;return row}};
 const store=persistence.expenseDraftStore('a',group.id,null,writes,async()=>delayed);const loading=store.read();await tick();await store.write(snapshot({amount:'31'}));release();assert.equal(await loading,null);assert.equal((await store.read())?.amount,'31');raw.close();
});

test('normal unmount retains owned attachment, explicit discard removes only that scoped draft and file',async()=>{
 const {raw,db}=await memory();const attachment={id:'file-one',path:'/groups/group-one/expenses/draft-fixed-id/attachments',file:{uri:'file:///synthetic/merosplit-upload-file-one.pdf',name:'Draft.pdf',type:'application/pdf',size:4}};
 await seed(db,'account-a',group.id,snapshot({attachment}));await seed(db,'account-b',group.id,snapshot({description:'Keep account B'}));
 const first=form(db);await first.settle();first.unmount();await tick();assert.equal(first.media.length,0);assert.deepEqual((await readDraft<any>(db,'account-a',group.id))?.attachment,attachment);
 const second=form(db);await second.settle();assert.equal(second.discard.hasDraft,true);assert.equal(await second.discard.current?.(),true);assert.equal(await readDraft(db,'account-a',group.id),null);assert.equal((await readDraft<any>(db,'account-b',group.id))?.description,'Keep account B');assert.deepEqual(second.media,[attachment.file]);second.unmount();raw.close();
});

test('save clears only after durable handoff and duplicate taps cannot enqueue twice',async()=>{
 const {raw,db}=await memory();await seed(db,'account-a',group.id,snapshot({mode:'equal',splitValues:{}}));
 const app=form(db);const tree=await app.settle();const save=button(tree,'Save bill');save.props.onPress();save.props.onPress();await tick();await app.writes.current;assert.equal(app.saves.length,1);assert.equal(await readDraft(db,'account-a',group.id),null);app.unmount();raw.close();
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

test('a failed bill save preserves draft and attachment for the next cold mount',async()=>{
 const {raw,db}=await memory();await seed(db,'account-a',group.id,snapshot({mode:'equal',splitValues:{}}));const app=form(db,{onSave:async()=>{throw Error('Synthetic queue failure')}});const tree=await app.settle();button(tree,'Save bill').props.onPress();await tick();await app.writes.current;
 assert.equal((await readDraft<any>(db,'account-a',group.id))?.amount,'31');
 const failed = app.render();
 const error = allNodes(failed).find(node => node.type === 'ErrorText' && node.children.includes('Synthetic queue failure'));
 const save = button(failed, 'Save bill');
 const actionGroup = allNodes(failed).find(node => node.children.includes(error) && node.children.includes(save));
 assert.ok(actionGroup && actionGroup.children.indexOf(error) < actionGroup.children.indexOf(save));
 app.unmount();assert.equal(app.media.length,0);raw.close();
});

test('a malformed or mismatched persisted scope is retained and blocks unsafe restore',async()=>{
 const {raw,db}=await memory(),writes={current:Promise.resolve()};await seed(db,'a',group.id,snapshot({groupId:'other-group'}));const store=persistence.expenseDraftStore('a',group.id,null,writes,async()=>db);await assert.rejects(store.read(),/Could not restore/);assert.equal((await readDraft<any>(db,'a',group.id))?.groupId,'other-group');raw.close();
});

test('SQLite persistence failure keeps prior draft and the next revision can recover without financial commands',async()=>{
 const {raw,db}=await memory();await seed(db,'a',group.id,snapshot({amount:'3'}));let fail=true;const failing={...db,runAsync:async(sql:string,...args:any[])=>{if(fail&&sql.startsWith('INSERT INTO drafts')){fail=false;throw Error('Synthetic storage failure')}return db.runAsync(sql,...args)}};
 const store=persistence.expenseDraftStore('a',group.id,null,{current:Promise.resolve()},async()=>failing);await assert.rejects(store.write(snapshot({amount:'31'})),/Synthetic/);assert.equal((await readDraft<any>(db,'a',group.id))?.amount,'3');await store.write(snapshot({amount:'32'}));assert.equal((await store.read())?.amount,'32');assert.equal((await db.getFirstAsync<{n:number}>('SELECT count(*) AS n FROM outbox'))?.n,0);raw.close();
});

test('actual navigation Cancel preserves draft; Discard waits for its own persistence and honors failure',async()=>{
 const source=ts.createSourceFile('AppStack.tsx',readFileSync(new URL('../src/AppStack.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const handlers:any={};function visit(node:ts.Node){if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
  const tag=node.tagName.getText(source),attrs=node.attributes.properties.filter(ts.isJsxAttribute);const get=(name:string)=>attrs.find(a=>a.name.getText(source)===name)?.initializer;
  if(tag==='CancelDialogActions'){const value=get('onCancel');if(value&&ts.isJsxExpression(value))handlers.cancel=value.expression!.getText(source)}
  if(tag==='Button'&&get('title')?.getText(source)==='"Discard"'){const value=get('onPress');if(value&&ts.isJsxExpression(value))handlers.discard=value.expression!.getText(source)}
 }ts.forEachChild(node,visit)}visit(source);
 assert(handlers.cancel&&handlers.discard);const actions:any[]=[],clears:any[]=[];let release!:(value:boolean)=>void;
 const env={pending:{type:'GO_BACK'},blocked:false,localBlocked:false,discardLock:{current:false},setDiscarding(){},navigation:{isFocused:()=>true,dispatch:(v:any)=>actions.push(v)},setPending:(v:any)=>clears.push(v),draftDiscard:{current:()=>new Promise<boolean>(r=>release=r)}};
 const bind=(name:string)=>new Function('env',`with(env){ const useLoading = env.useLoading ?? (() => {}), LoadingOverlay = env.LoadingOverlay ?? 'LoadingOverlay';${ts.transpile('const handler = '+handlers[name],{target:ts.ScriptTarget.ES2022})};return handler;}`)(env);
 bind('cancel')();assert.equal(actions.length,0);assert.equal(clears.length,1);bind('discard')();await tick();assert.equal(actions.length,0,'navigation must wait for SQLite discard');release(false);await tick();assert.equal(actions.length,0,'failed discard must retain form');bind('discard')();await tick();release(true);await tick();assert.equal(actions.length,1);
});

test('actual field revisions remain durable when SQLite is deferred across background and cold remount',async()=>{
 const {raw,db}=await memory();let release!:()=>void;const gate=new Promise<void>(r=>release=r);let held=false;
 const deferred={...db,runAsync:async(sql:string,...args:any[])=>{if(!held&&sql.startsWith('INSERT INTO drafts')){held=true;await gate}return db.runAsync(sql,...args)}};
 const app=form(deferred);let tree=await app.settle();field(tree,'AmountField','Amount (₹)').props.onChangeText('3');await tick();tree=app.render();field(tree,'AmountField','Amount (₹)').props.onChangeText('31');tree=app.render();field(tree,'TextField','Description').props.onChangeText('Deferred draft');app.unmount();release();await app.writes.current;
 assert.equal((await readDraft<any>(db,'account-a',group.id))?.amount,'31','latest form revision must reach real SQLite despite background');const cold=form(db);tree=await cold.settle();assert.equal(field(tree,'AmountField','Amount (₹)').props.value,'31');assert.equal(field(tree,'TextField','Description').props.value,'Deferred draft');assert.equal(cold.saves.length,0);cold.unmount();raw.close();
});


test('a stale discard callback cannot remove a file after its durable queue handoff', async () => {
  const {raw,db} = await memory();
  const attachment = {id:'owned',path:'/groups/group-one/expenses/draft-fixed-id/attachments',file:{uri:'file:///synthetic/queued.pdf',name:'queued.pdf',type:'application/pdf',size:4}};
  await seed(db,'account-a',group.id,snapshot({mode:'equal',splitValues:{},attachment}));
  const app = form(db,{onSave:async (_value:any,_file:any,onQueued:()=>void) => { onQueued(); throw Error('Refresh failed after queue commit'); }});
  const tree = await app.settle(); button(tree,'Save bill').props.onPress(); await tick(); await app.writes.current;
  assert.equal(await app.discard.current?.(),true); assert.equal(app.media.length,0,'the durable queue now owns the bytes');
  app.unmount(); raw.close();
});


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
 const {raw,db}=await memory();
 const preset={payerIds:['other'],participantIds:['self','other'],allParticipants:true,mode:'percent' as const,splitValues:{self:'25',other:'75'}};
 await defaults.saveExpenseDefaults(db,'account-a',group.id,preset);
 const fresh=form(db);let tree=await fresh.settle();
 const people=(title:string)=>{const walk=(node:any):any=>node?.props?.title===title?node:Array.isArray(node)?node.map(walk).find(Boolean):(node?.children??[]).map(walk).find(Boolean);return walk(tree)};
 assert.equal(people('Who paid?').props.summary,'Other');assert.equal(people('Split between').children[0].props.draft.mode,'percent');assert.equal(fresh.discard.hasDraft,false);
 field(tree,'TextField','Description').props.onChangeText('Keep my draft');await fresh.writes.current;fresh.unmount();
 await defaults.saveExpenseDefaults(db,'account-a',group.id,{...preset,payerIds:['self'],mode:'equal',splitValues:{}});
 const restored=form(db);tree=await restored.settle();assert.equal(people('Who paid?').props.summary,'Other');assert.equal(field(tree,'TextField','Description').props.value,'Keep my draft');restored.unmount();
 const expense={id:'accepted',version:2,description:'Dinner',total:'10000',date:'2026-11-01',notes:'',paid:{other:'10000'},split:{mode:'shares',values:{self:'1',other:'3'}}};
 const edit=form(db,{expense});tree=await edit.settle();assert.equal(people('Who paid?').props.summary,'Other');assert.equal(people('Split between').children[0].props.draft.mode,'shares');edit.unmount();raw.close();
});

test('a suggested split prefills the selected people and keeps any restored draft', async () => {
 const {raw,db}=await memory();
 const members = [...group.participants, { id:'guest', name:'Guest' }, { id:'extra', name:'Extra' }];
 await defaults.saveExpenseDefaults(db,'account-a',group.id,{payerIds:['other'],participantIds:['self','other','guest','extra'],allParticipants:true,mode:'shares',splitValues:{self:'2',other:'1',guest:'1',extra:'1'}});
 const options = { group: { ...group, participants: members }, initialParticipantIds: ['self','other','guest'] };
 const split = (tree:any) => allNodes(tree).find(node => node.props.title === 'Split between').children[0].props.draft;
 const app = form(db, options);
 const tree = await app.settle();
 assert.deepEqual(split(tree).payerIds, ['self']);
 assert.deepEqual(split(tree).participantIds, ['self','other','guest']);
 assert.equal(split(tree).mode, 'shares');
 field(tree,'TextField','Description').props.onChangeText('Saved participants');
 await app.writes.current;
 app.unmount();
 const restored = form(db, { ...options, initialParticipantIds: ['self','extra'] });
 assert.deepEqual(split(await restored.settle()).participantIds, ['self','other','guest']);
 restored.unmount();
 raw.close();
});

test('multiple default payers follow total changes until paid amounts are edited, including cold restore',async()=>{
 const {raw,db}=await memory();await defaults.saveExpenseDefaults(db,'account-a',group.id,{payerIds:['self','other'],participantIds:['self','other'],allParticipants:true,mode:'equal',splitValues:{}});
 const app=form(db);let tree=await app.settle();field(tree,'AmountField','Amount (₹)').props.onChangeText('10.01');await app.writes.current;
 let saved=await readDraft<any>(db,'account-a',group.id);assert.deepEqual(saved.payerAmounts,{other:'5.01',self:'5.00'});assert.equal(saved.equalDefaultPayers,true);app.unmount();
 const cold=form(db);tree=await cold.settle();field(tree,'AmountField','Amount (₹)').props.onChangeText('20');tree=cold.render();
 const payer=(()=>{const walk=(n:any):any=>n?.props?.title==='Who paid?'?n:Array.isArray(n)?n.map(walk).find(Boolean):(n?.children??[]).map(walk).find(Boolean);return walk(tree)})();
 payer.children[0](()=>{}).props.onChange({payerAmounts:{self:'12',other:'8'}});tree=cold.render();field(tree,'AmountField','Amount (₹)').props.onChangeText('30');await cold.writes.current;
 saved=await readDraft<any>(db,'account-a',group.id);assert.deepEqual(saved.payerAmounts,{self:'12',other:'8'});assert.equal(saved.equalDefaultPayers,false);cold.unmount();raw.close();
});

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
