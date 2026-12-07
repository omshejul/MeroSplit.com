import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/api.ts';
import { button, component, joinChoice, nodes, prepareJoin, production, tick, type Element } from './membersComponentsFixtures.ts';

test('existing-person choice waits for explicit identity confirmation, then submit the stable ID', async () => {
  const calls:any[]=[];let done=0;
  const app=production('GroupJoinDialog.tsx',{request:async(_s:any,path:string,_m:string,body:any)=>{
    calls.push({path,body});return path.endsWith('preview')?{name:'Trip',already_member:false,version:9,people:[{id:'old-person',name:'John'}]}:{id:'group'};
  }});
  const props={session:{token:'A',email:'a@example.invalid'},token:'capability',onJoined:async()=>{done++;},onCancel(){}};
  app.render('GroupJoinDialog',props);await app.commit();
  const picker = app.render('GroupJoinDialog', props);
  assert.ok(button(picker, 'Add myself'));
  assert.equal(joinChoice(picker)!.props.accessibilityState.checked, false);
  assert.equal(button(picker, 'Cancel').props.kind, 'tonal');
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
  const writes: any[] = [];
  let previews = 0;
  const app = production('GroupJoinDialog.tsx', {
    request: async (_s: any, path: string, _m: string, body: any) => {
      if (path.endsWith('preview'))
        return {
          name: 'Trip',
          already_member: false,
          version: ++previews,
          people: previews === 1 ? [{ id: 'old-person', name: 'John' }] : [],
        };
      writes.push(body);
      throw new ApiError(409, 'This person changed. Refresh and choose again.');
    },
  });
  const props = {
    session: { token: 'A', email: 'a@example.invalid' },
    token: 'capability',
    onJoined: async () => assert.fail('not joined'),
    onCancel() {},
  };
  app.render('GroupJoinDialog', props);
  await app.commit();
  button(prepareJoin(app, props, 'This is me', 'John'), 'Yes, I’m John').props.onPress();
  await tick();
  let tree = app.render('GroupJoinDialog', props);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].participant_id, 'old-person');
  button(tree, 'Refresh invite').props.onPress();
  tree = app.render('GroupJoinDialog', props);
  await app.commit();
  tree = app.render('GroupJoinDialog', props);
  assert.equal(joinChoice(tree), undefined);
  assert.ok(component(tree, 'TextField'));
  assert.equal(button(tree, 'Join group').props.disabled, true, 'refresh requires a new name');
  assert.equal(writes.length, 1);
  app.unmount();
});

test('full-screen join keeps its header inside a modal-local safe area through confirmation, 409 and Refresh', async () => {
  let previews = 0;
  const app = production('GroupJoinDialog.tsx', {
    request: async (_session: any, path: string) => {
      if (path.endsWith('preview'))
        return {
          name: 'Trip',
          already_member: false,
          version: ++previews,
          people: previews === 1 ? [{ id: 'old-person', name: 'John' }] : [],
        };
      throw new ApiError(409, 'This person changed. Refresh and choose again.');
    },
  });
  const props = {
    session: { token: 'A', email: 'a@example.invalid' },
    token: 'capability',
    onJoined: async () => assert.fail('not joined'),
    onCancel() {},
  };
  const states: [string, Element][] = [['loading', app.render('GroupJoinDialog', props)]];
  await app.commit();
  states.push(['loaded', app.render('GroupJoinDialog', props)]);
  joinChoice(states.at(-1)![1])!.props.onPress();
  states.push(['confirmation', app.render('GroupJoinDialog', props)]);
  button(states.at(-1)![1], 'Yes, I’m John').props.onPress();
  await tick();
  states.push(['rejected409', app.render('GroupJoinDialog', props)]);
  button(states.at(-1)![1], 'Refresh invite').props.onPress();
  app.render('GroupJoinDialog', props);
  await app.commit();
  states.push(['refreshed', app.render('GroupJoinDialog', props)]);
  const navigation = production('AppNavigation.tsx', {
    SafeAreaView: 'SafeAreaView',
    StatusBar: 'StatusBar',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    radii: {},
  });
  for (const [state, tree] of states) {
    assert.equal(tree.type, 'Modal');
    assert.equal(tree.props.presentationStyle, 'fullScreen');
    // A full-screen native Modal is a separate root. Its AppFrame must measure
    // that root's insets rather than using the presenting screen's provider.
    const provider = tree.children[0];
    assert.equal(provider.type, 'SafeAreaProvider', `${state}: modal-local inset measurement`);
    const frame = provider.children[0];
    assert.equal(frame.type, 'AppFrame');
    const safeFrame = navigation.render('AppFrame', { children: frame.children });
    assert.equal(safeFrame.type, 'View');
    const safeContent = component(safeFrame, 'SafeAreaView');
    assert.ok(safeContent);
    assert.deepEqual(safeContent.props.edges, { top: 'maximum', left: 'additive', right: 'additive', bottom: 'additive' });
    assert.ok(component(frame, 'ScreenHeader'), `${state}: header stays inside the inset frame`);
    assert.equal(tree.props.accessibilityLabel, 'Join group');
    assert.ok(component(frame, 'ScrollView'));
  }
  assert.equal(previews, 2);
  assert.ok(component(states.at(-1)![1], 'TextField'));
  assert.ok(button(states.at(-1)![1], 'Join group'));
  app.unmount();
});
