import test from 'node:test';
import assert from 'node:assert/strict';
import { appAction, find, group, harness, nodes, payerFields, tick } from './billSimplificationFixtures.ts';
import { billDiscardDialog } from './billDiscardFixture.ts';

test('Back asks to discard the bill, Cancel retains the form and Discard leaves with the trash action', async () => {
  let open = false;
  const screens: string[] = [];
  const env = {
    screen: 'expense',
    session: {},
    navigation: {
      back: () => {
        open = true;
      },
    },
    setDiscardBill: (value: boolean) => {
      open = value;
    },
    navigate: (value: string) => screens.push(value),
  };
  appAction('back', env)();
  assert.equal(open, true);
  assert.deepEqual(screens, []);
  const tree = billDiscardDialog({ ...env, discardBill: open });
  assert.ok(nodes(tree).some((node) => node.children.includes('Do you want to discard the draft?')));
  nodes(tree)
    .find((node) => node.type === 'CancelDialogActions')!
    .props.onCancel();
  assert.equal(open, false);
  assert.deepEqual(screens, [], 'Cancel keeps the same form mounted');
  const discard = find(tree, 'title', 'Discard');
  assert.equal(discard.props.kind, 'destructive');
  assert.equal(discard.props.icon, 'remove');
  discard.props.onPress();
  await tick();
  assert.deepEqual(screens, ['group']);
});

test('unmount retains a recoverable staged file and a submitted file stays with its queued bill', async () => {
  for (const submit of [false, true]) {
    const cleared: any[] = [], app = harness('src/BillForm.tsx', 'BillForm', { clearStagedMedia: async (file: any) => { cleared.push(file); } });
    const props = { group, selfId: 'self', busy: false, onSave: async () => {} };
    let tree = app.render(props); app.commit();
    const attachment = { id: 'file', file: { uri: 'file:///synthetic.png' } };
    nodes(tree).find(node => node.type === 'DraftAttachment')!.props.onChange(attachment);
    payerFields(app, props).onChange({ amount: '10', description: 'Lunch' });
    tree = app.render(props);
    if (submit) { find(tree, 'title', 'Save bill').props.onPress(); await tick(); }
    app.unmount(); await tick(); assert.deepEqual(cleared, []);
  }
});
