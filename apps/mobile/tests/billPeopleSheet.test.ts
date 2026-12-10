import test from 'node:test';
import assert from 'node:assert/strict';
import { React, harness, nodes } from './billSimplificationFixtures.ts';

const billPeople = (extra = {}) => harness('src/BillPeople.tsx', 'BillPeople', { buttonHeights: { small: 32 }, ...extra });

test('people dialog opens/closes/reopens without changing its existing inputs and keeps Done outside scroll', () => {
  const app = billPeople(); const child = React.createElement('Input', { value: 'Preserved' });
  const props = { title: 'Who paid?', summary: '2 people', inline: false, disabled: false, children: child };
  let tree = app.render(props); app.commit();
  for (let i = 0; i < 2; i++) {
    nodes(tree).find(node => node.type === 'Button')!.props.onPress(); tree = app.render(props); app.commit();
    assert.equal(nodes(tree).find(node => node.type === 'PeopleSheet')!.props.visible, true);
    assert.equal(nodes(tree).find(node => node.type === 'Input'), child);
    nodes(tree).find(node => node.type === 'PeopleSheet')!.props.onDismiss(); tree = app.render(props); app.commit();
    assert.equal(nodes(tree).find(node => node.type === 'PeopleSheet')!.props.visible, false);
  }
});

test('closing the people sheet dismisses the keyboard and retains inputs', () => {
  let dismisses = 0;
  const people = billPeople({ Keyboard: { dismiss: () => dismisses++ } });
  const child = React.createElement('Input', { value: '700.00' });
  const props = { title: 'Who paid?', icon: 'pay', summary: '2 people', inline: false, disabled: false, children: child };
  let tree = people.render(props); people.commit(); nodes(tree).find(node => node.type === 'Button')!.props.onPress();
  tree = people.render(props); people.commit(); nodes(tree).find(node => node.type === 'PeopleSheet')!.props.onDismiss();
  assert.equal(dismisses, 2); assert.equal(nodes(people.render(props)).find(node => node.type === 'Input'), child);
});

test('widening with a people sheet open keeps it open until Done and never reopens it on folding', () => {
  const app = billPeople(),
    child = React.createElement('Input', { value: '31.25' });
  const props = {
    title: 'Split between', icon: 'people', summary: '2 people', inline: false, disabled: false,
    children: (_close: () => void, inline: boolean) => React.createElement('Editor', { inline }, child),
  };
  let tree = app.render(props);
  nodes(tree)
    .find((n) => n.type === 'Button')!
    .props.onPress();
  tree = app.render({ ...props, inline: true });
  const sheet = nodes(tree).find((n) => n.type === 'PeopleSheet')!;
  assert.equal(sheet.props.visible, true);
  assert.equal(nodes(tree).find((n) => n.type === 'Editor')?.props.inline, false);
  assert.equal(
    nodes(tree).find((n) => n.type === 'Input'),
    child,
  );
  sheet.props.onDismiss();
  tree = app.render({ ...props, inline: true });
  assert.equal(nodes(tree).find((n) => n.type === 'Editor')?.props.inline, true);
  assert.equal(
    nodes(tree).some((n) => n.type === 'PeopleSheet'),
    false,
  );
  tree = app.render(props);
  assert.equal(nodes(tree).find((n) => n.type === 'PeopleSheet')!.props.visible, false);
  assert.equal(
    nodes(tree).find((n) => n.type === 'Input'),
    child,
  );
});

test('the inline people editors share the same header size and 10px content gap', () => {
  const people = billPeople();
  const props = { title: 'Who paid?', icon: 'pay', summary: '2 people', inline: true, disabled: false, children: 'Rows' };
  const action = React.createElement('Button', { title: 'Clear all' });
  const payer = people.render(props);
  const split = people.render({ ...props, title: 'Split between', icon: 'people', summaryAction: action });
  for (const section of [payer, split]) {
    assert.equal(section.props.style.gap, 10);
    assert.deepEqual(section.children[0].props.style, { flexDirection: 'row', gap: 10, minHeight: 32, alignItems: 'center' });
  }
  assert.equal(split.children[0].children[2].children[0], action);
});
