import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow, elements, group, production, type Element } from './groupRowsFixtures.ts';

test('inline search has one close X and bottom spacing before results', () => {
  let closed = 0;
  const render = production('BillSearch');
  for (const value of ['', 'rent']) {
    const tree = render({ value, onChange() {}, onSearch() {}, onClose: () => closed++, showSubmit: true, autoFocus: true });
    const actions = elements(tree).filter(node => node.type === 'Button');
    const closes = actions.filter(node => node.props.icon === 'close');
    assert.equal(closes.length, 1);
    assert.equal(closes[0].props.accessibilityLabel, 'Cancel search');
    closes[0].props.onPress();
    assert.equal(tree.props.style.paddingBottom, 12);
    const field = tree.children[0] as Element;
    assert.equal(field.type, 'SearchField');
    assert.equal(field.props.label, 'Search bills');
    assert.equal(typeof field.props.submitAction, 'function');
    assert.ok(!(tree.children[0] as Element).children.flat().includes(closes[0]), 'close stays outside the field');
  }
  assert.equal(closed, 2);
});

test('closing local search restores all rows, hides the field and permits reopening', () => {
  let cursor = 0;
  const states: any[] = [];
  const render = production('GroupScreen', {
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [
        states[i],
        (value: any) => {
          states[i] = value;
        },
      ];
    },
  });
  const value = {
    ...group,
    expenses: Array.from({ length: 6 }, (_, i) => ({ ...billRow(), id: `b${i}`, description: `Bill ${i}` })),
    transfers: [],
    settlements: [],
  };
  const view = () => {
    cursor = 0;
    return elements(render({ group: value, accepted: value, pending: [], busy: false, selfId: 'self' }));
  };
  view()
    .find((node) => node.props.accessibilityLabel === 'Search bills')!
    .props.onPress();
  view()
    .find((node) => node.type === 'BillSearch')!
    .props.onChange('Bill 1');
  assert.equal(view().find((node) => node.type === 'FlatList')!.props.data.length, 1);
  view()
    .find((node) => node.type === 'BillSearch')!
    .props.onClose();
  assert.ok(!view().some((node) => node.type === 'BillSearch'));
  assert.equal(view().find((node) => node.type === 'FlatList')!.props.data.length, 6);
  view()
    .find((node) => node.props.accessibilityLabel === 'Search bills')!
    .props.onPress();
  assert.equal(view().find((node) => node.type === 'BillSearch')!.props.value, '');
});

test('closing a server search clears its query, cancels older requests and stays open on reset failure', async () => {
  const slots: any[] = [];
  let cursor = 0,
    dismissed = 0;
  const reads: { query: string; signal: AbortSignal; resolve: (applied: boolean) => void }[] = [];
  const render = production('GroupScreen', {
    Keyboard: {
      dismiss() {
        dismissed++;
      },
    },
    useState: (initial: any) => {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [
        slots[i],
        (value: any) => {
          slots[i] = value;
        },
      ];
    },
    useRef: (initial: any) => {
      const i = cursor++;
      return (slots[i] ??= { current: initial });
    },
  });
  const value = {
    ...group,
    expenses: [],
    transfers: [],
    settlements: [],
    read_mode: 'summary',
    history: { bills: { query: 'rent' } },
  };
  const view = () => {
    cursor = 0;
    return elements(
      render({
        group: value,
        accepted: value,
        pending: [],
        busy: false,
        selfId: 'self',
        onHistoryPage: (_resource: string, _direction: string, query: string, signal: AbortSignal) =>
          new Promise<boolean>((resolve) => reads.push({ query, signal, resolve })),
      }),
    );
  };
  const field = () => view().find((node) => node.type === 'BillSearch');
  field()!.props.onSearch();
  assert.equal(reads[0].query, 'rent');
  field()!.props.onClose();
  assert.equal(reads[0].signal.aborted, true);
  assert.equal(reads[1].query, '');
  reads[1].resolve(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(field(), 'failed reset cannot hide an active filter');
  assert.equal(field()!.props.value, 'rent');
  field()!.props.onClose();
  reads[2].resolve(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(!field(), 'successful reset closes search');
  assert.equal(dismissed, 2);
  reads[0].resolve(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(!field(), 'late aborted search cannot reopen it');
});

test('search offset places the field eight points below the list top', () => {
  const offset = production('billSearchOffset', { pageGutter: 16 });
  assert.equal(offset(200), 208);
  assert.equal(offset(0), 8);
});
