import { componentSource, billFormSources, billSelectionSources } from './sourceHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { React, find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('attachment reveal commits the loaded layout in one animated update and respects reduced motion', async () => {
  for (const enabled of [true, false]) {
    const animations: boolean[] = [];
    let finish!: (value: any) => void;
    const app = harness('src/BillAttachments.tsx', 'BillAttachments', {
      useUI: () => ({ ui: {}, motion: { enabled } }),
      animateLayout: (value: boolean) => animations.push(value),
      accountOwner: () => 'owner',
      getDatabase: async () => ({}),
      pendingMediaUpload: async () => null,
      request: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      PrivateMediaImage: 'PrivateMediaImage',
      RemoveMediaMenu: 'RemoveMediaMenu',
      mediaSize: () => '1 KB',
    });
    const props = { session: { token: 'owner' }, groupId: 'g', expenseId: 'e', busy: false, onBusyChange() {} };
    app.render(props);
    app.commit();
    await tick();
    assert.ok(nodes(app.render(props)).some((node) => node.children.includes('Loading attachments…')));
    finish({
      attachments: [{ id: 'receipt', name: 'Receipt.pdf', content_type: 'application/pdf', size: 1000 }],
      can_modify: true,
    });
    await tick();
    const tree = app.render(props);
    assert.deepEqual(animations, [enabled]);
    assert.ok(!nodes(tree).some((node) => node.children.includes('Loading attachments…')));
    assert.ok(find(tree, 'accessibilityLabel', 'Open PDF 1 of 1'));
    assert.ok(find(tree, 'accessibilityLabel', 'Photos, 1 attached'));
    app.unmount();
  }
});

for (const section of ['PayerFields', 'SplitFields'])
  test(`${section} bulk selection switches only all-selected to Clear all`, () => {
    const participants = [
      { id: 'a', name: 'Asha' },
      { id: 'b', name: 'Bharat' },
      { id: 'c', name: 'Charu' },
    ];
    let draft: any = {
      amount: '120',
      payerIds: ['a'],
      multiplePayers: true,
      payerAmounts: { a: '120' },
      participantIds: ['a'],
      splitValues: {},
      mode: 'equal',
    };
    const render = () => {
      const tree = harness('src/BillForm.tsx', section).render({
        participants,
        draft,
        disabled: false,
        preserveRemoved: false,
        label: (id: string) => id,
        onChange: (patch: any) => {
          draft = { ...draft, ...patch };
        },
        onToggle: () => {},
        onAdjust: () => {},
        status: '',
      });
      const selection = nodes(tree).find((node) => typeof node.type === 'function' && node.type.name === 'SelectAllButton')!;
      return selection.type(selection.props);
    };
    let toggle = render();
    assert.equal(toggle.props.title, 'Select all');
    toggle.props.onPress();
    const key = section === 'PayerFields' ? 'payerIds' : 'participantIds';
    assert.deepEqual(draft[key], ['a', 'b', 'c']);
    if (section === 'PayerFields')
      assert.equal(draft.payerAmounts.a, '120', 'keep the sole payer contribution before showing multiple payers');
    toggle = render();
    assert.equal(toggle.props.title, 'Clear all');
    toggle.props.onPress();
    assert.deepEqual(draft[key], []);
    toggle = render();
    assert.equal(toggle.props.title, 'Select all');
    toggle.props.onPress();
    assert.deepEqual(draft[key], ['a', 'b', 'c']);
  });

test('bulk actions preserve locked removed members and saved amounts',()=>{
 const app=harness('src/BillForm.tsx','SelectAllButton');let selected=['a','b','removed'];
 const props={participants:[{id:'a'},{id:'b'},{id:'removed',removed:true}],selected,disabled:false,label:'payers',onChange:(ids:string[])=>{selected=ids;}};
 let button=app.render(props);assert.equal(button.props.title,'Clear all');button.props.onPress();assert.deepEqual(selected,['removed']);
 button=app.render({...props,selected});assert.equal(button.props.title,'Select all');button.props.onPress();assert.deepEqual(selected,['removed','a','b']);
 button=app.render({...props,selected,disabled:true});button.props.onPress();assert.deepEqual(selected,['removed','a','b']);
});

test('sheet triggers and share controls do not start an implicit global layout transaction', () => {
  const source = ts.createSourceFile(
    'Button.tsx',
    componentSource('src/Button.tsx'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = source.statements.find(
    (node) =>
      ts.isVariableStatement(node) && node.declarationList.declarations.some((value) => value.name.getText(source) === 'Button'),
  )!;
  const code = ts.transpile(source.getFullText(), { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  let animations = 0,
    presses = 0;
  const env = {
    radii: { pill: 999 },
    tapHaptic() {},
    React: { ...React, forwardRef: (render: any) => render },
    useState: () => [false, () => {}],
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    Icon: 'Icon',
    Platform: { OS: 'ios' },
    useUI: () => ({ palette: {}, ui: {}, motion: { enabled: true, active: true } }),
    usePressFeedback: () => ({}),
    animateLayout: () => animations++,
  };
  const Button = new Function('env', `with(env){${code};return Button;}`)(env);
  for (const title of ['Split between', 'Clear all', 'Increase shares for Anishk']) {
    Button({ title, kind: 'plain', onPress: () => presses++ }).props.onPress({});
  }
  Button({ title: 'Done', disabled: true, onPress: () => presses++ }).props.onPress({});
  assert.equal(presses, 3);
  assert.equal(animations, 0, 'Button must not animate mounting or reparenting controls in the native sheet');
});
