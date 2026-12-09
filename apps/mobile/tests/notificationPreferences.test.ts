import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { accountOwner, request } from '../src/api.ts';
import { pushChoice, consentToPush, pushPermission, refreshPushDevice, unregisterPushDevice } from '../src/notifications.ts';
import type { PushPreferences } from '../src/notifications.ts';
import type { Session } from '../src/types.ts';
import { session, installation, device, registered } from './notificationsTestHelpers.ts';

test('Explicit Push enable cancels a failed disable intent before registering again', async () => {
  let stored: PushPreferences = { ...registered, pending_off: true };
  const save = async (value: PushPreferences) => { stored = value; };
  const consent = await consentToPush(session, stored, save);
  assert.equal(consent.pending_off, false);
  const calls: string[] = [];
  const send: typeof request = async <T>(_session: Session, _path: string, method?: string): Promise<T> => {
    calls.push(method || 'GET');
    return { id: installation, enabled: true } as T;
  };
  await refreshPushDevice(session, consent, 'granted', async () => device, save, send);
  assert.deepEqual(calls, ['PUT']);
  assert.deepEqual(stored.binding, device);
});

const pushHookSource = () => ts.createSourceFile(
  'usePushNotifications.ts', readFileSync(new URL('../src/usePushNotifications.ts', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
);

test('A failed native token refresh invalidates availability, including token rotation', async () => {
  const source = pushHookSource();
  let declaration = '';
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'refreshNow') declaration = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(declaration);
  let verified = true;
  const env = {
    localWrites: {current:Promise.resolve()},
    saved: {current:registered},
    durable:{current:registered},
    channelState:{current:undefined},
    accountOwner,
    activeSession: { current: session },
    state: async () => registered,
    mounted: { current: true },
    setPermission() {},
    setVerified: (value: boolean) => { verified = value; },
    Notifications: { getPermissionsAsync: async () => ({ status: 'granted' }) },
    pushPermission,
    refreshPushDevice: async () => { throw Error('Registry unavailable'); },
    save() {},
  };
  const refresh = new Function('env', `with(env){${ts.transpile(declaration, { target: ts.ScriptTarget.ES2022 })};return refreshNow;}`)(env);
  await assert.rejects(refresh({ type: 'ios', data: 'synthetic-rotated' }), /Registry unavailable/);
  assert.equal(verified, false);
});

test('new push choices persist OFF immediately and keep its revision for an offline retry', async () => {
  const off=pushChoice(session,{...registered,revision:4},false);
  assert.equal(off.opted_in,false);
  assert.equal(off.pending_off,true);
  assert.equal(off.revision,5);
  let stored=off;
  const paths:string[]=[];
  await assert.rejects(
    unregisterPushDevice(session,off,async value=>{stored=value},async <T>(_session:Session,path:string)=>{paths.push(path);throw Error('Offline')}),
    /Offline/,
  );
  assert.equal(stored.opted_in,false);
  assert.equal(stored.pending_off,true);
  assert.match(paths[0],/preference_revision=5/);
  await unregisterPushDevice(session,stored,async value=>{stored=value},async <T>(_session:Session,path:string)=>{paths.push(path);return{removed:true}as T});
  assert.equal(paths[0],paths[1]);
  assert.equal(stored.opted_in,false);
  assert.equal(stored.pending_off,false);
  assert.equal(stored.revision,5);
  assert.equal(pushChoice(session,stored,true).revision,6);
});

test('actual native save publishes the local choice before I/O and ignores stale binding receipts', async () => {
  const source = pushHookSource();
  let declaration = '';
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'save') declaration = node.getText(source);
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(declaration);
  const writes:{value:PushPreferences,finish:()=>void}[]=[];
  let rendered:any=null;
  const env = {
    saved:{current:{...registered,revision:1}},
    durable:{current:{...registered,revision:1}},
    localWrites:{current:Promise.resolve()},
    activeSession:{current:session},
    accountOwner,
    mounted:{current:true},
    setPreferences:(value:any)=>{rendered=value},
    setSaving(){},
    setError(){},
    SecureStore:{setItemAsync:async(_key:string,value:string)=>new Promise<void>(resolve=>writes.push({value:JSON.parse(value),finish:resolve}))},
    CHOICE_KEY:'synthetic-choice',
  };
  const save=new Function('env',`with(env){${ts.transpile(declaration,{target:ts.ScriptTarget.ES2022})};return save;}`)(env);
  const on=pushChoice(session,env.saved.current,true);
  const first=save(on);
  assert.equal(rendered.opted_in,true);
  const off=pushChoice(session,on,false);
  const second=save(off);
  assert.equal(rendered.opted_in,false);
  await save({...on,binding:device});
  assert.equal(env.saved.current.revision,off.revision);
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(writes.length,1);
  writes[0].finish();
  await first;
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(writes.length,2);
  assert.equal(writes[1].value.opted_in,false);
  writes[1].finish();
  await second;
  assert.equal(env.durable.current.revision,off.revision);
  assert.equal(env.durable.current.opted_in,false);
});

test('a failed native preference write keeps the latest displayed choice and reports local failure', async () => {
  const source = pushHookSource();
  let declaration = '';
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'save') declaration = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  let rendered:any=null,error='';
  const before={...registered,revision:1};
  const env = {
    saved:{current:before},
    durable:{current:before},
    localWrites:{current:Promise.resolve()},
    activeSession:{current:session},
    accountOwner,
    mounted:{current:true},
    setPreferences:(v:any)=>{rendered=v},
    setSaving(){},
    setError:(v:string)=>{error=v},
    SecureStore:{setItemAsync:async()=>{throw Error('Disk full')}},
    CHOICE_KEY:'synthetic',
  };
  const save=new Function('env',`with(env){${ts.transpile(declaration,{target:ts.ScriptTarget.ES2022})};return save;}`)(env);
  const off=pushChoice(session,before,false);
  await assert.rejects(save(off),/Disk full/);
  assert.equal(rendered.opted_in,false);
  assert.equal(env.saved.current.opted_in,false);
  assert.equal(env.durable.current.opted_in,true);
  assert.match(error,/Could not save on this device/);
});

test('an OS permission refresh cannot change the stored push preference', async () => {
  const source = pushHookSource();
  let declaration = '';
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'refreshNow') declaration = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  let alerts = 0;
  const env = {
    prompted:false,
    Alert:{alert:()=>alerts++},
    localWrites:{current:Promise.resolve()},
    saved:{current:registered},
    durable:{current:registered},
    channelState:{current:undefined},
    accountOwner,
    activeSession:{current:session},
    state:async()=>registered,
    mounted:{current:true},
    setPermission(){},
    setVerified(){},
    Notifications:{getPermissionsAsync:async()=>({status:'denied',canAskAgain:false})},
    pushPermission,
    refreshPushDevice:async()=>{assert.fail('blocked OS delivery must not rewrite user choice')},
    save(){assert.fail('permission refresh must not flip user preference')},
  };
  const refresh=new Function('env',`with(env){${ts.transpile(declaration,{target:ts.ScriptTarget.ES2022})};return refreshNow;}`)(env);
  await refresh(); await refresh();
  assert.equal(env.saved.current.opted_in,true);
  assert.equal(alerts,1,'blocked push asks the user once per launch');
});
