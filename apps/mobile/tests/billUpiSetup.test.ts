import { componentSource, billFormSources, billSelectionSources } from './sourceHarness.ts';
import { withSharedUI } from './componentHarness.ts';
import { currencySymbol } from '../src/currency.ts';
import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { React, appAction, find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('UPI setup follows name, can be skipped, validates format and waits for save confirmation', async () => {
  let skips = 0,
    saves = 0,
    finish!: () => void;
  const app = harness('src/UPISetupDialog.tsx', 'UPISetupDialog', { DialogFocus: 'DialogFocus', NameOnlyForm: 'NameOnlyForm' });
  const props = {
    visible: true,
    busy: false,
    needsName: false,
    onSaveName: async () => {},
    onSkip: () => skips++,
    onSave: async (value: string) => {
      assert.equal(value, 'name@example');
      saves++;
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
  };
  let tree = app.render({ ...props, needsName: true });
  app.commit();
  assert.ok(nodes(tree).some((node) => node.type === 'NameOnlyForm'));
  assert.ok(!nodes(tree).some((node) => node.type === 'TextField'));
  tree = app.render(props);
  nodes(tree)
    .find((node) => node.type === 'CancelDialogActions')!
    .props.onCancel();
  assert.equal(skips, 1);
  assert.equal(saves, 0);
  assert.equal(find(tree, 'title', 'Save UPI ID').props.disabled, true);
  find(tree, 'label', 'UPI ID (optional)').props.onChangeText(' name@example ');
  tree = app.render(props);
  find(tree, 'title', 'Save UPI ID').props.onPress();
  find(tree, 'title', 'Save UPI ID').props.onPress();
  assert.equal(saves, 1);
  assert.equal(skips, 1);
  finish();
  await tick();
  assert.equal(skips, 2);
  app.unmount();
});

test('profile read prompts once only when missing UPI, never overwrites another account or known address', async () => {
  const session = { baseUrl: 'https://synthetic.invalid', userId: '1', token: 'session-a' },
    activeSessionRef = { current: session };
  const owner = `${session.baseUrl}|1`,
    prompts: boolean[] = [],
    addresses: string[] = [];
  let me = { display_name: 'Asha', payment_profile: null as null | { vpa: string } };
  const route = {};
  const env: Record<string, any> = {
    categoryIcon,
    expenseCategory,
    changedBalance,
    useExpenseIcons: () => ({}),
    animateLayout() {},
    PeopleSheet: 'PeopleSheet',
    currencySymbol,
    navigation: { ref: { getRootState: () => route } },
    profileRevision: { current: 0 },
    profilePromptSafe: { current: true },
    request: async () => me,
    rememberName: async () => {},
    activeSessionRef,
    ownerRef: { current: owner },
    accountOwner: (value: any) => `${value.baseUrl}|${value.userId}`,
    setVpa: (value: string) => addresses.push(value),
    setUpiSetup: (value: boolean) => prompts.push(value),
    upiPrompts: { current: new Set() },
  };
  const read = appAction('readProfile', env);
  await read(session);
  await read(session);
  assert.deepEqual(prompts, [true]);
  me = { ...me, payment_profile: { vpa: 'known@example' } };
  await read(session);
  assert.deepEqual(prompts, [true], 'a background read never closes an open setup dialog');
  assert.equal(addresses.at(-1), 'known@example');
  activeSessionRef.current = { ...session, token: 'session-b' };
  await read(session);
  assert.equal(addresses.length, 3);
});

test('Failed optional UPI save retains the address and never dismisses as saved', async () => {
  let skips = 0;
  const notices: string[] = [];
  const app = harness('src/UPISetupDialog.tsx', 'UPISetupDialog', {
    DialogFocus: 'DialogFocus',
    NameOnlyForm: 'NameOnlyForm',
    useToast: () => (message: string) => notices.push(message),
  });
  const props = {
    visible: true,
    busy: false,
    needsName: false,
    onSaveName: async () => {},
    onSkip: () => skips++,
    onSave: async () => {
      throw Error('Offline');
    },
  };
  let tree = app.render(props);
  app.commit();
  find(tree, 'label', 'UPI ID (optional)').props.onChangeText('name@example');
  tree = app.render(props);
  find(tree, 'title', 'Save UPI ID').props.onPress();
  await tick();
  tree = app.render(props);
  assert.equal(skips, 0);
  assert.equal(find(tree, 'label', 'UPI ID (optional)').props.value, 'name@example');
  assert.deepEqual(notices, ['Could not save your UPI ID. Try again.']);
  app.unmount();
});

test('Shared Button forwards Paper dialog spacing without changing disabled or press behavior', () => {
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
  const env = {
    tapHaptic() {},
    animateLayout() {},
    React: { ...React, forwardRef: (render: any) => render },
    useState: () => [false, () => {}],
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    useUI: () => ({ palette: {}, ui: {} }),
    usePressFeedback: () => ({ pressedStyle: {} }),
    PaperButton: 'PaperButton',
    Icon: 'Icon',
    radii: { button: 8 },
    Platform: { OS: 'ios' },
  };
  const Button = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code};return Button;}`)(withSharedUI(env));
  const injected = [{ marginRight: 8 }],
    onPress = () => {};
  for (const disabled of [false, true]) {
    const element = Button({ title: 'Cancel', kind: 'text', compact: true, style: injected, disabled, onPress });
    assert.ok(element.props.style({ pressed: false }).includes(injected), 'preserve Dialog.Actions child spacing');
    element.props.onPress({});
    assert.equal(element.props.disabled, disabled);
    assert.equal(element.props.accessibilityLabel, 'Cancel');
  }
});
