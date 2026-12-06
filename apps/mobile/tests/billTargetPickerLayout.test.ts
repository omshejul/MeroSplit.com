import assert from 'node:assert/strict';
import test from 'node:test';
import { all, find, photo, picker, type Element } from './billTargetPickerFixtures.ts';

test('Continue opens a direct ledger or creates a draft for the selected people', () => {
  const app = picker();
  app.render().row('Dev Singh').onPress();
  app.render().continueButton().onPress();
  assert.deepEqual(app.opened, [{ group: 'direct', participantIds: undefined }]);
  app.render().byLabel('Remove Dev Singh').onPress();
  app.render().row('Neha Patel').onPress();
  app.render().continueButton().onPress();
  app.render().row('Dev Singh').onPress();
  app.render().continueButton().onPress();
  assert.deepEqual(app.drafts, [['neha'], ['neha', 'dev']]);
});

test('groups remain immediate actions and close discards the selection silently', () => {
  const app = picker();
  app.render().row('Dev Singh').onPress();
  app.render().row('Flat 402 ☀️').onPress();
  const quickSplit = app.render().row('Dev & Neha');
  assert.ok(all(quickSplit.trailing).some((node) => node.type === 'Text' && node.children.includes('Quick split')));
  assert.ok(all(quickSplit.trailing).some((node) => node.props.name === 'next'));
  quickSplit.onPress();
  app.render().row('Neha Patel').onPress();
  const suggestion = app.render().suggestion();
  assert.ok(suggestion);
  assert.deepEqual(app.durations, []);
  suggestion.props.onPress();
  assert.deepEqual(app.opened, [
    { group: 'flat', participantIds: undefined },
    { group: 'split', participantIds: undefined },
    { group: 'flat', participantIds: ['self', 'dev', 'neha'] },
  ]);
  app.render().byLabel('Dismiss New bill').onPress();
  assert.equal(app.closed(), 1);
  assert.equal(app.render().continueButton(), undefined);
  assert.deepEqual(app.drafts, []);
});

test('the suggestion shares the Recent slot and keeps its key as the split changes', () => {
  const app = picker(true);
  app.render().row('Dev Singh').onPress();
  assert.deepEqual(app.durations, []);
  app.render().row('Neha Patel').onPress();
  const screen = app.render();
  const header = screen.list.props.ListHeaderComponent.children.filter(Boolean) as Element[];
  assert.deepEqual(all(header[0]).filter(node => node.type === 'SectionHeading').map(node => node.children[0]), ['Recent', 'Suggested']);
  assert.equal(header[1].children[0], 'All');
  const card = screen.suggestion();
  assert.ok(card);
  assert.equal(card.props.accessibilityLabel, 'Add to Flat 402 ☀️, Split with Dev and Neha only');
  assert.equal(card.props.accessibilityRole, 'button');
  assert.deepEqual(card.children.map(node => (node as Element).children[0]), ['Add to Flat 402 ☀️', 'Split with Dev and Neha only']);
  const avatar = card.props.leading.type(card.props.leading.props);
  assert.equal(avatar.type, 'Avatar');
  assert.equal(avatar.props.photo, photo);
  assert.equal((80 - avatar.props.size) / 2, 12);
  assert.equal(avatar.props.radius, 8);
  screen.row('Ravi Shah').onPress();
  assert.equal(app.render().suggestion()?.props.key, card.props.key);
  assert.deepEqual(app.durations, [200]);
  screen.list.props.onScroll({ nativeEvent: { contentOffset: { y: 180 } } });
  app.render().byLabel('Remove Dev Singh').onPress();
  app.render().byLabel('Remove Ravi Shah').onPress();
  app.render();
  assert.equal(app.render().suggestion(), undefined);
  assert.deepEqual(app.durations, [200, 150]);
});

test('Add person places an invalid email error under the email field', () => {
  const app = picker();
  const dialog = () => find(app.render().tree, node => node.type === 'FieldDialog');
  const fields = () => find(dialog(), node => node.type === 'PersonDetailsFields').props;
  app.render().byLabel('Add person').onPress();
  assert.equal(dialog().props.visible, true);
  fields().name.onChangeText('Noor');
  fields().email.onChangeText('invalid');
  dialog().props.onSave();
  assert.equal(fields().name.error, undefined);
  assert.equal(fields().email.error, 'Enter a valid email.');
  fields().email.onChangeText('noor@example.invalid');
  assert.equal(fields().email.error, undefined);
});
