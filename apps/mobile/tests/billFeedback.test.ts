import { mobileText } from '../src/theme.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('feedback has one field, blocks blank/double submission and keeps its form and offers Done only after acknowledgment', async () => {
  const sent: any[] = [];
  let finish!: () => void,
    closes = 0;
  const app = harness('src/FeedbackDialog.tsx', 'FeedbackDialog', {
    DialogFocus: 'DialogFocus',
    CancelDialogActions: 'CancelDialogActions',
  });
  const props = {
    visible: true,
    onClose: () => closes++,
    onSubmit: (body: any) => {
      sent.push(body);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
  };
  let tree = app.render(props);
  app.commit();
  assert.equal(nodes(tree).filter((node) => node.type === 'TextField').length, 1);
  assert.equal(find(tree, 'title', 'Send feedback').props.disabled, true);
  find(tree, 'label', 'Your feedback').props.onChangeText('  Make lunch easier  ');
  tree = app.render(props);
  find(tree, 'title', 'Send feedback').props.onPress();
  find(tree, 'title', 'Send feedback').props.onPress();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, 'Make lunch easier');
  tree = app.render(props);
  assert.equal(find(tree, 'title', 'Sending…').props.disabled, true);
  nodes(tree)
    .find((node) => node.type === 'KeyboardDialog')!
    .props.onDismiss();
  assert.equal(closes, 0);
  assert.ok(!nodes(tree).some((node) => node.type?.name === 'FeedbackThanks'));
  finish();
  await tick();
  tree = app.render(props);
  const done = find(tree, 'title', 'Done');
  assert.ok(!done.props.disabled);
  assert.ok(nodes(tree).some((node) => node.type === 'TextField'));
  done.props.onPress();
  assert.equal(closes, 1);
  assert.equal(find(app.render(props), 'label', 'Your feedback').props.value, '');
});

test('uncertain feedback preserves the exact submission through close/reopen and retries without changing accounts', async () => {
  const sent: any[] = [];
  let first = true;
  const app = harness('src/FeedbackDialog.tsx', 'FeedbackDialog', {
    DialogFocus: 'DialogFocus',
    CancelDialogActions: 'CancelDialogActions',
  });
  const props = {
    visible: true,
    onClose() {},
    onSubmit: async (body: any) => {
      sent.push(body);
      if (first) {
        first = false;
        throw Error('Response lost');
      }
    },
  };
  let tree = app.render(props);
  app.commit();
  find(tree, 'label', 'Your feedback').props.onChangeText('Synthetic feedback');
  find(app.render(props), 'title', 'Send feedback').props.onPress();
  await tick();
  tree = app.render(props);
  assert.ok(nodes(tree).some((node) => node.type === 'DialogError' && node.props.message));
  assert.equal(find(tree, 'label', 'Your feedback').props.editable, false);
  nodes(tree)
    .find((node) => node.type === 'KeyboardDialog')!
    .props.onDismiss();
  app.render({ ...props, visible: false });
  tree = app.render(props);
  find(tree, 'title', 'Send feedback').props.onPress();
  await tick();
  assert.equal(sent.length, 2);
  assert.equal(sent[1], sent[0]);
  assert.ok(find(app.render(props), 'title', 'Done'));
  app.unmount();
});

test('header keeps Feedback rightmost without a global spinner or empty slot', () => {
  let opens = 0;
  const env = {
    mobileText, IconAction: 'IconAction', ActivityIndicator: 'ActivityIndicator', radii: { navigation: 20, surface: 16 },
    pageWidthStyle: {}, useUI: () => ({ palette: {} }),
  };
  const app = harness('src/ScreenHeader.tsx', 'ScreenHeader', env), props = { title: 'Groups', busy: false, onFeedback: () => opens++ };
  let tree = app.render(props);
  find(tree, 'label', 'Feedback').props.onPress(); assert.equal(opens, 1);
  assert.ok(!nodes(tree).some(node => node.type === 'ActivityIndicator'));
  assert.ok(!nodes(tree).some(node => node.props.style?.width === 44 && node.props.style?.height === 44));
  assert.equal(tree.children.filter(Boolean).at(-1).props.label, 'Feedback');
  tree = app.render({ ...props, busy: true });
  assert.ok(find(tree, 'label', 'Feedback')); find(tree, 'label', 'Feedback').props.onPress(); assert.equal(opens, 2);
  assert.equal(nodes(tree).filter(node => node.type === 'ActivityIndicator').length, 0);
  assert.equal(tree.children.filter(Boolean).at(-1).props.label, 'Feedback');
  assert.ok(!find(app.render({ title: 'Payment', busy: false }), 'label', 'Feedback'));
});
