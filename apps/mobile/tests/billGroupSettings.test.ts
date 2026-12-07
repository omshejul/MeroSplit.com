import test from 'node:test';
import assert from 'node:assert/strict';
import { find, harness, nodes } from './billSimplificationFixtures.ts';

test('Delete group removes routine caption but retains blocked reason, busy/canLeave and restore controls', () => {
  const app = harness('src/GroupMembershipActions.tsx', 'GroupMembershipActions'); let leaves = 0, restores = 0;
  const props = { hidden: false, busy: false, canLeave: true, onLeave: () => leaves++, onRestore: () => restores++ };
  let tree = app.render(props); assert.ok(!nodes(tree).some(node => node.type === 'Text'));
  find(tree, 'title', 'Delete group').props.onPress(); assert.equal(leaves, 1);
  tree = app.render({ ...props, canLeave: false, blockedReason: 'Settle your balance before deleting this group.' });
  assert.equal(find(tree, 'title', 'Delete group').props.disabled, true);
  assert.ok(nodes(tree).some(node => node.type === 'Text' && node.children.includes('Settle your balance before deleting this group.')));
  assert.equal(find(app.render({ ...props, busy: true }), 'title', 'Delete group').props.disabled, true);
  tree = app.render({ ...props, hidden: true }); find(tree, 'title', 'Restore to my list').props.onPress(); assert.equal(restores, 1);
});
