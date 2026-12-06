import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

type Element = { type: unknown; props: Record<string, any>; children: unknown[] };
const React = {
  createElement: (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Element => ({
    type,
    props: props ?? {},
    children,
  }),
};
const Dialog = Object.assign(() => {}, { Title: 'Title', Content: 'Content', ScrollArea: 'ScrollArea', Actions: 'Actions' });
let windowWidth = 375, safeBottom = 0;
let motionEnabled = true;
const env = {
  DialogContext: { Provider: 'DialogProvider' },
  DialogOverlays: 'DialogOverlays',
  useLayoutEffect() {},
  useContext: () => ({}),
  useWindowDimensions: () => ({ width: windowWidth, height: 667 }),
  Platform: { OS: 'ios' },
  DialogScrollBody: undefined as any,
  CancelDialogActions: undefined as any,
  React,
  Dialog,
  useEffect() {},
  View: 'View',
  TouchableRipple: 'TouchableRipple',
  radii: { pill: 999, sheet: 24 },
  Icon: 'Icon',
  UPIAppIcon: 'UPIAppIcon',
  CopyLinkIcon: 'CopyLinkIcon',
  Pressable: 'Pressable',
  LoadingOverlay: 'LoadingOverlay',
  useId: () => 'dialog-title',
  StyleSheet: { absoluteFill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, create: (style: unknown) => style },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  KeyboardDialog: 'KeyboardDialog',
  ScrollView: 'ScrollView',
  Button: 'Button',
  Field: 'Field',
  FeedbackNote: 'FeedbackNote',
  Text: 'Text',
  s: { field: {} },
  useUI: () => ({ ui: {}, palette: { surface: '#fff', line: '#ddd' }, motion: { enabled: motionEnabled } }),
};
function production(file: string, name: string) {
  const source = ts.createSourceFile(
    file,
    readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const declaration = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(declaration, name);
  const code = declaration.getText(source).replace(/^export (default )?/, '');
  let cursor = 0;
  const states: any[] = [];
  const scope = {
    ...env,
    Modal: 'Modal',
    useSafeAreaInsets: () => ({ top: 20, bottom: safeBottom, left: 0, right: 0 }),
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in states)) states[i] = initial;
      return [
        states[i],
        (value: any) => {
          states[i] = value;
        },
      ];
    },
  };
  const render = new Function(
    'env',
    `with(env) { ${ts.transpile(code, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })}; return ${name}; }`,
  )(withSharedUI(scope));
  return (props: any) => {
    cursor = 0;
    return render(props);
  };
}
env.DialogScrollBody = production('KeyboardDialog.tsx', 'DialogScrollBody');
env.CancelDialogActions = production('KeyboardDialog.tsx', 'CancelDialogActions');

function elements(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!value || typeof value !== 'object' || !('children' in value)) return [];
  const node = value as Element;
  if (node.type === env.DialogScrollBody || node.type === env.CancelDialogActions)
    return elements((node.type as Function)({ ...node.props, children: node.children }));
  return [node, ...node.children.flatMap(elements)];
}
function one(tree: unknown, type: unknown) {
  const matches = elements(tree).filter((node) => node.type === type);
  assert.equal(matches.length, 1);
  return matches[0];
}

test('Members Add person preserves field values and action guards', () => {
  const render = production('AddPersonDialog.tsx', 'AddPersonDialog');
  let closed = 0,
    saved = 0,
    email = '';
  const onSave = () => saved++,
    onClose = () => closed++,
    onEmail = (value: string) => {
      email = value;
    };
  const base = {
    visible: false,
    disabled: false,
    working: false,
    archived: false,
    name: 'Noor',
    email: 'noor@example.invalid',
    onName() {},
    onEmail,
    onClose,
    onSave,
    feedback: { section: 'add-person', text: 'Try again', error: true },
  };
  for (const visible of [false, true, false, true]) {
    const tree = render({ ...base, visible });
    assert.equal(tree.type, 'KeyboardDialog');
    assert.equal(tree.props.visible, visible);
    const scroll = one(tree, 'ScrollView'),
      actions = one(tree, Dialog.Actions);
    assert.equal(scroll.props.keyboardShouldPersistTaps, 'handled');
    assert.equal(elements(scroll).includes(actions), false, 'actions must remain outside the scrolling input body');
    const field = elements(tree).find((node) => node.type === 'EmailField' && node.props.label === 'Email (optional)')!;
    assert.equal(one(tree, 'TextField').props.autoFocus, true);
    assert.equal(field.props.autoFocus, undefined);
    assert.equal(field.props.value, base.email);
    assert.equal(field.props.onChangeText, onEmail);
    field.props.onChangeText('edited@example.invalid');
    const buttons = elements(actions).filter((node) => node.type === 'Button');
    assert.equal(buttons[0].props.onPress, onClose);
    assert.equal(buttons[1].props.onPress, onSave);
  }
  assert.equal(email, 'edited@example.invalid');
  assert.equal(saved, 0);
  assert.equal(closed, 0);
  assert.equal(render({ ...base, visible: true, disabled: true }).props.dismissable, false);
  assert.equal(closed, 0);
  render({ ...base, visible: true }).props.onDismiss();
  assert.equal(closed, 1);
  for (const changed of [{ disabled: true }, { name: ' ' }, { archived: true }]) {
    const tree = render({ ...base, visible: true, ...changed });
    assert.equal(elements(tree).find((node) => node.type === 'Button' && node.props.title === 'Add person')!.props.disabled, true);
  }
});

test('UPI chooser dispatches the selected app on the first handled tap and retains Done', () => {
  const render = production('PaymentPanels.tsx', 'UPIAppChooser');
  const app = { id: 'gpay', name: 'Google Pay', url: 'gpay://upi/pay' };
  const chosen: unknown[] = []; let dismissed = 0;
  const props = { disabled: false, onChoose: (value: unknown) => chosen.push(value), onDismiss: () => dismissed++ };
  const hidden = render({ ...props, apps: null }); assert.equal(hidden.type, 'KeyboardDialog'); assert.equal(hidden.props.visible, false);
  const shown = render({ ...props, apps: [app] }); assert.equal(shown.type, hidden.type);
  const rows = elements(shown).filter(node => node.type === 'ScrollView');
  assert.ok(rows.length && rows.every(node => node.props.keyboardShouldPersistTaps === 'handled'));
  const choose = elements(shown).find(node => node.type === 'Button' && node.props.accessibilityLabel === app.name)!;
  choose.props.onPress(); assert.deepEqual(chosen, [app]); assert.equal(chosen[0], app);
  const done = elements(one(shown, Dialog.Actions)).find(node => node.props.title === 'Done')!;
  done.props.onPress(); assert.equal(dismissed, 1); assert.equal(chosen.length, 1);
  const busy = render({ ...props, apps: [app], disabled: true });
  assert.ok(elements(busy).filter(node => node.type === 'Button').every(node => node.props.disabled));
});


test('RN Modal owns centered and sheet transitions and honors Reduce Motion', () => {
  const render = production('KeyboardDialog.tsx', 'KeyboardDialog');
  const props = { visible: true, onDismiss() {}, children: 'Fields' };
  const tree = render(props);
  assert.equal(tree.type, 'Modal');
  assert.equal(tree.props.visible, true);
  assert.equal(tree.props.transparent, true);
  assert.equal(tree.props.animationType, 'fade');
  assert.equal(render({ ...props, placement: 'bottom' }).props.animationType, 'slide');
  assert.equal(render({ ...props, visible: false }).props.visible, false);
  assert.deepEqual(tree.props.supportedOrientations, ['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']);
  assert.equal(one(tree, 'KeyboardAvoidingView').props.behavior, 'padding');
  assert.equal(elements(tree).find(node => node.props.accessibilityViewIsModal)?.props.style.maxWidth, 480);
  assert.equal(one(tree, 'DialogOverlays').props.blocksRestart, true);
  motionEnabled = false;
  try {
    assert.equal(render(props).props.animationType, 'none');
    assert.equal(render({ ...props, placement: 'bottom' }).props.animationType, 'none');
  } finally { motionEnabled = true; }
});

test('backdrop and Back share dismissal, and the busy sheet still consumes both', () => {
  const render = production('KeyboardDialog.tsx', 'KeyboardDialog');
  let dismissed = 0;
  const props = { visible: true, onDismiss: () => dismissed++, placement: 'bottom', label: 'Restart to update', blocksAppRestart: false };
  const open = render(props);
  open.props.onRequestClose();
  one(open, 'Button').props.onPress();
  assert.equal(dismissed, 2);
  safeBottom = 24;
  try {
    const busy = render({ ...props, dismissable: false });
    assert.equal(busy.props.onRequestClose, undefined);
    assert.equal(elements(busy).some(node => node.type === 'Button'), false);
    assert.equal(busy.children[0].props.accessible, false);
    assert.equal(dismissed, 2);
    assert.equal(busy.props.accessibilityLabel, props.label);
    assert.equal(one(busy, 'DialogOverlays').props.blocksRestart, false);
    const panel = elements(busy).find(node => node.props.style?.justifyContent === 'flex-end');
    assert.equal(panel?.props.style.marginBottom, 0);
    assert.equal(elements(busy).find(node => node.props.accessibilityViewIsModal)?.props.style.paddingBottom, safeBottom);
  } finally { safeBottom = 0; }
});

test('the title dismiss control is present only for dismissable dialogs without an action row', () => {
  const render = production('KeyboardDialog.tsx', 'KeyboardDialog');
  const onDismiss = () => {};
  const titleClose = (extra = {}) => one(render({ visible: true, onDismiss, ...extra }), 'DialogProvider').props.value.close;
  assert.equal(titleClose(), undefined);
  assert.equal(titleClose({ closeInTitle: true }), onDismiss);
  assert.equal(titleClose({ closeInTitle: true, dismissable: false }), undefined);
});

test('fold clearance bounds the card while the backdrop covers the modal', () => {
  const scope: any = env;
  scope.useFoldRegions = () => [{ kind: 'division', frame: { x: 390, y: 0, width: 20, height: 667 } }];
  windowWidth = 800;
  try {
    const tree = production('KeyboardDialog.tsx', 'KeyboardDialog')({ visible: true, label: 'Edit', onDismiss() {} });
    const panel = elements(tree).find(node => node.props.style?.justifyContent === 'center');
    const { marginLeft, marginRight, paddingHorizontal, overflow } = panel!.props.style;
    const card = elements(panel).find(node => node.props.accessibilityViewIsModal)!;
    const cardWidth = Math.min(windowWidth - marginLeft - marginRight - 2 * paddingHorizontal, card.props.style.maxWidth);
    const left = marginLeft + (windowWidth - marginLeft - marginRight - cardWidth) / 2;
    assert.equal(overflow, 'hidden');
    assert.ok(left >= 410 && left + cardWidth <= windowWidth, 'the entire card fits right of the hinge');
    assert.equal(one(tree, 'Button').props.style[0], env.StyleSheet.absoluteFill);
  } finally { delete scope.useFoldRegions; windowWidth = 375; }
});

test('field dialogs size to their content and add error text only when needed', () => {
  const render = production('KeyboardDialog.tsx', 'FieldDialog');
  const props = { visible: true, title: 'Add person', disabled: false, canSave: true, onClose() {}, onSave() {}, children: 'Field content' };
  const renderError = production('KeyboardDialog.tsx', 'DialogError');
  const alert = renderError({ message: 'Enter a valid email.' });
  assert.equal(alert.type, 'ErrorText');
  assert.equal(alert.props.accessibilityRole, 'alert');
  assert.equal(alert.props.numberOfLines, undefined);
  for (const error of ['', 'Enter a valid email.']) {
    const tree = render({ ...props, error });
    const body = one(tree, 'ScrollView');
    assert.equal(body.props.style.height, undefined);
    assert.equal(body.props.style.maxHeight, undefined);
    const feedback = elements(body).find(node => node.type === 'DialogError');
    assert.equal(feedback?.props.message, error);
  }
});
