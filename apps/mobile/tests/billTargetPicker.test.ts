import assert from 'node:assert/strict';
import test from 'node:test';
import { all, find, picker } from './billTargetPickerFixtures.ts';

test('people toggle from Recent and the list, stay selected through search, and can be removed by chip', () => {
  const app = picker();
  let screen = app.render();
  assert.equal(screen.continueButton(), undefined);
  assert.ok(!all(screen.tree).some((node) => ['Select', 'Select several', 'Cancel'].includes(node.props.title)));
  const recentDev = screen.header.find((node) => node.props.accessibilityLabel === 'Dev, not selected');
  assert.ok(recentDev);
  assert.ok(
    all(recentDev).some((node) => node.type === 'Text' && node.props.numberOfLines === 1 && node.children[0] === 'Dev'),
    'Recent shows a person by first name so labels never collide',
  );
  recentDev.props.onPress();
  screen = app.render();
  const checkedRecentDev = screen.header.find((node) => node.props.accessibilityLabel === 'Dev, selected');
  assert.ok(checkedRecentDev);
  assert.ok(all(checkedRecentDev).some((node) => node.props.badge && node.props.checked));
  assert.ok(screen.header.some((node) => node.type === 'SectionHeading' && node.children.includes('All')));
  assert.equal(screen.row('Dev Singh').accessibilityLabel, 'Dev, selected');
  assert.deepEqual(screen.row('Dev Singh').selection, { role: 'checkbox', checked: true });
  assert.equal(screen.row('Dev Singh').accessibilityHint, 'Removes Dev from this bill');
  assert.equal(screen.continueButton().title, 'Continue with Dev');
  screen.byLabel('Search groups and people').onChangeText('Neha');
  screen = app.render();
  assert.equal(screen.header.filter((node) => node.type === 'ScrollView').length, 0);
  assert.equal(screen.continueButton().title, 'Continue with Dev');
  screen.row('Neha Patel').onPress();
  screen = app.render();
  assert.equal(screen.continueButton().title, 'Continue with 2');
  assert.equal(screen.suggestion(), undefined);
  const overlay = find(screen.tree, (node) => node.type === 'AnimatedView');
  const actionArea = find(overlay, (node) => node.type === 'BottomSafeArea');
  const chipRow = find(actionArea, (node) => node.type === 'ScrollView');
  assert.ok(all(chipRow).some((node) => node.props.accessibilityLabel === 'Remove Dev Singh'));
  assert.ok(overlay.props.style.some((style: any) => style.position === 'absolute'));
  assert.equal(overlay.props.pointerEvents, 'box-none');
  actionArea.props.onLayout({ nativeEvent: { layout: { height: 134 } } });
  screen = app.render();
  assert.equal(screen.list.props.ListFooterComponent.props.style.height, 146);
  screen.byLabel('Search groups and people').onChangeText('');
  screen = app.render();
  assert.ok(screen.header.some((node) => node.type === 'ScrollView'));
  assert.ok(screen.header.some((node) => node.type === 'SectionHeading' && node.children.includes('Suggested')));
  assert.ok(screen.suggestion());
  screen.byLabel('Remove Dev Singh').onPress();
  screen = app.render();
  assert.equal(screen.continueButton().title, 'Continue with Neha');
  screen.row('Neha Patel').onPress();
  screen = app.render();
  assert.equal(screen.continueButton(), undefined);
  assert.ok(screen.header.some((node) => node.type === 'ScrollView'));
  assert.equal(
    screen.list.props.ListFooterComponent.props.style.height,
    146,
    'deselecting at the end retains the scrollable clearance',
  );
});
