import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryIcon, expenseCategory, expenseIconChoices, expenseIconGroups, manualCategory } from '../src/categoryIcons.ts';
import { choices, find, nodes, picker, type Element } from './billIconPickerFixtures.ts';

const settle=()=>new Promise(resolve=>setImmediate(resolve));

function cells(tree: any): Element[] {
  const list = find(tree, 'SectionList');
  return list.props.sections.flatMap((section: any) =>
    section.data.flatMap((item: any) => nodes(list.props.renderItem({ item })).filter((node) => node.type === 'Button')),
  );
}

const cell=(tree:any,category:string)=>cells(tree).find(node=>node.props.accessibilityLabel===expenseIconChoices.find(item=>item.category===category)!.label)!;

test('native picker has 62 labeled radio cells, and waits for durable acceptance before dismissing', async () => {
  let queued: () => void = () => {},
    release: () => void = () => {},
    calls = 0,
    closed = 0;
  const render = picker({
    category: 'wastecollection',
    onClose: () => {
      closed++;
    },
    onSelect: async (category: string, onQueued: () => void) => {
      assert.equal(category, 'food');
      calls++;
      queued = onQueued;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  });
  const grid = find(render(), 'SectionList');
  assert.equal(Math.max(...grid.props.sections.flatMap((section: any) => section.data.map((row: any[]) => row.length))), 4);
  assert.equal(choices(render()).length, 62);
  assert.equal(grid.props.nestedScrollEnabled, true);
  assert.equal(find(render(), 'Modal'), undefined, 'native stack owns the sheet');
  const all = cells(render());
  assert.ok(
    all.every(
      (item: any) =>
        item.props.accessibilityLabel &&
        item.props.accessibilityRole === 'radio' &&
        item.children[0].type === 'Icon' &&
        item.children[1].type === 'Text',
    ),
  );
  assert.equal(
    all.find((item: any) => item.props.accessibilityLabel === 'Waste')!.props.accessibilityState.checked,
    true,
    'legacy manual category selects its broad icon',
  );
  const food = all.find((item: any) => item.props.accessibilityLabel === 'Food')!;
  food.props.onPress();
  food.props.onPress();
  assert.equal(calls, 1);
  render();
  assert.equal(render.blocked(), true);
  assert.equal(closed, 0);
  assert.ok(cell(render(), expenseIconChoices[0].category).props.disabled);
  queued();
  render();
  assert.equal(render.blocked(), false);
  assert.equal(closed, 1);
  assert.equal(cell(render(), 'food').props.accessibilityState.checked, true);
  release();
  await settle();
  render.unmount();
});

test('failed local save retains picker content and error, releases removal lock and permits retry',async()=>{
 let calls=0;const render=picker({category:'general',onClose(){assert.fail();},onSelect:async()=>{calls++;throw new Error('Disk is full');}});
 cell(render(),expenseIconChoices[1].category).props.onPress();await settle();
 const tree = render();
 assert.deepEqual(find(tree, 'ErrorText').children, ['Disk is full']);
 assert.equal(find(tree, 'SectionList').props.ListHeaderComponent, undefined, 'failure leaves the list header unchanged');
 assert.equal(render.blocked(), false);
 assert.equal(cell(tree, expenseIconChoices[1].category).props.disabled, false);
 cell(tree,expenseIconChoices[1].category).props.onPress();await settle();assert.equal(calls,2);render.unmount();
});

test('reversed and readonly bill buttons do not open a picker, and disabled content rejects selection', async () => {
  const readonly = picker({ category: 'food' }, 'BillIconButton');
  assert.equal(find(readonly(), 'IconButton'), undefined);
  const reversed = picker(
    {
      category: 'food',
      reversed: true,
      onPress() {
        assert.fail();
      },
    },
    'BillIconButton',
  );
  assert.equal(find(reversed(), 'IconButton'), undefined);
  assert.equal(find(reversed(), 'Icon').props.name, 'refresh');
  const disabled = picker({ category: 'food', disabled: true, onPress() {} }, 'BillIconButton');
  assert.equal(find(disabled(), 'IconButton').props.disabled, true);
  for (const options of [{ disabled: true }, { active: false }]) {
    const render = picker({
      category: 'food',
      ...options,
      onClose() {},
      onSelect: async () => {
        assert.fail();
      },
    });
    cell(render(), expenseIconChoices[0].category).props.onPress();
    await settle();
    render.unmount();
  }
});

test('a completion after sheet unmount cannot dismiss another route or account', async () => {
  let queued = () => {},
    release = () => {},
    closed = 0;
  const render = picker({
    category: 'general',
    onClose() {
      closed++;
    },
    onSelect: async (_category: string, onQueued: () => void) => {
      queued = onQueued;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  });
  cell(render(), expenseIconChoices[0].category).props.onPress();
  render.unmount();
  queued();
  release();
  await settle();
  assert.equal(closed, 0);
});
