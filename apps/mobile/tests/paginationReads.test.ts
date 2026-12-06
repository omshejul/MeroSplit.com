import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {ApiError} from '../src/api.ts';
const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function production(name:string, env:any) {
  let code='';
  function visit(node:ts.Node){if(ts.isFunctionDeclaration(node)&&node.name?.text===name)code=node.getText(source);ts.forEachChild(node,visit);}
  visit(source);
  assert.ok(code);
  return new Function('env',`with(env){${ts.transpile(code,{target:ts.ScriptTarget.ES2022})};return ${name};}`)(withSharedUI(env));
}
const session={baseUrl:'https://synthetic.invalid',userId:'1',token:'synthetic'},row=(id:string)=>({id});
function environment() {
  const state:any={activity:null,groups:[{group:{id:'g'}}],screen:'group',expired:false,saved:[],loads:0,activityError:''};
  const group: any = {
    id:'g',
    version:5,
    expenses:[row('a')],
    settlements:[],
    activity:[],
    transactions:[{kind:'bill',bill:row('a')}],
    history:{transactions:{next_cursor:'next'},bills:{next_cursor:'next'}},
  };
  const env: any = {
    session,
    saveReadGroup:async(_active:any,value:any)=>{state.saved.push(value);return true;},
    activeGroupRef:{current:'g'},
    setLedgerRevision:()=>{},
    activity:{items:[row('a')],next_cursor:'next',revision:'r',firstPage:true},
    selected:{group},
    browseCurrent:{current:'scope'},
    activeSessionRef:{current:session},
    activityOwner:{current:'owner'},
    selfId:'me',
    ApiError,
    accountOwner:()=> 'owner',
    getDatabase:async()=>({runAsync:async()=>{}}),
    perform:async(fn:any)=>fn(),
    setExpired:(value:any)=>state.expired=value,
    setActivity:(value:any)=>state.activity=value,
    setActivityError:(value:any)=>state.activityError=value,
    saveGroup:async(_db:any,_owner:any,value:any)=>state.saved.push(value),
    load:async()=>state.loads++,
    setGroups:(fn:any)=>state.groups=fn(state.groups),
    navigate:(screen:string)=>state.screen=screen,
    refreshGroups:async()=>{},
    fetchGroup:async()=>group,
  };
  return {env,state,group};
}

test('production Activity read appends, deduplicates and keeps first-page proof', async () => {
  const {env,state}=environment();
  env.request=async()=>({read_mode:'activity',revision:'r',items:[row('a'),row('b')],next_cursor:'older'});
  const read=production('refreshActivity',env);
  assert.equal(await read(true),true);
  assert.deepEqual(state.activity.items.map((r:any)=>r.id),['a','b']);
  assert.equal(state.activity.firstPage,true);
  assert.equal(state.activity.next_cursor,'older');
});
test('production Activity withholds stale/aborted reads and keeps rows on network failure', async () => {
  const {env,state}=environment();
  env.request=async()=>{env.browseCurrent.current='another-route';return {read_mode:'activity',revision:'r',items:[row('b')]};};
  await production('refreshActivity',env)(true);
  assert.equal(state.activity,null);
  env.request=async()=>{throw Error('Network');};
  await assert.rejects(production('refreshActivity',env)(true),/Network/);
  assert.equal(state.activity,null);
  assert.equal(state.activityError,'');
  env.request=async()=>{throw new ApiError(403,'Denied');};
  await assert.rejects(production('refreshActivity',env)(true),/Denied/);
  assert.equal(state.activity,null);
  assert.equal(env.activityOwner.current,'');
  assert.match(state.activityError,/Could not load/);
});
test('production group paging appends mixed transaction identities without replacing financial metadata', async () => {
  const {env,state,group}=environment();
  group.balances={me:'123'};
  env.request = async () => ({
    read_mode:'page',
    group_id:'g',
    version:5,
    items:[{kind:'bill',bill:row('a')},{kind:'payment',payment:row('a')},{kind:'bill',bill:row('b')}],
    next_cursor:'older',
  });
  assert.equal(await production('historyPage',env)('transactions','next'),true);
  const saved=state.saved[0];
  assert.deepEqual(saved.transactions.map((r:any)=>r.kind+':'+(r.bill?.id??r.payment.id)),['bill:a','payment:a','bill:b']);
  assert.equal(saved.balances,group.balances);
  assert.equal(saved.history.transactions.next_cursor,'older');
  assert.equal(saved.history.transactions.cursor,null,'appending older rows keeps its first page');
  assert.equal(state.loads,1);
});
test('production group paging cannot publish another account/route response or retain revoked group', async () => {
  const {env,state}=environment();
  env.request=async()=>{env.activeSessionRef.current={...session,token:'changed'};return {read_mode:'page',group_id:'g',version:5,items:[row('b')]};};
  await production('historyPage',env)('bills','next');
  assert.equal(state.saved.length,0);
  env.activeSessionRef.current=session;
  env.request=async()=>{throw new ApiError(404,'Denied');};
  await assert.rejects(production('historyPage',env)('bills','next'),/Denied/);
  assert.deepEqual(state.groups,[]);
  assert.equal(state.screen,'home');
  assert.equal(state.saved.length,0);
});
test('production filtered legacy payment pages report no added visible rows but advance cursor', async () => {
  const {env,state,group}=environment();
  group.history.settlements={next_cursor:'next'};
  env.request=async()=>({read_mode:'page',group_id:'g',version:5,items:[{id:'p',sender:'other',recipient:'third'}],next_cursor:'older'});
  assert.equal(await production('historyPage',env)('settlements','next'),false);
  assert.equal(state.saved[0].history.settlements.next_cursor,'older');
  assert.equal(state.saved[0].settlements.length,1);
});

test('a version conflict followed by revoked access clears the old group without saving the stale snapshot', async () => {
  const {env,state}=environment();
  env.request=async()=>{throw new ApiError(409,'Changed');};
  env.fetchGroup=async()=>{throw new ApiError(403,'Removed');};
  await assert.rejects(production('historyPage',env)('bills','next'),/Changed/);
  assert.deepEqual(state.groups,[]);
  assert.equal(state.saved.length,0);
  assert.equal(state.screen,'home');
});

test('refreshing Activity refetches older loaded rows at the new revision before publishing', async () => {
  const {env,state}=environment();
  env.activity={items:[row('a'),row('b')],revision:'old',firstPage:true};
  env.background=(fn:any)=>fn();
  env.request = async (_session:any, path:string) => ({
    read_mode:'activity',
    revision:'new',
    items:[row(path.includes('cursor=')?'b':'a')],
    next_cursor:path.includes('cursor=')?null:'new-cursor',
  });
  await production('refreshActivity',env)();
  assert.deepEqual(state.activity.items.map((r:any)=>r.id),['a','b']);
  assert.equal(state.activity.revision,'new');
});
