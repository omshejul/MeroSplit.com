import test from 'node:test';
import assert from 'node:assert/strict';
import { find, group, harness, nodes, payerContent, payerFields, tick, type Element } from './billSimplificationFixtures.ts';

test('a new bill focuses Amount once, with no iOS keyboard accessory', () => {
  const app = harness('src/BillForm.tsx', 'BillForm', { Platform: { OS: 'ios' }, InputAccessoryView: 'InputAccessoryView', useId: () => 'amount-accessory' });
  const props = { group, selfId: 'self', busy: false, autoFocusAmount: true, onSave: async () => {} };
  const focus: string[] = [];
  const tree = app.render(props);
  const amount = nodes(tree).find(node => node.type === 'AmountField')!;
  amount.props.ref.current = { focus: () => focus.push('amount') };
  app.commit();
  app.render({ ...props, busy: true }); app.render(props); app.commit();
  assert.deepEqual(focus, ['amount']);
  assert.equal(nodes(tree).some(node => node.type === 'InputAccessoryView'), false);
  assert.equal(amount.props.inputAccessoryViewID, undefined);
  assert.equal(amount.props.right, undefined);
  assert.equal(amount.props.returnKeyType, undefined);
  assert.equal(amount.props.onSubmitEditing, undefined);

  const android = harness('src/BillForm.tsx', 'BillForm', { Platform: { OS: 'android' } }).render(props);
  const androidAmount = nodes(android).find(node => node.type === 'AmountField')!;
  find(android, 'label', 'Description').props.ref.current = { focus: () => focus.push('description') };
  assert.equal(androidAmount.props.returnKeyType, 'next');
  assert.equal(androidAmount.props.submitBehavior, 'submit');
  androidAmount.props.onSubmitEditing();
  assert.deepEqual(focus, ['amount', 'description']);
});

test('form keeps one selected payer changeable when other people are eligible and retains values through dialog close', async () => {
  const app = harness('src/BillForm.tsx', 'BillForm'), drafts: any[] = [], saves: any[] = [];
  const props = { group, selfId: 'self', busy: false, onSave: async (value: any) => saves.push(value), onDraftChange: (value: any) => drafts.push(value) };
  let tree = app.render(props);
  let paid = find(tree, 'title', 'Who paid?'); assert.equal(paid.props.inline, false);
  const fields = payerContent(tree); fields.props.onChange({ multiplePayers: true }); payerContent(app.render(props)).props.onToggle('other');
  tree = app.render(props); paid = find(tree, 'title', 'Who paid?'); assert.equal(paid.props.summary, '2 people');
  payerContent(tree).props.onChange({ payerAmounts: { self: '6.00', other: '4.00' }, amount: '10.00', description: 'Lunch' });
  tree = app.render(props); assert.deepEqual(payerContent(tree).props.draft.payerAmounts, { self: '6.00', other: '4.00' });
  assert.equal(saves.length, 0); find(tree, 'title', 'Save bill').props.onPress(); await tick();
  assert.equal(saves.length, 1); assert.deepEqual(saves[0].paid, { self: '600', other: '400' });
  assert.equal(drafts.length, 0, 'typing and saving never autosave a form draft');
  const single = harness('src/BillForm.tsx', 'BillForm').render({ ...props, group: { ...group, participants: [group.participants[0]] } });
  assert.equal(find(single, 'title', 'Who paid?').props.inline, false);
  assert.equal(find(single, 'title', 'Split between').props.inline, false);
  assert.ok(find(single, 'title', 'Add note'));
});

test('all split modes still validate through the actual form and preserve draft-shaped amounts', async () => {
  for (const [mode, values] of [
    ['equal', {}],
    ['exact', { self: '3.00', other: '7.00' }],
    ['percent', { self: '30', other: '70' }],
    ['shares', { self: '3', other: '7' }],
  ] as const) {
    const saves: any[] = [],
      app = harness('src/BillForm.tsx', 'BillForm');
    const props = { group, selfId: 'self', busy: false, onSave: async (value: any) => saves.push(value) };
    let tree = app.render(props);
    find(tree, 'title', 'Split between').children[0](undefined, false).props.onChange({
      amount: '10.00',
      description: 'Lunch',
      mode,
      splitValues: values,
    });
    tree = app.render(props);
    assert.equal(saves.length, 0);
    find(tree, 'title', 'Save bill').props.onPress();
    await tick();
    assert.equal(saves.length, 1);
    assert.equal(saves[0].split.mode, mode);
    assert.deepEqual(saves[0].shares, mode === 'equal' ? { self: '500', other: '500' } : { self: '300', other: '700' });
  }
  const app = harness('src/BillForm.tsx', 'BillForm');
  let saved = 0;
  const props = { group, selfId: 'self', busy: false, onSave: async () => saved++ };
  let tree = app.render(props);
  find(tree, 'title', 'Split between').children[0](undefined, false).props.onChange({
    amount: '10',
    description: 'Lunch',
    mode: 'exact',
    splitValues: { self: '1', other: '1' },
  });
  tree = app.render(props);
  find(tree, 'title', 'Save bill').props.onPress();
  await tick();
  assert.equal(saved, 0);
  assert.ok(nodes(app.render(props)).some((node) => node.type === 'ErrorText'));
});

test('payer difference chips keep local values and save through existing validation', async () => {
  for (const id of ['self', 'other']) {
    const app = harness('src/BillForm.tsx', 'BillForm'),
      drafts: any[] = [],
      saves: any[] = [];
    const props = {
      group,
      selfId: 'self',
      busy: false,
      onSave: async (expense: any) => saves.push(expense),
      onDraftChange: (draft: any) => drafts.push(draft),
    };
    payerFields(app, props).onChange({
      amount: '285',
      description: 'Lunch',
      payerIds: ['self', 'other'],
      payerAmounts: { self: '90', other: '192' },
    });
    const before = payerFields(app, props);
    assert.equal(before.fields.length, 2);
    assert.ok(before.fields.every((field: Element) => field.props.right.props.difference === 300n));
    before.fields[id === 'self' ? 0 : 1].props.right.props.onPress();
    before.onAdjust(id === 'self' ? 'other' : 'self'); // A second tap before rendering must recompute the current draft.
    const after = payerFields(app, props),
      expected = id === 'self' ? { self: '93.00', other: '192' } : { self: '90', other: '195.00' };
    assert.deepEqual(after.draft.payerAmounts, expected);
    assert.ok(after.fields.every((field: Element) => field.props.right === null));
    assert.equal(saves.length, 0);
    assert.equal(drafts.length, 0, 'editing stays in the mounted form');
    const reopened = harness('src/BillForm.tsx', 'BillForm');
    assert.deepEqual(payerFields(reopened, props).draft.payerAmounts, {});
    find(app.render(props), 'title', 'Save bill').props.onPress();
    await tick();
    assert.deepEqual(saves[0].paid, id === 'self' ? { self: '9300', other: '19200' } : { self: '9000', other: '19500' });
  }
});

test('payer subtraction chips never make a contribution negative and handle zero exactly', () => {
  const app = harness('src/BillForm.tsx', 'BillForm'), props = { group, selfId: 'self', busy: false, onSave: async () => {} };
  payerFields(app, props).onChange({ amount: '285', payerIds: ['self', 'other'], payerAmounts: { self: '1', other: '287' } });
  let fields = payerFields(app, props);
  assert.equal(fields.fields[0].props.right, null);
  assert.equal(fields.fields[1].props.right.props.difference, -300n);
  fields.onAdjust('self');
  assert.deepEqual(payerFields(app, props).draft.payerAmounts, { self: '1', other: '287' });
  fields.fields[1].props.right.props.onPress();
  assert.deepEqual(payerFields(app, props).draft.payerAmounts, { self: '1', other: '284.00' });
  fields = payerFields(app, props);
  fields.onChange({ payerAmounts: { self: '3', other: '285' } });
  payerFields(app, props).fields[0].props.right.props.onPress();
  assert.deepEqual(payerFields(app, props).draft.payerAmounts, { self: '0.00', other: '285' });
});

test('payer chips support a one-paise difference, empty amounts and three payers without touching shares', () => {
  const app = harness('src/BillForm.tsx', 'BillForm');
  const props = {
    group: { ...group, participants: [...group.participants, { id: 'third', name: 'Noor' }] },
    selfId: 'self',
    busy: false,
    onSave: async () => {},
  };
  payerFields(app, props).onChange({
    amount: '285',
    payerIds: ['self', 'other', 'third'],
    payerAmounts: { self: '90', other: '194.99', third: '' },
    mode: 'exact',
    splitValues: { self: '1' },
  });
  let fields = payerFields(app, props);
  assert.equal(fields.status, '₹0.01 still to add.');
  assert.equal(fields.fields[2].props.right.props.difference, 1n);
  fields.fields[2].props.right.props.onPress();
  fields = payerFields(app, props);
  assert.deepEqual(fields.draft.payerAmounts, { self: '90', other: '194.99', third: '0.01' });
  assert.deepEqual(fields.draft.splitValues, { self: '1' });
  assert.equal(fields.status, 'Adds up to the bill.');
});

test('invalid input, a single payer, locked forms and removed people cannot be adjusted', () => {
  const app = harness('src/BillForm.tsx', 'BillForm');
  const props = {
    group: { ...group, participants: [...group.participants, { id: 'removed', name: 'Former', removed: true }] },
    selfId: 'self',
    busy: false,
    onSave: async () => {},
  };
  const draft = { amount: '285', payerIds: ['self', 'other', 'removed'], payerAmounts: { self: '90', other: '191', removed: '1' } };
  payerFields(app, props).onChange(draft);
  let fields = payerFields(app, props);
  assert.equal(fields.fields[2].props.right, null);
  fields.onAdjust('removed');
  fields.onAdjust('unknown');
  assert.deepEqual(payerFields(app, props).draft.payerAmounts, draft.payerAmounts);
  for (const locked of [
    { ...props, busy: true },
    { ...props, group: { ...props.group, archived: true } },
  ]) {
    fields = payerFields(app, locked);
    assert.ok(fields.fields.every((field: Element) => field.props.right === null));
    fields.onAdjust('self');
    assert.deepEqual(payerFields(app, locked).draft.payerAmounts, draft.payerAmounts);
  }
  for (const amount of ['-', '3.001', '1,000', '10000001']) {
    payerFields(app, props).onChange({ ...draft, amount });
    fields = payerFields(app, props);
    assert.ok(fields.fields.every((field: Element) => field.props.right === null));
    fields.onAdjust('self');
    assert.deepEqual(payerFields(app, props).draft.payerAmounts, draft.payerAmounts);
  }
  payerFields(app, props).onChange({ ...draft, payerAmounts: { ...draft.payerAmounts, other: '1.001' } });
  assert.ok(payerFields(app, props).fields.every((field: Element) => field.props.right === null));
  payerFields(app, props).onChange({ ...draft, payerIds: ['self'] });
  assert.equal(payerFields(app, props).fields.length, 0);
});

test('adjustment action uses an explicit sign and screen-reader action for either direction', () => {
  const render = harness('src/BillForm.tsx', 'PayerAdjustment', { TouchableRipple: 'TouchableRipple' });
  for (const [difference, title, label] of [[300n, '+₹3.00', 'Add ₹3.00 to Jordan'], [-1n, '−₹0.01', 'Subtract ₹0.01 from Jordan']] as const) {
    let tapped = 0;
    const tree = render.render({ difference, name: 'Jordan', onPress: () => tapped++ });
    assert.equal(tree.props.accessibilityRole, 'button'); assert.equal(tree.props.accessibilityLabel, label);
    assert.equal(nodes(tree).find(node => node.type === 'Text')!.children.join(''), title);
    tree.props.onPress(); assert.equal(tapped, 1);
  }
});
