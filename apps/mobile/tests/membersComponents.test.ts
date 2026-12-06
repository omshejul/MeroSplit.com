import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { confirmedGroupInvite } from '../src/appLinks.ts';
import { restartForUpdate } from '../src/appUpdate.ts';
import * as members from '../src/members.ts';
import type { Group } from '../src/types.ts';
import { ApiError } from '../src/api.ts';

type Element = { type: any; props: Record<string, any>; children: any[] };
const nodes = (value: any): Element[] => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'children' in value ? [value, ...value.children.flatMap(nodes)] : [];
const component = (tree: any, name: string) => nodes(tree).find(node => node.type === name || node.type?.name === name)!;
const button = (tree: any, title: string) => nodes(tree).find(node => node.props.title === title)!;
const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

function production(file: string, extra: Record<string, any> = {}) {
  let cursor = 0, nextId = 0;
  const toasts: string[] = [];
  const states: any[] = [], dependencies: Record<number, any[]> = {}, cleanups: Record<number, any> = {}, timers = new Map<number, () => void>();
  let effects: (() => void)[] = [];
  const env: Record<string, any> = {
    ...members, confirmedGroupInvite, copyText: async (value: string | Promise<string>) => { await value; }, React: { Fragment: 'Fragment', createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) },
    useToast: () => (message: string) => toasts.push(message),
    PersonInviteDialog: 'PersonInviteDialog', DetailDialog: 'DetailDialog', __DEV__: false, SettingsRow: 'SettingsRow',
    Platform: { OS: 'native' }, View: 'View', Text: 'Text', Switch: 'Switch', Pressable: 'Pressable',
    Button: 'Button', Avatar: 'Avatar', Icon: 'Icon', IconAction: 'IconAction',
    Constants: { platform: { ios: { buildNumber: '27' }, android: { versionCode: 26 } } }, requireOptionalNativeModule: () => ({ nativeApplicationVersion: '1.2', nativeBuildVersion: '27' }),
    EmailField: 'EmailField', TextField: 'TextField', GroupMembershipActions: 'GroupMembershipActions', KeyboardDialog: 'KeyboardDialog', SendInviteDialog: 'SendInviteDialog',
    Modal: 'Modal', SafeAreaProvider: 'SafeAreaProvider', ScrollView: 'ScrollView', AppFrame: 'AppFrame', ScreenHeader: 'ScreenHeader', pageContentStyle: {},
    ApiError, LoadingSpinner: 'LoadingSpinner', DialogFocus: 'DialogFocus', DialogScrollBody: 'DialogScrollBody',
    CancelDialogActions: 'CancelDialogActions', CloseDialogActions: 'CloseDialogActions',
    ErrorText: 'ErrorText', Dialog: Object.assign(() => {}, { Title: 'Dialog.Title' }),
    Keyboard: { dismiss() {} }, StyleSheet: { create: (value: any) => value, hairlineWidth: 1 }, Crypto: { randomUUID: () => `id-${++nextId}` }, useUI: () => ({ ui: {}, palette: {} }),
    requestAnimationFrame: (callback: () => void) => { callback(); return 1; }, cancelAnimationFrame() {},
    setTimeout: (callback: () => void) => { const id = ++nextId; timers.set(id, callback); return id; }, clearTimeout: (id: number) => timers.delete(id),
    useState: (initial: any) => { const id = cursor++; if (!(id in states)) states[id] = initial; return [states[id], (value: any) => { states[id] = typeof value === 'function' ? value(states[id]) : value; }]; },
    useRef: (initial: any) => { const id = cursor++; return states[id] ??= { current: initial }; },
    useEffect: (fn: () => any, values: any[]) => { const id = cursor++; if (!dependencies[id] || values.some((value, i) => value !== dependencies[id][i])) { effects.push(() => { cleanups[id]?.(); cleanups[id] = fn(); }); dependencies[id] = values; } },
    cachedRead: () => undefined, PreviousBalances: 'PreviousBalances',
    ...extra,
  };
  const files = file === 'MembersScreen.tsx' ? [
    file, 'useMemberActions.ts', 'MemberRow.tsx', 'PreviousMembersDialog.tsx',
    'AddPersonDialog.tsx', 'EditNameDialog.tsx', 'PersonEmailDialog.tsx', 'ContactEmailDialog.tsx',
  ] : [file];
  const sources = files.map(name => ts.createSourceFile(
    name, readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
  ));
  const body = sources.flatMap(source => source.statements
    .filter(node => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
    .map(node => node.getText(source).replace(/^export (?:default )?/, ''))).join('\n');
  const names = sources.flatMap(source => source.statements.filter(ts.isFunctionDeclaration).map(node => node.name?.text).filter(Boolean));
  const code = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const functions = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code}; return {${names.join(',')}};}`)(withSharedUI(env));
  return {
    toasts,
    invoke(name: string, argument: any): any { return functions[name](argument); },
    render(name: string, props: any): Element { cursor = 0; return functions[name](props); },
    async commit() { const pending = effects; effects = []; pending.forEach(fn => fn()); await tick(); },
    timer() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    unmount() { Object.values(cleanups).forEach(fn => fn?.()); },
  };
}

function prepareJoin(app: ReturnType<typeof production>, props: any, title: string | null = null, name = 'Friend') {
  if (title) button(app.render('GroupJoinDialog', props), title).props.onPress();
  if (title !== 'This is me') component(app.render('GroupJoinDialog', props), 'TextField').props.onChangeText(name);
  return app.render('GroupJoinDialog', props);
}

function settings(linked = false, deliver?: (path: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>, os = 'native') {
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1, participants: [{ id: 'self', name: 'You', user_id: 1 }], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const app = production('MembersScreen.tsx', { Platform: { OS: os } });
  let addPersonRequest = 0;
  const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: async (path: string, body: Record<string, unknown>) => {
    calls.push({ path, body });
    if (path === '/participants') {
      group.participants.push({ id: String(body.id), name: String(body.name), email: String(body.email), user_id: linked ? 2 : null });
      return { id: group.id, version: ++group.version, linked_participant_ids: linked ? [body.id] : [] };
    }
    return deliver ? deliver(path, body) : { id: group.id, version: ++group.version, linked_participant_ids: [], invite: { id: body.command_id, state: 'sent', retry_after: 60 } };
  } };
  const render = () => app.render('MemberSettings', { ...props, addPersonRequest });
  return { ...app, group, calls, render, async add(email = 'noor@example.invalid') {
    render(); await app.commit(); addPersonRequest++; render(); await app.commit();
    let tree = render(), dialog = component(tree, 'AddPersonDialog'); dialog.props.onName('Noor'); dialog.props.onEmail(email);
    tree = render(); dialog = component(tree, 'AddPersonDialog'); dialog.props.onSave(); dialog.props.onSave(); await tick();
    tree = render(); await app.commit(); return tree;
  } };
}

test('Add person closes for linked accounts and name-only contacts, without a success caption or an email request', async () => {
  for (const [linked, email] of [[true, 'noor@example.invalid'], [false, '']] as const) {
    const app = settings(linked);
    try {
      const tree = await app.add(email);
      assert.equal(component(tree, 'AddPersonDialog').props.visible, false);
      assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
      assert.equal(app.calls.length, 1, 'duplicate Add taps must use one accepted command');
      assert.equal(nodes(tree).some(node => node.props.feedback?.text.includes('Person added')), false);
    } finally { app.unmount(); }
  }
});

test('cancel restores the browser trigger and reopens the same controlled draft', async () => {
  let focused = 0;
  const trigger = { focus: () => focused++ };
  const app = production('MembersScreen.tsx', { Platform: { OS: 'web' },
    document: { querySelector: () => trigger, addEventListener() {}, removeEventListener() {} } });
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1, participants: [{ id: 'self', name: 'You', user_id: 1 }], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  let addPersonRequest = 0;
  const render = () => app.render('MemberSettings', { group, selfId: 'self', busy: false, addPersonRequest, onMembership() {}, onAction: async () => { throw Error('Cancel must not save'); } });
  try {
    render(); await app.commit(); addPersonRequest++; render(); await app.commit();
    component(render(), 'AddPersonDialog').props.onName('Retained draft');
    component(render(), 'AddPersonDialog').props.onClose();
    assert.equal(component(render(), 'AddPersonDialog').props.visible, false);
    assert.equal(focused, 1);
    addPersonRequest++; render(); await app.commit();
    const reopened = component(render(), 'AddPersonDialog');
    assert.equal(reopened.props.visible, true); assert.equal(reopened.props.name, 'Retained draft');
  } finally { app.unmount(); }
});

test('An unknown email gets an explicit confirmation; Cancel keeps the already accepted person and sends nothing', async () => {
  const app = settings();
  try {
    let tree = await app.add(' Noor@Example.invalid ');
    const prompt = component(tree, 'SendInviteDialog');
    assert.equal(prompt.props.visible, true); assert.equal(prompt.props.email, 'noor@example.invalid');
    assert.equal(app.calls.length, 1); assert.equal(app.group.participants.length, 2);
    prompt.props.onCancel(); tree = app.render(); await app.commit();
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
    assert.equal(app.calls.length, 1); assert.equal(app.group.participants[1].email, 'noor@example.invalid');
  } finally { app.unmount(); }
});

test('iOS waits for Add person to dismiss before presenting an invitation', async () => {
  const app = settings(false, undefined, 'ios');
  try {
    const tree = await app.add();
    const add = component(tree, 'AddPersonDialog');
    assert.equal(add.props.visible, false);
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
    add.props.onDismissed();
    assert.equal(component(app.render(), 'SendInviteDialog').props.visible, true);
    assert.equal(app.calls.length, 1);
  } finally { app.unmount(); }
});

test('Confirmed Send runs once and closes quietly for either accepted delivery or a newly existing account', async () => {
  for (const linked of [false, true]) {
    const app = settings(false, async (_path, body) => ({ id: 'group', version: 3, linked_participant_ids: linked ? [app.group.participants[1].id] : [],
      ...(!linked && { invite: { id: body.command_id, state: 'sent', retry_after: 60 } }) }));
    try {
      let tree = await app.add(), prompt = component(tree, 'SendInviteDialog');
      prompt.props.onSend(); prompt.props.onSend(); await tick(); tree = app.render(); await app.commit();
      assert.equal(app.calls.length, 2); assert.match(app.calls[1].path, /\/email-invite$/);
      assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
      assert.equal(component(tree, 'SendInviteDialog').props.error, '');
    } finally { app.unmount(); }
  }
});

test('Uncertain sends retain their command and cooldown without an automatic retry or countdown label', async () => {
  let fail = true;
  const app = settings(false, async (_path, body) => {
    if (fail) throw new Error('Connection lost. Press Send to check.');
    return { id: 'group', version: 3, linked_participant_ids: [], invite: { id: body.command_id, state: 'sent', retry_after: 60 } };
  });
  try {
    let tree = await app.add(); component(tree, 'SendInviteDialog').props.onSend(); await tick(); tree = app.render(); await app.commit();
    assert.equal(component(tree, 'SendInviteDialog').props.visible, true);
    assert.match(component(tree, 'SendInviteDialog').props.error, /Connection lost/);
    component(tree, 'SendInviteDialog').props.onSend(); tree = app.render(); await app.commit(); assert.equal(app.calls.length, 2);
    for (let i = 0; i < 60; i++) { app.timer(); tree = app.render(); await app.commit(); }
    assert.equal(app.calls.length, 2, 'cooldown expiry must not deliver automatically');
    fail = false; component(tree, 'SendInviteDialog').props.onSend(); await tick(); tree = app.render();
    assert.equal(app.calls.length, 3); assert.deepEqual(app.calls[1], app.calls[2]);
    assert.equal(component(tree, 'SendInviteDialog').props.visible, false);
  } finally { app.unmount(); }
});

test('Reusable invitation dialog wraps the full email and keeps Send, Cancel, error and busy boundaries explicit', async () => {
  const app = production('SendInviteDialog.tsx'); let sends = 0, cancels = 0;
  const props = { visible: true, email: 'very.long.recipient.name@example.invalid', busy: false, error: 'Check your connection, then press Send.', onSend: () => sends++, onCancel: () => cancels++ };
  try {
    const tree = app.render('SendInviteDialog', props); await app.commit();
    assert.equal(component(tree, 'KeyboardDialog').props.dismissable, true);
    const body = nodes(tree).find(node => node.type === 'Text')!;
    assert.equal(body.children.join(''), `Send an invite to ${props.email}?`);
    assert.equal(body.props.numberOfLines, undefined, 'long email must wrap');
    assert.equal(component(tree, 'DialogError').props.message, props.error);
    button(tree, 'Send').props.onPress(); component(tree, 'CancelDialogActions').props.onCancel(); assert.equal(sends, 1); assert.equal(cancels, 1);
    const busy = app.render('SendInviteDialog', { ...props, busy: true }); await app.commit();
    assert.equal(button(busy, 'Sending…').props.disabled, true); assert.equal(component(busy, 'CancelDialogActions').props.disabled, true);
    assert.equal(component(busy, 'KeyboardDialog').props.dismissable, false);
  } finally { app.unmount(); }
});

test('Member rows have one Invite action regardless of delivery state, with a separate Review action for a claim', () => {
  const app = production('MembersScreen.tsx'), group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1, participants: [], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const person = { id: 'person', name: 'Noor', email: 'noor@example.invalid', user_id: null };
  let opens = 0;
  for (const state of ['sent', 'failed', 'sending']) {
    group.invites = [{ id: 'invite', participant_id: person.id, intended_email: person.email, send_state: state, approved: false, revoked: false, claimant_id: null, claimant_email: null }];
    const tree = app.render('MemberRow', { group, person, selfId: 'self', canManage: true, disabled: false, onInvite: () => opens++ });
    button(tree, 'Invite').props.onPress(); assert.equal(button(tree, 'Send'), undefined);
  }
  assert.equal(opens, 3);
  group.invites = [{ id: 'claim', participant_id: person.id, approved: false, revoked: false, claimant_id: 2, claimant_email: 'noor@example.invalid' }];
  assert.equal(button(app.render('MemberRow', { group, person, selfId: 'self', canManage: true, disabled: true }), 'Invite').props.disabled, true);
});


test('guest name edit waits for confirmation, preserves failed draft and retries one command', async () => {
  let resolve!: (value: any) => void, reject!: (error: Error) => void;
  const panel = settings(false, async () => new Promise((yes, no) => { resolve = yes; reject = no; }));
  let tree = await panel.add('');
  const member = nodes(tree).find(node => node.type?.name === 'MemberRow' && node.props.person.id !== 'self')!;
  member.props.onInvite(); tree = panel.render(); component(tree, 'PersonInviteDialog').props.onRename(); tree = panel.render();
  assert.equal(component(tree, 'EditNameDialog').props.name, 'Noor');
  component(tree, 'EditNameDialog').props.onName('Noor updated'); tree = panel.render();
  component(tree, 'EditNameDialog').props.onSave(); component(tree, 'EditNameDialog').props.onSave(); await tick();
  const writes = () => panel.calls.filter(call => call.path.endsWith('/name'));
  assert.equal(writes().length, 1); assert.equal(panel.group.participants[1].name, 'Noor');
  assert.equal(component(panel.render(), 'EditNameDialog').props.disabled, true);
  reject(Error('Offline')); await tick(); tree = panel.render();
  assert.equal(component(tree, 'EditNameDialog').props.name, 'Noor updated');
  assert.equal(component(tree, 'EditNameDialog').props.feedback.error, true);
  component(tree, 'EditNameDialog').props.onSave(); await tick();
  assert.equal(writes().length, 2); assert.equal(writes()[0].body.command_id, writes()[1].body.command_id);
  resolve({ id: panel.group.id, version: ++panel.group.version }); await tick();
  assert.equal(component(panel.render(), 'EditNameDialog').props.person, undefined);
  assert.equal(panel.calls.filter(call => call.path.endsWith('/email-invite')).length, 0);
  panel.unmount();
});

test('guest name save is blocked when the person joins or is removed while the dialog is open', async () => {
  for (const change of ['joined', 'removed', 'archived']) {
    const panel = settings(); let tree = await panel.add('');
    nodes(tree).find(node => node.type?.name === 'MemberRow' && node.props.person.id !== 'self')!.props.onInvite();
    component(panel.render(), 'PersonInviteDialog').props.onRename();
    tree = panel.render(); component(tree, 'EditNameDialog').props.onName('Changed');
    if (change === 'joined') panel.group.participants[1].user_id = 2;
    else if (change === 'removed') panel.group.participants[1].removed = true;
    else panel.group.archived = true;
    tree = panel.render(); const dialog = component(tree, 'EditNameDialog');
    assert.equal(dialog.props.unavailable, true); assert.equal(dialog.props.disabled, false, 'Cancel remains available'); dialog.props.onSave(); await tick();
    assert.equal(panel.calls.filter(call => call.path.endsWith('/name')).length, 0);
    panel.unmount();
  }
});


test('shared group creation starts solo and keeps optional person emails aligned', () => {
  const output:any[]=[];const app=production('CreateGroupForm.tsx',{Form:'Form', useUI: () => ({ ui: {}, motion: { enabled: false } })});
  const render=()=>app.render('CreateGroupForm',{direct:false,busy:false,onCreate:(v:any)=>output.push(v)});
  let tree=render();assert.equal(nodes(tree).filter(n=>n.type==='EmailField').length,0);
  nodes(tree).find(n=>n.props.label==='Group name')!.props.onChangeText('Trip');
  tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[0].people,[]);
  button(tree,'Add person (optional)').props.onPress();tree=render();
  nodes(tree).find(n=>n.props.label==='Person 1')!.props.onChangeText('Noor');
  nodes(tree).find(n=>n.props.label==='Email (optional)')!.props.onChangeText('noor@example.invalid');
  tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[1].emails,['noor@example.invalid']);
  button(tree,'Remove person 1').props.onPress();tree=render();button(tree,'Create group').props.onPress();assert.deepEqual(output[2].people,[]);app.unmount();
});

test('group invite preview never joins automatically; explicit duplicate presses join once', async () => {
  const calls:any[]=[],joined:string[]=[];let finish!: (value:any)=>void;
  const app=production('GroupJoinDialog.tsx',{request:async(_s:any,path:string,_m:string,body:any)=>{calls.push({path,body});if(path.endsWith('preview'))return{name:'Trip',already_member:false,version:2,people:[]};return new Promise(r=>{finish=r;});}});
  const props={session:{token:'account-A',email:'a@example.invalid'},token:'synthetic-capability',onJoined:async(id:string)=>{joined.push(id);},onCancel(){}};
  const render=()=>app.render('GroupJoinDialog',props);render();await app.commit();let tree=render();
  assert.equal(calls.length, 1);
  assert.ok(component(tree, 'TextField'));
  assert.equal(button(tree, 'Add myself'), undefined, 'an empty person list goes directly to entering a name');
  prepareJoin(app, props); tree=render();button(tree,'Join group').props.onPress();button(tree,'Join group').props.onPress();await tick();assert.equal(calls.length,2);
  finish({id:'group'});await tick();assert.deepEqual(joined,['group']);app.unmount();
});

test('group join completion after account-scope unmount cannot open another account group', async () => {
  let finish!:(v:any)=>void;let joined=0;
  const app=production('GroupJoinDialog.tsx',{request:async(_s:any,p:string)=>p.endsWith('preview')?{name:'Trip',already_member:false,version:2,people:[]}:new Promise(r=>{finish=r;})});
  const props={session:{token:'account-A',email:'a@example.invalid'},token:'synthetic',onJoined:async()=>{joined++;},onCancel(){}};
  app.render('GroupJoinDialog',props);await app.commit();prepareJoin(app, props);button(app.render('GroupJoinDialog',props),'Join group').props.onPress();await tick();app.unmount();finish({id:'group'});await tick();assert.equal(joined,0);
});

test('uncertain group link receipt is not shareable and retries the same command', async () => {
 let accepted=false;
 const panel=settings(false,async(path,body)=>path==='/invite-link'&&accepted?{id:'group',version:2,url:'https://merosplit.com/j/'+'a'.repeat(32)}:{});
 let tree=panel.render();button(tree,'Copy group link').props.onPress();await tick();tree=panel.render();
 assert.equal(nodes(tree).some(n=>n.props.title==='Share link'),false);
 accepted=true;button(tree,'Copy group link').props.onPress();await tick();
 assert.equal(nodes(panel.render()).some(n=>n.props.title==='Share link'),false);
 assert.equal(panel.toasts.at(-1), 'Link copied');
 const calls=panel.calls.filter(c=>c.path==='/invite-link');assert.equal(calls.length,2);assert.equal(calls[0].body.command_id,calls[1].body.command_id);
 panel.unmount();
});


test('group link and join command IDs are lazy and retained through uncertain retries', async () => {
  let ids = 0;
  const crypto = { randomUUID: () => `lazy-${++ids}` };
  const members = production('MembersScreen.tsx', { Crypto: crypto });
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1, participants: [{ id: 'self', name: 'You', user_id: 1 }], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const writes: any[] = [];
  const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: async (_path: string, body: any) => { writes.push(body); throw Error('Unknown response'); } };
  for (let i = 0; i < 3; i++) members.render('MemberSettings', props);
  assert.equal(ids, 0, 'ordinary renders do not consume command IDs');
  button(members.render('MemberSettings', props), 'Copy group link').props.onPress(); await tick();
  button(members.render('MemberSettings', props), 'Copy group link').props.onPress(); await tick();
  assert.equal(ids, 1); assert.deepEqual(writes.map(v => v.command_id), ['lazy-1', 'lazy-1']); members.unmount();
  const joins: any[] = [];
  const dialog = production('GroupJoinDialog.tsx', { Crypto: crypto, request: async (_session: any, path: string, _method: string, body: any) => { if (path.endsWith('preview')) return { name: 'Trip', already_member: false, version: 2, people: [] }; joins.push(body); throw Error('Unknown response'); } });
  const joinProps = { session: { token: 'account-a', email: 'a@example.invalid' }, token: 'synthetic', onJoined: async () => {}, onCancel() {} };
  dialog.render('GroupJoinDialog', joinProps); await dialog.commit(); dialog.render('GroupJoinDialog', joinProps); assert.equal(ids, 1);
  prepareJoin(dialog, joinProps);
  for (let i = 0; i < 2; i++) { button(dialog.render('GroupJoinDialog', joinProps), i === 0 ? 'Join group' : 'Try again').props.onPress(); await tick(); }
  assert.equal(ids, 2); assert.deepEqual(joins.map(v => v.command_id), ['lazy-2', 'lazy-2']); dialog.unmount();
});


test('Copy link uses the platform helper, exposes no URL and reports clipboard failure truthfully', async () => {
 for(const platform of ['native','web']) {
  let fail=true; const copied:string[]=[], commands:string[]=[];
  const url='https://merosplit.com/j/'+'b'.repeat(32);
  const app=production('MembersScreen.tsx',{Platform:{OS:platform},copyText:async(value:string|Promise<string>)=>{copied.push(await value);if(fail)throw Error(url);}});
  const group:Group={id:'group',name:'Trip',owner_id:1,version:2,participants:[{id:'self',name:'You',user_id:1}],expenses:[],settlements:[],balances:{},transfers:[],activity:[]};
  const props={group,selfId:'self',busy:false,onMembership(){},onAction:async(_path:string,body:any)=>{commands.push(body.command_id);return{id:'group',version:2,url};}};
  button(app.render('MemberSettings',props),'Copy group link').props.onPress();await tick();
  let tree=app.render('MemberSettings',props);
  assert.equal(app.toasts.at(-1),'Could not copy link. Try again.');
  assert.ok(!JSON.stringify(tree).includes(url));
  fail=false;button(tree,'Copy group link').props.onPress();await tick();tree=app.render('MemberSettings',props);
  assert.deepEqual(copied,[url,url]);assert.equal(commands[0],commands[1]);
  assert.equal(app.toasts.at(-1),'Link copied');
  assert.ok(!JSON.stringify(tree).includes(url));assert.equal(nodes(tree).some(n=>n.props.title==='Share link'),false);
  app.unmount();
 }
});


function updateModule() {
 const calls:string[]=[], state:any={currentlyRunning:{isEmergencyLaunch:false,isEmbeddedLaunch:true},isUpdatePending:false,isUpdateAvailable:false};
 const module:any={isEnabled:true,runtimeVersion:'native-fingerprint',channel:'merosplit-production',UpdateInfoType:{ROLLBACK:'rollback'},useUpdates:()=>state,
  checkForUpdateAsync:async()=>{calls.push('check');return{isAvailable:true,isRollBackToEmbedded:false};},
  fetchUpdateAsync:async()=>{calls.push('download');return{isNew:true,isRollBackToEmbedded:false,manifest:{id:"downloaded-a"}};},reloadAsync:async()=>{calls.push('reload');}};
 return {module,state,calls};
}


test('Account mounts exactly one update footer after all settings and account actions', () => {
 const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const entries:ts.JsxSelfClosingElement[]=[];
 function visit(node:ts.Node){if(ts.isJsxSelfClosingElement(node)&&node.tagName.getText(source)==='AppUpdates')entries.push(node);ts.forEachChild(node,visit);}
 visit(source);assert.equal(entries.length,1);
 const footer=entries[0],parent=footer.parent;assert.ok(ts.isJsxFragment(parent));
 assert.equal(parent.children.filter(node=>!ts.isJsxText(node)).at(-1),footer);
 const content=parent.getText(source);assert.ok(content.indexOf('<DeleteAccount')<content.indexOf('<AppUpdates'));
});


test('update restart waits for writes and rechecks live account, route, auth, foreground and payment safety', async () => {
 for(const reason of ['account changed','route changed','auth started','background','payment started']) {
  const lock={current:false};let safe=true, resolve!:()=>void, reloads=0;
  const writes=new Promise<void>(r=>{resolve=r;});
  const operation=restartForUpdate({lock,safe:()=>safe,flushWrites:()=>writes,reload:async()=>{reloads++;}});
  assert.equal(lock.current,true);safe=false;resolve();
  await assert.rejects(operation,/Finish what's in progress/,reason);assert.equal(reloads,0);assert.equal(lock.current,false);
 }
 const lock={current:false};let reloads=0;
 await assert.rejects(restartForUpdate({lock,safe:()=>true,flushWrites:async()=>{throw Error('draft write failed');},reload:async()=>{reloads++;}}),/draft write failed/);
 assert.equal(lock.current,false);assert.equal(reloads,0);
 await assert.rejects(restartForUpdate({lock,safe:()=>true,flushWrites:async()=>{},reload:async()=>{throw Error('native reload failed');}}),/native reload failed/);assert.equal(lock.current,false);
 lock.current=true;await assert.rejects(restartForUpdate({lock,safe:()=>true,flushWrites:async()=>{assert.fail();},reload:async()=>{assert.fail();}}),/Finish what's in progress/);
});

test('the actual App restart guard blocks editing and waits for pending draft and chat writes', async () => {
 const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let guard='', restart='';
 function visit(node:ts.Node) {
  if(ts.isExpressionStatement(node)&&node.getText(source).startsWith('updateSafe.current =')) guard=node.getText(source);
  if(ts.isFunctionDeclaration(node)&&node.name?.text==='restartUpdate') restart=node.getText(source);
  ts.forEachChild(node,visit);
 }
 visit(source);assert.ok(guard&&restart);
 const code=ts.transpile(`${guard}\n${restart}`,{target:ts.ScriptTarget.ES2022});
 const make=(extra:Record<string,any>={})=>{
  const session={token:'current-account'},calls:string[]=[];
  const env:any={ready:true,session,expired:false,authHeld:false,foreground:true,screen:'home',tab:'Account',busy:false,syncing:false,reading:0,pulling:false,storageError:null,appLink:null,emailEntry:null,feedbackOpen:false,alertOpen:false,upiSetup:false,pushInvitationOpen:false,returnAttemptId:null,returns:[],reviewCommand:null,newPersonInvite:null,pushTarget:null,
   hasOpenDialogs:()=>false,updateSafe:{current:false},activeSessionRef:{current:session},authEpoch:{current:1},lock:{current:false},AppState:{currentState:'active'},authHeldRef:{current:false},draftWrites:{current:Promise.resolve()},flushChatWrites:async()=>{calls.push('chat-flush');},accountOwner:()=> 'current-owner',restartForUpdate,...extra};
  return {env,calls,restart:new Function('env',`with(env){ const StaggerItem = 'StaggerItem';${code};return restartUpdate;}`)(withSharedUI(env))};
 };
 for(const state of [{hasOpenDialogs:()=>true},{screen:'expense'},{screen:'billChat'},{screen:'settle'},{busy:true},{syncing:true},{reading:1},{pushInvitationOpen:true},{authHeld:true},{returnAttemptId:'payment'},{reviewCommand:{}}]) {
  const app=make(state);
  await assert.rejects(app.restart(async()=>{assert.fail('unsafe reload');}),/Finish what's in progress/);
  assert.deepEqual(app.calls,[]);assert.equal(app.env.lock.current,false);
 }
 for(const tab of ['Groups','People','Activity','Account']){const app=make({tab});await app.restart(async()=>{app.calls.push('reload');});assert.deepEqual(app.calls,['chat-flush','reload']);}
 let release!:()=>void,chatRelease!:()=>void,reloaded=false;
 const drafts=new Promise<void>(resolve=>{release=resolve;}),chat=new Promise<void>(resolve=>{chatRelease=resolve;});
 const app=make({draftWrites:{current:drafts},flushChatWrites:()=>chat});
 const operation=app.restart(async()=>{reloaded=true;});await tick();assert.equal(reloaded,false);
 release();await tick();assert.equal(reloaded,false);chatRelease();await operation;assert.equal(reloaded,true);
});


test('group link starts the real browser clipboard write inside the click, before deferred API completion', async () => {
  let gesture = false, resolve!: (value: any) => void;
  const events: string[] = [], copied: string[] = [];
  const response = new Promise<any>(value => { resolve = value; });
  const url = 'https://merosplit.com/j/' + 'c'.repeat(32);
  class Item { data: Record<string, Promise<Blob>>; constructor(data: Record<string, Promise<Blob>>) { this.data = data; } }
  const web = production('clipboard.web.ts', { Blob, ClipboardItem: Item, navigator: { clipboard: {
    writeText: async (value: string) => { events.push('writeText'); if (!gesture) throw Error('NotAllowedError'); copied.push(value); },
    write: (items: Item[]) => { events.push('write'); if (!gesture) return Promise.reject(Error('NotAllowedError')); return Promise.all(items.map(async item => { copied.push(await (await item.data['text/plain']).text()); })).then(() => {}); },
  } } });
  const app = production('MembersScreen.tsx', { copyText: (value: string | Promise<string>) => web.invoke('copyText', value) });
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 2, participants: [{ id: 'self', name: 'You', user_id: 1 }], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: () => { events.push('api'); return response; } };
  gesture = true;
  button(app.render('MemberSettings', props), 'Copy group link').props.onPress();
  gesture = false;
  const initiatedBeforeResponse = events.includes('write');
  resolve({ id: 'group', version: 2, url }); await tick();
  try {
    assert.equal(initiatedBeforeResponse, true, 'clipboard.write must start before the API resolves and the click gesture expires');
    assert.deepEqual(events, ['api', 'write']); assert.deepEqual(copied, [url]);
    assert.equal(app.toasts.at(-1), 'Link copied');
  } finally { app.unmount(); }
});


test('clipboard helpers preserve synchronous UPI copies and native behavior, and observe rejected deferred data', async () => {
  const calls: string[] = [];
  const native = production('clipboard.ts', { Clipboard: { setString: (value: string) => calls.push(value) } });
  const first = native.invoke('copyText', 'person@upi');
  assert.deepEqual(calls, ['person@upi']); await first;
  let resolve!: (value: string) => void;
  const pending = native.invoke('copyText', new Promise<string>(value => { resolve = value; }));
  assert.deepEqual(calls, ['person@upi']); resolve('later@upi'); await pending;
  assert.deepEqual(calls, ['person@upi', 'later@upi']);
  await assert.rejects(native.invoke('copyText', Promise.reject(Error('API failed'))), /API failed/);
  assert.deepEqual(calls, ['person@upi', 'later@upi']);
  let writes = 0;
  class Item { constructor(_data: any) {} }
  const web = production('clipboard.web.ts', { Blob, ClipboardItem: Item, navigator: { clipboard: {
    writeText: (value: string) => { calls.push(value); return Promise.resolve(); },
    write: () => { writes++; return Promise.reject(Error('denied')); },
  } } });
  const upi = web.invoke('copyText', 'browser@upi');
  assert.equal(calls.at(-1), 'browser@upi'); assert.equal(writes, 0); await upi;
  let reject!: (error: Error) => void;
  const data = new Promise<string>((_resolve, fail) => { reject = fail; });
  await assert.rejects(web.invoke('copyText', data), /denied/);
  reject(Error('late API failure')); await tick();
  assert.equal(writes, 1, 'denial must not trigger a second clipboard attempt');
});

test('deferred clipboard data never resolves for a rejected receipt or removed membership or changed group', async () => {
  for (const condition of ['api', 'receipt', 'removed', 'group', 'archived', 'unmount']) {
    let resolve!: (value: any) => void, reject!: (error: Error) => void;
    const response = new Promise<any>((ok, fail) => { resolve = ok; reject = fail; });
    const copied: string[] = []; let writes = 0;
    class Item { data: Record<string, Promise<Blob>>; constructor(data: Record<string, Promise<Blob>>) { this.data = data; } }
    const web = production('clipboard.web.ts', { Blob, ClipboardItem: Item, navigator: { clipboard: {
      write: (items: Item[]) => { writes++; return Promise.all(items.map(async item => copied.push(await (await item.data['text/plain']).text()))).then(() => {}); },
    } } });
    const app = production('MembersScreen.tsx', { copyText: (value: string | Promise<string>) => web.invoke('copyText', value) });
    const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 2, participants: [{ id: 'self', name: 'You', user_id: 1 }], expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
    const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: () => response };
    button(app.render('MemberSettings', props), 'Copy group link').props.onPress();
    assert.equal(writes, 1, 'clipboard initialization precedes response validation');
    if (condition === 'removed') app.render('MemberSettings', { ...props, group: { ...group, participants: [{ ...group.participants[0], removed: true }] } });
    if (condition === 'group') app.render('MemberSettings', { ...props, group: { ...group, id: 'other' } });
    if (condition === 'archived') app.render('MemberSettings', { ...props, group: { ...group, archived: true } });
    if (condition === 'unmount') { await app.commit(); app.unmount(); }
    if (condition === 'api') reject(Error('API unavailable'));
    else resolve({ id: 'group', version: 2, url: condition === 'receipt' ? 'https://untrusted.invalid/j/secret' : 'https://merosplit.com/j/' + 'd'.repeat(32) });
    await tick(); assert.deepEqual(copied, [], condition);
    if (condition === 'api') assert.equal(app.toasts.at(-1), 'API unavailable');
    app.unmount();
  }
});


test('existing-person choice waits for explicit identity confirmation, then submit the stable ID', async () => {
  const calls:any[]=[];let done=0;
  const app=production('GroupJoinDialog.tsx',{request:async(_s:any,path:string,_m:string,body:any)=>{
    calls.push({path,body});return path.endsWith('preview')?{name:'Trip',already_member:false,version:9,people:[{id:'old-person',name:'John'}]}:{id:'group'};
  }});
  const props={session:{token:'A',email:'a@example.invalid'},token:'capability',onJoined:async()=>{done++;},onCancel(){}};
  app.render('GroupJoinDialog',props);await app.commit();
  const picker = app.render('GroupJoinDialog', props);
  assert.ok(button(picker, 'Add myself'));
  assert.equal(button(component(picker, 'ScrollView'), 'Add myself'), undefined, 'the add action stays outside the scrolling list');
  let tree=prepareJoin(app,props,'This is me');
  button(tree, 'Cancel').props.onPress();
  tree=prepareJoin(app,props,'This is me');
  assert.equal(calls.length,1,'selection does not join');
  assert.ok(nodes(tree).some(n=>n.children.includes("Bills and payments under this name will be linked to your account.")));
  button(tree,'Yes, I’m John').props.onPress();await tick();
  assert.equal(calls.length,2);assert.deepEqual(calls[1].body,{token:'capability',command_id:'id-1',participant_id:'old-person',preview_version:9});
  assert.equal(done,1);app.unmount();
});

test('a stale selected person requires refreshed choices and never silently joins as new', async () => {
  const writes:any[]=[];let previews=0;
  const app=production('GroupJoinDialog.tsx',{request:async(_s:any,path:string,_m:string,body:any)=>{
    if(path.endsWith('preview'))return{name:'Trip',already_member:false,version:++previews,people:previews===1?[{id:'old-person',name:'John'}]:[]};
    writes.push(body);throw new ApiError(409,'This person changed. Refresh and choose again.');
  }});
  const props={session:{token:'A',email:'a@example.invalid'},token:'capability',onJoined:async()=>assert.fail('not joined'),onCancel(){}};
  app.render('GroupJoinDialog',props);await app.commit();button(prepareJoin(app,props,'This is me','John'),'Yes, I’m John').props.onPress();await tick();
  let tree=app.render('GroupJoinDialog',props);assert.equal(writes.length,1);assert.equal(writes[0].participant_id,'old-person');
  button(tree,'Refresh invite').props.onPress();tree=app.render('GroupJoinDialog',props);await app.commit();tree=app.render('GroupJoinDialog',props);
  assert.equal(button(tree,'This is me'),undefined);assert.ok(component(tree,'TextField'));assert.equal(button(tree,'Join group').props.disabled,true,'refresh requires a new name');assert.equal(writes.length,1);app.unmount();
});

test('full-screen join keeps its header inside a modal-local safe area through confirmation, 409 and Refresh', async () => {
  let previews = 0;
  const app = production('GroupJoinDialog.tsx', { request: async (_session: any, path: string) => {
    if (path.endsWith('preview')) return { name: 'Trip', already_member: false, version: ++previews, people: previews === 1 ? [{ id: 'old-person', name: 'John' }] : [] };
    throw new ApiError(409, 'This person changed. Refresh and choose again.');
  } });
  const props = { session: { token: 'A', email: 'a@example.invalid' }, token: 'capability', onJoined: async () => assert.fail('not joined'), onCancel() {} };
  const states: [string, Element][] = [['loading', app.render('GroupJoinDialog', props)]];
  await app.commit();
  states.push(['loaded', app.render('GroupJoinDialog', props)]);
  button(states.at(-1)![1], 'This is me').props.onPress();
  states.push(['confirmation', app.render('GroupJoinDialog', props)]);
  button(states.at(-1)![1], 'Yes, I’m John').props.onPress(); await tick();
  states.push(['rejected409', app.render('GroupJoinDialog', props)]);
  button(states.at(-1)![1], 'Refresh invite').props.onPress();
  app.render('GroupJoinDialog', props); await app.commit();
  states.push(['refreshed', app.render('GroupJoinDialog', props)]);
  const navigation = production('AppNavigation.tsx', { SafeAreaView: 'SafeAreaView', StatusBar: 'StatusBar', KeyboardAvoidingView: 'KeyboardAvoidingView', radii: {} });
  for (const [state, tree] of states) {
    assert.equal(tree.type, 'Modal'); assert.equal(tree.props.presentationStyle, 'fullScreen');
    // A full-screen native Modal is a separate root. Its AppFrame must measure
    // that root's insets rather than using the presenting screen's provider.
    const provider = tree.children[0];
    assert.equal(provider.type, 'SafeAreaProvider', `${state}: modal-local inset measurement`);
    const frame = provider.children[0]; assert.equal(frame.type, 'AppFrame');
    const safeFrame = navigation.render('AppFrame', { children: frame.children });
    assert.equal(safeFrame.type, 'View');const safeContent=component(safeFrame,'SafeAreaView');assert.ok(safeContent);assert.deepEqual(safeContent.props.edges,{top:'maximum',left:'additive',right:'additive',bottom:'additive'});
    assert.ok(component(frame, 'ScreenHeader'), `${state}: header stays inside the inset frame`);
    assert.equal(tree.props.accessibilityLabel, 'Join group'); assert.ok(component(frame, 'ScrollView'));
  }
  assert.equal(previews, 2); assert.ok(component(states.at(-1)![1], 'TextField')); assert.ok(button(states.at(-1)![1], 'Join group'));
  app.unmount();
});

test('member rows show a wrapped account email to ordinary members separately from invite contact', () => {
  const app=production('MembersScreen.tsx');const group:Group={id:'g',name:'Trip',owner_id:1,version:1,participants:[],expenses:[],settlements:[],balances:{},transfers:[],activity:[]};
  const email='a.very.long.authoritative.account.address@example.invalid';
  const props={group,person:{id:'p',name:'John Doe',user_id:2,account_email:email,email:'old-contact@example.invalid'},selfId:'viewer',organizer:false,disabled:false,working:false,feedback:null,cooldown:0,contactChanged:false,onAddEmail(){},onRename(){},onSend(){},onRemove(){}};
  const tree=app.render('MemberRow',props),text=nodes(tree).find(n=>n.children.includes(email));assert.ok(text);assert.equal(text.props.numberOfLines,undefined);assert.equal(text.props.accessibilityLabel,email);
  assert.equal(nodes(tree).some(n=>n.children.includes(props.person.email)),false);
  const removed=app.render('MemberRow',{...props,person:{...props.person,removed:true}});assert.equal(nodes(removed).some(n=>n.children.includes(email)),false);app.unmount();
});

test('actual App join callback adopts only the active account and ignores late account-switch results', async () => {
  const source=ts.createSourceFile('App.tsx',readFileSync(new URL('../App.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let callback:ts.ArrowFunction|undefined;
  function visit(node:ts.Node){if(ts.isJsxSelfClosingElement(node)&&node.tagName.getText(source)==='GroupJoinDialog'){
    const attr=node.attributes.properties.find(p=>ts.isJsxAttribute(p)&&p.name.getText(source)==='onJoined') as ts.JsxAttribute;
    callback=(attr.initializer as ts.JsxExpression).expression as ts.ArrowFunction;
  }ts.forEachChild(node,visit);}visit(source);assert.ok(callback);
  for(const changeAt of ['none','before','fetch','save','load']){
    const session={token:'A',userId:'a'},active={current:{token:changeAt==='before'?'B':'A'}},calls:string[]=[];
    const env={session,activeSessionRef:active,scopeGeneration:{current:0},authHeldRef:{current:false},accountOwner:(v:any)=>v.userId,
      fetchGroup:async()=>{calls.push('fetch');if(changeAt==='fetch')active.current.token='B';return{id:'g'};},
      getDatabase:async()=>({}),saveGroup:async(_db:any,owner:any)=>{assert.equal(owner,'a');calls.push('save');if(changeAt==='save')active.current.token='B';},
      refreshInvitation:async (_session:unknown,current:()=>boolean)=>{assert.ok(current());calls.push('refresh-invitation');},
      forgetGroupInvite:()=>calls.push('forget'),saveGroupInvite:async()=>{},setAppLink(){},navigate(){calls.push('open');},load:async()=>{calls.push('load');if(changeAt==='load')active.current.token='B';},setPushOpportunity:(value:any)=>{assert.equal(value.token,'A');assert.equal(value.groupId,'g');calls.push('push-opportunity');}};
    const code=ts.transpile('const done='+callback!.getText(source),{target:ts.ScriptTarget.ES2022});
    const run=new Function('env',`with(env){${code};return done;}`)(withSharedUI(env));await run('g');
    const opened = ['fetch','save','refresh-invitation','forget','open','load'];
    assert.deepEqual(calls,changeAt==='none'?[...opened,'push-opportunity']:changeAt==='load'?opened:changeAt==='before'?[]:changeAt==='fetch'?['fetch']:['fetch','save']);
  }
});

test('Previous members appear only in the counted dialog, leaving historical records untouched', () => {
  const app = production('MembersScreen.tsx');
  const group: Group = { id: 'history-group', name: 'Trip', owner_id: 1, version: 4,
    participants: [{ id: 'self', name: 'You', user_id: 1 }, { id: 'active', name: 'Sam', user_id: 2 },
      { id: 'old', name: 'John Doe', user_id: 3, removed: true, account_email: 'john@example.invalid' }],
    expenses: [], settlements: [], balances: { old: '1200' }, transfers: [], activity: [] };
  const before = JSON.stringify(group);
  const props = { group, selfId: 'self', busy: false, onMembership() {}, onAction: async () => { throw new Error('Read-only dialog must not write'); } };
  const render = () => app.render('MemberSettings', props);
  const active = (tree: any) => nodes(tree).filter(node => node.type?.name === 'MemberRow').map(node => node.props.person.id);
  let tree = render();
  assert.deepEqual(active(tree), ['self', 'active']);
  assert.equal(component(tree, 'PreviousMembersDialog').props.visible, false);
  const row = nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Previous members')!;
  assert.equal(row.props.value, '1'); row.props.onPress();
  tree = render();
  const dialog = component(tree, 'PreviousMembersDialog');
  assert.deepEqual(dialog.props.people.map((person: any) => person.id), ['old']);
  assert.deepEqual(active(tree), ['self', 'active']);
  const contents = app.invoke('PreviousMembersDialog', dialog.props);
  assert.deepEqual(nodes(contents).filter(node => node.type === 'Avatar').map(node => node.props.name), ['John Doe']);
  assert.deepEqual(nodes(contents).filter(node => node.type === 'Text').map(node => node.children.join('')), ['John Doe']);
  assert.equal(nodes(contents).some(node => /Remove|Restore|Invite/.test(node.props.title ?? '')), false);
  component(contents, 'CloseDialogActions').props.onClose();
  assert.equal(component(render(), 'PreviousMembersDialog').props.visible, false);
  assert.equal(JSON.stringify(group), before, 'participants, balances and historical records stay intact');
  group.participants = group.participants.filter(person => !person.removed);
  assert.equal(nodes(render()).some(node => node.props.label === 'Previous members'), false);
});

test('person invite shares reuse one link after missing, cancelled and successful share results', async () => {
  let result: unknown;
  let shares = 0, invites = 0;
  const app = production('MembersScreen.tsx', {
    publicAppUrl: (url: string) => url,
    Share: { sharedAction: 'sharedAction', share: async () => { shares++; return result; } },
  });
  const group: Group = { id: 'group', name: 'Trip', owner_id: 1, version: 1,
    participants: [{ id: 'self', name: 'You', user_id: 1 }, { id: 'friend', name: 'Friend', user_id: null }],
    expenses: [], settlements: [], balances: {}, transfers: [], activity: [] };
  const render = () => app.render('MemberSettings', { group, selfId: 'self', busy: false, onMembership() {},
    onAction: async () => { invites++; return { url: 'https://merosplit.com/invite/example' }; } });
  const assertNoError = (tree: Element) => assert.equal(nodes(tree).some(node => node.props.feedback?.error), false);
  try {
    nodes(render()).find(node => node.type?.name === 'MemberRow' && node.props.person.id === 'friend')!.props.onInvite();
    component(render(), 'PersonInviteDialog').props.onShare(); await tick();
    assertNoError(render());
    const retry = async () => { component(render(), 'PersonInviteDialog').props.onShare(); await tick(); assertNoError(render()); };
    await retry();
    result = { action: 'dismissedAction' }; await retry();
    assert.ok(component(render(), 'PersonInviteDialog').props.person);
    result = { action: 'sharedAction' }; await retry();
    assert.ok(component(render(), 'PersonInviteDialog').props.person);
    assert.equal(invites, 1);
    assert.equal(shares, 4);
  } finally { app.unmount(); }
});

function updatesApp(native = updateModule(), extra: Record<string, any> = {}) {
 const clock = { now: 1_000_000 }, modal = { open: false };
 const host = production('useAppUpdates.ts', { Updates:native.module, checkStoreUpdate:async()=>null, appStores:{ios:{name:'App Store',native:'itms-apps://itunes.apple.com/app/id6823916128',web:'https://apps.apple.com/app/merosplit/id6823916128'},android:{name:'Google Play',native:'market://details?id=com.omshejul.splitdumb',web:'https://play.google.com/store/apps/details?id=com.omshejul.splitdumb'}}, Date:{now:()=>clock.now}, hasOpenDialogs:()=>modal.open, subscribeDialogs(){return()=>{};}, useSyncExternalStore:(_subscribe:any,snapshot:any)=>snapshot(), ...extra });
 const view = production('AppUpdates.tsx', {Dialog:{Title:'Dialog.Title',Content:'Dialog.Content',Actions:'Dialog.Actions'},...extra});
 const options = {baseUrl:'https://merosplit.com',enabled:true,online:true,foreground:true,safe:true,busy:false,onRestart:async(reload:()=>Promise<void>)=>reload()};
 let update:any;
 const render = (changes:Record<string,any>={}) => {Object.assign(options,changes);update=host.render('useAppUpdates',options);return update;};
 return {native,clock,modal,options,render,commit:host.commit,unmount:host.unmount,timer:host.timer,
  tree:()=>view.render('AppUpdates',{update}),prompt:()=>view.render('AppUpdatePrompt',{update})};
}

test('automatic launch checks and downloads, then asks once before a safe restart',async()=>{
 const app=updatesApp(),lock={current:false};let flushed=0;
 app.render({onRestart:(reload:()=>Promise<void>)=>restartForUpdate({lock,safe:()=>true,flushWrites:async()=>{flushed++;},reload})});await app.commit();
 let update=app.render();assert.deepEqual(app.native.calls,['check','download']);assert.equal(update.promptVisible,true);
 const prompt = component(app.prompt(), 'KeyboardDialog');
 assert.equal(prompt.props.visible, true);
 assert.equal(prompt.props.blocksAppRestart, false);
 assert.equal(prompt.props.placement, 'bottom');
 assert.ok(JSON.stringify(app.prompt()).includes('MeroSplit will reopen with the update.'));
 assert.equal(component(app.prompt(), 'CancelDialogActions').props.onCancel, update.later);
 button(app.prompt(),'Restart now').props.onPress();
 const closing=component(app.prompt(),'KeyboardDialog');
 assert.equal(closing.props.visible,false);
 assert.equal(flushed,0);
 closing.props.onDismissed();await tick();update=app.render();
 assert.equal(flushed,1);assert.deepEqual(app.native.calls,['check','download','reload']);assert.equal(update.label,'Restarting…');assert.equal(button(app.prompt(),'Restarting…').props.disabled,true);assert.equal(lock.current,true);app.unmount();
});

test('Later suppresses the same update across activity and foreground changes, and the footer can reopen it',async()=>{
 const app=updatesApp();app.render();await app.commit();let update=app.render();update.later();assert.equal(app.render().promptVisible,false);
 app.clock.now+=600_000;app.render().engage();app.render({foreground:false});await app.commit();app.render({foreground:true});await app.commit();assert.equal(app.render().promptVisible,false);assert.deepEqual(app.native.calls,['check','download']);
 app.render().check();await tick();assert.equal(app.render().promptVisible,true);assert.deepEqual(app.native.calls,['check','download']);
 app.render().later();app.native.state.isUpdatePending=true;app.native.state.downloadedUpdate={updateId:'downloaded-a'};assert.equal(app.render().promptVisible,false);
 app.native.state.downloadedUpdate={updateId:'downloaded-b'};assert.equal(app.render().promptVisible,true);app.unmount();
});

test('checks run on resume and activity after five minutes, while manual checks bypass the cooldown',async()=>{
 const native=updateModule();native.module.checkForUpdateAsync=async()=>{native.calls.push('check');return{isAvailable:false,isRollBackToEmbedded:false};};
 const app=updatesApp(native);const firstEngage=app.render().engage;await app.commit();assert.deepEqual(native.calls,['check']);
 for(let i=0;i<20;i++)firstEngage();await tick();assert.deepEqual(native.calls,['check']);
 app.clock.now+=299_999;app.render({foreground:false});await app.commit();app.render({foreground:true});await app.commit();assert.deepEqual(native.calls,['check']);
 app.clock.now++;firstEngage();await tick();assert.deepEqual(native.calls,['check','check']);
 app.render().check();await tick();assert.deepEqual(native.calls,['check','check','check']);
 app.clock.now+=300_000;app.render({foreground:false});await app.commit();app.render({foreground:true});await app.commit();assert.equal(native.calls.length,4);app.unmount();
});

test('native startup work and a recent native check are reused rather than duplicated',async()=>{
 const app=updatesApp();app.native.state.isStartupProcedureRunning=true;app.render();await app.commit();assert.deepEqual(app.native.calls,[]);
 app.native.state.isStartupProcedureRunning=false;app.native.state.lastCheckForUpdateTimeSinceRestart={getTime:()=>app.clock.now};app.render();await app.commit();assert.deepEqual(app.native.calls,[]);
 app.native.state.isUpdateAvailable=true;app.render();await app.commit();assert.deepEqual(app.native.calls,['download']);assert.equal(app.render().promptVisible,true);app.unmount();
});

test('automatic failures stay quiet, respect cooldown and connectivity, and manual failures stay inline',async()=>{
 const app=updatesApp();app.native.module.checkForUpdateAsync=async()=>{app.native.calls.push('check');throw Error('private-provider');};
 app.render({online:false});await app.commit();assert.deepEqual(app.native.calls,[]);assert.equal(app.render().error,'');
 app.render({online:true});await app.commit();assert.deepEqual(app.native.calls,['check']);assert.equal(app.render().error,'');
 app.render().engage();await tick();assert.equal(app.native.calls.length,1);
 app.render().check();await tick();assert.equal(app.render().error,"Couldn't check for updates. Try again.");assert.ok(!JSON.stringify(app.tree()).includes('private-provider'));
 app.render({online:false}).check();await tick();assert.equal(app.render().error,'Connect to the internet and try again.');
 app.clock.now+=300_000;app.render({online:true});await app.commit();assert.equal(app.native.calls.length,3);assert.equal(app.render().error,'');app.unmount();
});

test('only manual no-update checks show a brief result, then reset',async()=>{
 const app=updatesApp();app.native.module.checkForUpdateAsync=async()=>({isAvailable:false,isRollBackToEmbedded:false});
 app.render();await app.commit();assert.equal(app.render().label,'Check for update');
 app.render().check();await tick();let update=app.render();await app.commit();assert.equal(update.label,'No new updates');assert.equal(button(app.tree(),'No new updates').props.icon,'check');assert.equal(update.promptVisible,false);
 app.timer();assert.equal(app.render().label,'Check for update');app.unmount();
});

test('download progress stays in the footer and completion never restarts without consent',async()=>{
 const app=updatesApp();let checked!:(value:any)=>void,downloaded!:(value:any)=>void;
 app.native.module.checkForUpdateAsync=()=>new Promise(resolve=>{checked=resolve;});app.native.module.fetchUpdateAsync=()=>new Promise(resolve=>{downloaded=resolve;});
 app.render();await app.commit();assert.equal(app.render().label,'Checking…');assert.equal(app.render().promptVisible,false);
 checked({isAvailable:true,isRollBackToEmbedded:false});await tick();assert.equal(app.render().label,'Downloading…');
 app.native.state.isDownloading=true;
 for(const [value,label] of [[0,'Downloading 0%'],[.42,'Downloading 42%'],[1,'Downloading 100%'],[Infinity,'Downloading…']] as const){app.native.state.downloadProgress=value;app.render();const action=button(app.tree(),label);assert.equal(action.props.disabled,true);assert.equal(action.props.accessibilityState.busy,true);assert.equal(action.props.icon({color:'white'}).children[0].type,'LoadingSpinner');}
 app.native.state.isDownloading=false;downloaded({isNew:true,isRollBackToEmbedded:false,manifest:{id:'downloaded-a'}});await tick();assert.equal(app.render().promptVisible,true);assert.ok(!app.native.calls.includes('reload'));app.unmount();
});

test('the ready prompt waits for a safe screen, foreground and every other modal to close',async()=>{
 const app=updatesApp();app.render({safe:false});await app.commit();assert.equal(app.render().promptVisible,false);assert.deepEqual(app.native.calls,['check','download']);
 assert.equal(app.render({safe:true}).promptVisible,true);
 for(const changes of [{safe:false},{foreground:false},{enabled:false},{busy:true}]){
  app.render(changes).restart();await tick();assert.equal(app.render().promptVisible,false);assert.ok(!app.native.calls.includes('reload'));app.render({safe:true,foreground:true,enabled:true,busy:false});
 }
 app.modal.open=true;assert.equal(app.render().promptVisible,false);app.render().restart();await tick();assert.ok(!app.native.calls.includes('reload'));
 app.modal.open=false;assert.equal(app.render().promptVisible,true);app.render().restart();await tick();assert.ok(app.native.calls.includes('reload'));app.unmount();
});

test('a pending native download is reusable offline, with restart failure and retry inside the single prompt',async()=>{
 const app=updatesApp();app.native.state.isUpdatePending=true;app.native.state.downloadedUpdate={updateId:'ready-a'};
 let blocked=true;app.render({online:false,onRestart:async(reload:()=>Promise<void>)=>{if(blocked)throw Error('Finish what is in progress.');await reload();}});await app.commit();assert.deepEqual(app.native.calls,[]);assert.equal(app.render().promptVisible,true);
 app.render().restart();await tick();assert.equal(app.render().error,'Finish what is in progress.');assert.equal(app.render().promptVisible,true);
 blocked=false;app.render().restart();await tick();assert.deepEqual(app.native.calls,['reload']);app.unmount();
});

test('startup, manual and activity triggers cannot overlap and stale callbacks reuse a completed download',async()=>{
 const app=updatesApp();let resolve!:(value:any)=>void;app.native.module.checkForUpdateAsync=()=>{app.native.calls.push('check');return new Promise(r=>{resolve=r;});};
 const first=app.render();await app.commit();first.check();first.engage();await tick();assert.deepEqual(app.native.calls,['check']);
 resolve({isAvailable:true,isRollBackToEmbedded:false});await tick();app.render();app.clock.now+=300_000;first.engage();await tick();assert.deepEqual(app.native.calls,['check','download']);app.unmount();
});

test('backgrounding or signing out during a check does not start a download or a prompt',async()=>{
 for(const changes of [{foreground:false},{enabled:false},{online:false}]){
  const app=updatesApp();let resolve!:(value:any)=>void;app.native.module.checkForUpdateAsync=()=>new Promise(r=>{resolve=r;});app.render();await app.commit();app.render(changes);resolve({isAvailable:true,isRollBackToEmbedded:false});await tick();assert.deepEqual(app.native.calls,[]);assert.equal(app.render().promptVisible,false);app.unmount();
 }
});

test('unmount during checking or downloading cannot start another step or restart',async()=>{
 for(const stage of ['check','download']){
  const app=updatesApp();let resolve!:(value:any)=>void;if(stage==='check')app.native.module.checkForUpdateAsync=()=>new Promise(r=>{resolve=r;});else app.native.module.fetchUpdateAsync=()=>new Promise(r=>{resolve=r;});
  app.render();await app.commit();app.unmount();resolve(stage==='check'?{isAvailable:true,isRollBackToEmbedded:false}:{isNew:true,isRollBackToEmbedded:false,manifest:{id:'downloaded-a'}});await tick();assert.ok(!app.native.calls.includes('download'));assert.ok(!app.native.calls.includes('reload'));
 }
});

test('rollback uses the same downloaded-update prompt, and empty downloads remain retryable',async()=>{
 const app=updatesApp();app.native.module.checkForUpdateAsync=async()=>({isAvailable:false,isRollBackToEmbedded:true});app.native.module.fetchUpdateAsync=async()=>({isNew:false,isRollBackToEmbedded:true});
 app.render();await app.commit();assert.equal(app.render().promptVisible,true);app.render().restart();await tick();assert.deepEqual(app.native.calls,['reload']);app.unmount();
 const empty=updatesApp();empty.native.module.fetchUpdateAsync=async()=>({isNew:false,isRollBackToEmbedded:false});empty.render();await empty.commit();assert.equal(empty.render().promptVisible,false);empty.render().check();await tick();assert.equal(empty.render().label,'No new updates');empty.unmount();
});

test('unsupported runtimes, web and development builds never check, download or show a restart prompt',async()=>{
 for(const extra of [{Platform:{OS:'web'}},{__DEV__:true},{channel:'merosplit-1-1-testing'},{channel:null},{runtimeVersion:null},{isEnabled:false}]){
  const native=updateModule();Object.assign(native.module,extra);const app=updatesApp(native,extra);app.render();await app.commit();app.render().check();app.render().restart();await tick();assert.deepEqual(native.calls,[]);assert.equal(app.render().promptVisible,false);assert.equal(button(app.tree(),'Check for update'),undefined);app.unmount();
 }
});

test('the footer still reports the installed binary rather than the downloaded manifest version',()=>{
 const app=updatesApp(undefined,{Constants:{expoConfig:{version:'99.9',ios:{buildNumber:'999'}}}});app.native.state.currentlyRunning.updateId='embedded';app.native.state.isUpdatePending=true;app.render();let text=JSON.stringify(app.tree());assert.ok(text.includes('Version 1.2 (27)'));assert.ok(text.includes('Built-in version'));assert.ok(!text.includes('99.9'));assert.ok(!text.includes('Update installed'));
 app.native.state.currentlyRunning.isEmbeddedLaunch=false;app.render();assert.ok(JSON.stringify(app.tree()).includes('Update installed'));app.native.state.currentlyRunning.isEmergencyLaunch=true;app.render();assert.ok(JSON.stringify(app.tree()).includes('after an update problem'));app.unmount();
});


test('unavailable group invitations show a useful exit without retrying permanent errors', async () => {
  for (const status of [403, 404]) {
    let cancelled = 0, requests = 0;
    const app = production('GroupJoinDialog.tsx', { request: async () => { requests++; throw new ApiError(status, status === 403 ? 'Ask the organizer to add you again' : 'This invite link is unavailable'); } });
    const props = { session: { token: 'A', email: 'a@example.invalid' }, token: 'capability', onJoined: async () => assert.fail('not joined'), onCancel() { cancelled++; } };
    app.render('GroupJoinDialog', props); await app.commit(); const tree = app.render('GroupJoinDialog', props);
    assert.equal(button(tree, 'Refresh invite'), undefined);
    const message = component(tree, 'ErrorText').children.join('');
    assert.match(message, status === 404 ? /ask.*new link/i : /organizer/i);
    button(tree, 'Cancel').props.onPress(); assert.equal(cancelled, 1); assert.equal(requests, 1); app.unmount();
  }
});

test('temporary group invite preview failures retry, and existing members open without choosing another identity', async () => {
  let requests = 0; const calls: any[] = [], joined: string[] = [];
  const app = production('GroupJoinDialog.tsx', { request: async (_session: any, path: string, _method: string, body: any) => {
    calls.push({ path, body });
    if (path.endsWith('preview')) { if (++requests === 1) throw Error('Could not connect'); return { name: 'Trip', already_member: true, version: 2, people: [] }; }
    return { id: 'group' };
  } });
  const props = { session: { token: 'A', email: 'a@example.invalid' }, token: 'capability', onJoined: async (id: string) => { joined.push(id); }, onCancel() {} };
  app.render('GroupJoinDialog', props); await app.commit();
  button(app.render('GroupJoinDialog', props), 'Refresh invite').props.onPress(); app.render('GroupJoinDialog', props); await app.commit();
  const tree = app.render('GroupJoinDialog', props); assert.equal(component(tree, 'TextField'), undefined); assert.equal(calls.length, 2);
  button(tree, 'Open group').props.onPress(); await tick(); assert.deepEqual(calls[2].body, { token: 'capability', command_id: 'id-1' }); assert.deepEqual(joined, ['group']); app.unmount();
});

test('empty group invite starts with the account name and allows editing without returning to an empty picker', async () => {
  const calls: any[] = []; let cancelled = 0;
  const app = production('GroupJoinDialog.tsx', { request: async (_session: any, path: string, _method: string, body: any) => { calls.push({ path, body }); return { name: 'Trip', already_member: false, version: 2, people: [] }; } });
  const props = { session: { token: 'A', email: 'a@example.invalid', displayName: 'Alex' }, token: 'capability', onJoined: async () => assert.fail('not joined'), onCancel() { cancelled++; } };
  app.render('GroupJoinDialog', props); await app.commit(); let tree = app.render('GroupJoinDialog', props);
  assert.equal(component(tree, 'TextField').props.value, 'Alex');
  assert.ok(button(tree, 'Join group')); assert.equal(calls.length, 1, 'showing the name does not join');
  component(tree, 'ScreenHeader').props.onBack(); assert.equal(cancelled, 1); assert.equal(calls.length, 1); app.unmount();
});


test('Simplify is group-wide, available to active members and disabled only for pending payments or starting balances', async () => {
  const app=settings();
  app.group.can_change_simplify=true;
  app.group.balances={a:"-50000",b:"50000"};
  app.group.transfers=[{sender:"a",recipient:"b",amount:"50000"}];
  let control=component(app.render(),'SwitchRow');
  assert.equal(control.props.value,true); assert.equal(control.props.disabled,false);
  control.props.onValueChange(false); await tick();
  assert.deepEqual(app.calls.at(-1),{path:'/simplify',body:{simplify_debts:false,version:1}});
  app.group.can_change_simplify=false;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.group.can_change_simplify=true; app.group.owner_id=2;
  control=component(app.render(),'SwitchRow'); assert.equal(control.props.disabled,false);
  control.props.onValueChange(true); await tick();
  assert.equal(app.calls.at(-1)?.path,'/simplify');
  app.group.participants[0].removed=true;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.group.participants[0].removed=false; app.group.participants[0].user_id=null;
  assert.equal(component(app.render(),'SwitchRow').props.disabled,true);
  app.unmount();
});


test('personal shared-link invitations have no approval step, including old pending claims', () => {
  const app = production('PersonInviteDialog.tsx', { CloseDialogActions: 'CloseDialogActions' });
  const invitation = { id: 'pending', participant_id: 'friend', claimant_id: 2, claimant_email: 'friend@example.invalid', approved: false, revoked: false };
  let revoked = false;
  const props = { person: { id: 'friend', name: 'Harshit' }, invites: [invitation], busy: false, canInvite: true,
    canEditContact: false, canRename: true, canRemove: true, onRevoke: (value: unknown) => { assert.equal(value, invitation); revoked = true; } };
  const tree = app.render('PersonInviteDialog', props);
  assert.equal(component(tree, 'Dialog.Title').children[0], 'Invite Harshit');
  assert.equal(button(tree, 'Approve request'), undefined);
  assert.ok(nodes(tree).some(node => node.type === 'SettingsRow' && node.props.label === 'Share invite link'));
  button(tree, 'Revoke invite').props.onPress(); assert.equal(revoked, true);
  const joined = app.render('PersonInviteDialog', { ...props, person: { ...props.person, user_id: 2 }, invites: [{ ...invitation, approved: true }] });
  assert.equal(component(joined, 'Dialog.Title').children[0], 'Manage Harshit');
  assert.equal(button(joined, 'Approve request'), undefined);
});

test('background and manual checks prompt before opening a newer store release, ahead of a downloaded OTA', async () => {
 for (const os of ['ios','android']) {
  const calls:any[] = [], opened:string[] = [];
  let newer = '1.2.4:35';
  const linking = { async openURL(url:string) { assert.equal(this, linking); opened.push(url); } };
  const app=updatesApp(undefined,{Platform:{OS:os},Linking:linking,Constants:{expoConfig:{version:'99',ios:{buildNumber:'999'}}},checkStoreUpdate:async(...args:any[])=>{calls.push(args);return newer;}});
  app.native.state.isUpdatePending=true;app.native.state.downloadedUpdate={updateId:'pending-ota'};
  app.render({safe:false});await app.commit();await tick();
  assert.equal(app.render().promptVisible,false);
  app.render({safe:true});assert.equal(component(app.prompt(),'KeyboardDialog').props.label,'Update your app');
  assert.equal(calls[0][1],os);assert.equal(calls[0][2],'27','read installed native metadata, not the OTA manifest');
  assert.equal(calls[0][3],'1.2','read the installed native version, not the OTA manifest');
  assert.deepEqual(opened,[]);assert.deepEqual(app.native.calls,[]);

  app.render().later();app.clock.now+=300_000;app.render().engage();await tick();
  assert.equal(app.render().promptVisible,false,'Later suppresses the same release');
  newer='1.2.5:35';app.clock.now+=300_000;app.render().engage();await tick();
  assert.equal(app.render().promptVisible,true,'a new version reusing the build number can prompt again');
  app.render().later();
  app.render().check();await tick();
  const update=app.render(), store=os==='ios'?'App Store':'Google Play';
  assert.equal(update.label,'Update available');
  assert.equal(update.promptVisible,true);
  assert.deepEqual(opened,[]);
  button(app.prompt(),`Open ${store}`).props.onPress();await tick();
  assert.deepEqual(opened,[os==='ios'?'itms-apps://itunes.apple.com/app/id6823916128':'market://details?id=com.omshejul.splitdumb']);
  assert.equal(app.render().promptVisible,false);
  assert.equal(button(app.tree(),update.label).props.icon,'external');app.unmount();
 }
});

test('the first manual check shows a dialog and only its store button opens the external app', async () => {
  for (const platform of ['ios', 'android']) {
    const opened: string[] = [];
    const app = updatesApp(undefined, { Platform: { OS: platform }, checkStoreUpdate: async () => '33', Linking: { async openURL(url: string) { opened.push(url); } } });
    const state = app.render();
    assert.equal(state.storeAvailable, false);
    state.check(); await tick();
    assert.deepEqual(opened, []);
    assert.equal(app.render().promptVisible, true);
    button(app.prompt(), platform === 'ios' ? 'Open App Store' : 'Open Google Play').props.onPress(); await tick();
    assert.deepEqual(opened, [platform === 'ios' ? 'itms-apps://itunes.apple.com/app/id6823916128' : 'market://details?id=com.omshejul.splitdumb']);
    assert.equal(app.render().promptVisible, false);
    app.unmount();
  }
});

test('the store action falls back to HTTPS and keeps failed handoffs retryable inside the dialog', async () => {
 let failAll=false;const opened:string[]=[];
 const app=updatesApp(undefined,{Platform:{OS:'ios'},checkStoreUpdate:async()=>'33',Linking:{async openURL(url:string){opened.push(url);if(!url.startsWith('https:')||failAll)throw Error('private failure');}}});
 app.render();await app.commit();await tick();
 app.render().openStore();await tick();
 assert.equal(opened.length,2);assert.equal(app.render().error,'');
 failAll=true;app.render().check();await tick();app.render().openStore();await tick();
 const update=app.render();
 assert.equal(update.error,"Couldn't open the store. Try again.");
 assert.equal(update.promptVisible,true);assert.equal(button(app.prompt(),'Open App Store').props.disabled,false);app.unmount();
});
test('a failed store lookup cannot report No new updates but still permits a compatible OTA', async () => {
 for(const available of [false,true]) {
  const native=updateModule();native.module.checkForUpdateAsync=async()=>({isAvailable:available,isRollBackToEmbedded:false});
  const app=updatesApp(native,{checkStoreUpdate:async()=>{throw Error('private lookup failure');}});
  app.render();await app.commit();
  if(available){app.native.state.isUpdatePending=false;}
  app.render().check();await tick();
  if(available)assert.equal(app.render().promptVisible,true);
  else{assert.equal(app.render().none,false);assert.equal(app.render().error,"Couldn't check for updates. Try again.");}
  app.unmount();
 }
});
test('a late store check never opens an external app after background, sign-out or unmount', async () => {
 for(const change of ['background','signout','unmount']) {
  let resolve!:(value:string)=>void,opened=0;
  const app=updatesApp(undefined,{checkStoreUpdate:()=>new Promise<string>(done=>{resolve=done;}),Linking:{openURL:async()=>{opened++;}}});
  app.native.state.isUpdatePending=true;app.render();await app.commit();
  if(change==='unmount')app.unmount();else app.render(change==='background'?{foreground:false}:{enabled:false});
  resolve('33');await tick();assert.equal(opened,0);
  if(change!=='unmount')assert.equal(app.render().promptVisible,false);
  app.unmount();
 }
});

test('Archive uses the destructive dialog and writes only after confirmation', async () => {
  const app = settings();
  try {
    button(app.render(), 'Archive group').props.onPress();
    let dialog = component(app.render(), 'ConfirmDialog');
    assert.equal(dialog.props.visible, true);
    assert.equal(dialog.props.action, 'Archive group');
    assert.equal(app.calls.length, 0);
    dialog.props.onCancel();
    assert.equal(component(app.render(), 'ConfirmDialog').props.visible, false);
    button(app.render(), 'Archive group').props.onPress();
    dialog = component(app.render(), 'ConfirmDialog');
    dialog.props.onConfirm();
    await tick();
    assert.deepEqual(app.calls, [{ path: '/archive', body: { archived: true } }]);
  } finally {
    app.unmount();
  }
});

test('Previous balance agreement opens inside the balance dialog and confirms the current record', () => {
  const app = production('PreviousBalances.tsx', { formatMoney: (value: string) => value, NoticeBanner: 'NoticeBanner' });
  const opening = { id: 'opening', balances: { self: '-500' }, source: 'Splitwise', cutoff: '2026-10-29', acknowledgments: {}, accepted: false };
  const props = { group: { participants: [{ id: 'self', name: 'You', user_id: 1 }], opening_balance: opening }, selfId: 'self', disabled: false };
  const agreed: string[] = [];
  const render = (group = props.group) => app.render('PreviousBalances', { ...props, group, onAgree: (id: string) => agreed.push(id) });

  button(render(), 'I agree to my previous balance').props.onPress();
  const confirmation = component(component(render(), 'DetailDialog'), 'ConfirmDialog');
  assert.equal(confirmation.props.visible, true);
  assert.equal(component(render({ ...props.group, opening_balance: { ...opening, id: 'new' } }), 'ConfirmDialog').props.visible, false);
  confirmation.props.onCancel();
  assert.deepEqual(agreed, []);
  button(render(), 'I agree to my previous balance').props.onPress();
  component(component(render(), 'DetailDialog'), 'ConfirmDialog').props.onConfirm();
  assert.deepEqual(agreed, ['opening']);
});

test('Discard saved change opens inside its saved-changes detail dialog', () => {
  const app = production('AccountRecovery.tsx');
  const command = { command_id: 'saved', group_id: 'unknown', body: { description: 'Dinner' }, state: 'pending' };
  const discarded: string[] = [];
  const props = { commands: [command], groups: [], onDiscard: (value: typeof command) => discarded.push(value.command_id) };
  const detail = () => component(app.render('SavedChanges', props), 'DetailDialog');
  component(detail(), 'SavedCommandRow').props.onDiscard(command);
  const confirmation = component(detail(), 'ConfirmDialog');
  assert.equal(confirmation.props.visible, true);
  assert.deepEqual(discarded, []);
  confirmation.props.onConfirm();
  assert.deepEqual(discarded, ['saved']);
});

test('Legacy recovery confirms inside the selected group dialog', () => {
  const app = production('AccountRecovery.tsx', { PersonSelectionList: 'PersonSelectionList' });
  const group = { id: 'earlier', name: 'Trip', expenses: [], participants: [] };
  let recovered = 0;
  const props = { group, email: 'owner@example.invalid', selected: 'person', onRecover: () => recovered++ };
  const detail = () => component(app.render('LegacyGroupRecovery', props), 'DetailDialog');
  button(detail(), 'Recover these records').props.onPress();
  const confirmation = component(detail(), 'ConfirmDialog');
  assert.equal(confirmation.props.visible, true);
  assert.match(confirmation.props.message, /owner@example\.invalid/);
  assert.equal(recovered, 0);
  confirmation.props.onConfirm();
  assert.equal(recovered, 1);
});
