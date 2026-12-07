import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow, elements, group, production, type Element } from './groupRowsFixtures.ts';

test('live summaries adopt safely while inactive, busy and pending views retain their reading snapshot', async () => {
  const slots: any[] = [],
    updates: boolean[] = [],
    reads: any[][] = [],
    offsets: unknown[] = [];
  let cursor = 0,
    dirty = false,
    layout: (() => void)[] = [],
    effects: (() => void)[] = [],
    paging: any,
    lastRoot: Element;
  const effect = (queue: (() => void)[], callback: () => void, deps: unknown[]) => {
    const index = cursor++,
      previous = slots[index];
    if (!previous || deps.some((value, i) => !Object.is(value, previous[i]))) {
      slots[index] = deps;
      queue.push(callback);
    }
  };
  const render = production('GroupScreen', {
    useState: (initial: any) => {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [
        slots[index],
        (value: any) => {
          const next = typeof value === 'function' ? value(slots[index]) : value;
          if (!Object.is(slots[index], next)) {
            slots[index] = next;
            dirty = true;
          }
        },
      ];
    },
    useRef: (initial: any) => {
      const index = cursor++;
      return (slots[index] ??= { current: initial });
    },
    useLayoutEffect: (callback: () => void, deps: unknown[]) => effect(layout, callback, deps),
    useEffect: (callback: () => void, deps: unknown[]) => effect(effects, callback, deps),
    useScrollPagination: (options: any) => {
      paging = options;
      return { events: {}, loading: false, failed: false };
    },
  });
  const bill = billRow(),
    payment = { id: 'older-payment', sender: 'self', recipient: 'other', amount: '10' };
  const original = {
    ...group,
    version: 1,
    read_mode: 'summary',
    expenses: [bill],
    settlements: [payment],
    transfers: [{ sender: 'other', recipient: 'self', amount: '10' }],
    transactions: [
      { kind: 'bill', bill },
      { kind: 'payment', payment },
    ],
    history: { transactions: { next_cursor: 'older' } },
  };
  const initial = { ...original },
    props = {
      group: initial,
      accepted: original,
      selfId: 'self',
      pending: [],
      busy: false,
      revision: 0,
      onUpdatesAvailable: (value: boolean) => updates.push(value),
      onHistoryPage: async (...args: any[]) => {
        reads.push(args);
        return true;
      },
    };
  const view = (next: any) => {
    let tree: Element;
    do {
      dirty = false;
      cursor = 0;
      layout = [];
      effects = [];
      tree = render(next);
      layout.forEach((fn) => fn());
      effects.forEach((fn) => fn());
    } while (dirty);
    lastRoot = tree!;
    return elements(tree!).find((node) => node.type === 'FlatList')!;
  };
  const first = view(props);
  first.props.ref.current = { scrollToOffset: (value: unknown) => offsets.push(value) };
  const latestBill = billRow({ id: 'newest' }),
    latest = {
      ...original,
      version: 2,
      expenses: [latestBill],
      settlements: [],
      transactions: [{ kind: 'bill', bill: latestBill }],
      history: { transactions: { next_cursor: 'newer-window' } },
    };
  const background = view({ ...props, group: latest, accepted: latest, active: false });
  assert.equal(background.props.data, original.transactions, 'background head replacement preserves every displayed row');
  const oldPayment = background.props.renderItem({ item: original.transactions[1] }).children[0].children[0];
  assert.equal(oldPayment.props.accepted, original, 'accepted payment membership advances with the displayed snapshot');
  assert.equal(updates.at(-1), true);
  assert.deepEqual(offsets, []);
  await paging.load(undefined);
  assert.equal(
    reads[0][4],
    original,
    'paging uses the accepted displayed version rather than an optimistic preview or newer background summary',
  );
  const refreshed = view({ ...props, group: latest, accepted: latest, revision: 1 });
  assert.equal(refreshed.props.data, latest.transactions);
  assert.equal(updates.at(-1), false);
  assert.deepEqual(offsets, []);
  const own = { ...latest, transactions: [...latest.transactions, { kind: 'bill', bill }] };
  const saved = view({
    ...props,
    group: own,
    accepted: latest,
    revision: 1,
    pending: [{ command_id: '00000000-0000-4000-8000-000000000001', state: 'pending' }],
  });
  assert.equal(saved.props.data, own.transactions, 'own saved changes appear without waiting for another refresh');
  const acknowledged = { ...latest, version: 3 };
  const afterSync = view({ ...props, group: acknowledged, accepted: acknowledged, revision: 1 });
  assert.equal(
    afterSync.props.data,
    acknowledged.transactions,
    'remote and push refreshes adopt without a separate manual revision',
  );
  assert.deepEqual(offsets, [], 'acknowledgment does not move the reader');
  assert.equal(updates.at(-1), false);
  const liveBill = billRow({ id: 'live-arrival' }),
    next = { ...acknowledged, version: 4, transactions: [{ kind: 'bill', bill: liveBill }, ...acknowledged.transactions] };
  assert.equal(view({ ...props, group: next, accepted: next, revision: 1, busy: true }).props.data, acknowledged.transactions);
  const live = view({ ...props, group: next, accepted: next, revision: 1, busy: false });
  assert.equal(live.props.data, next.transactions);
  assert.equal(
    live.props.renderItem({ item: next.transactions[0] }).children[0].props.entry,
    undefined,
    'a live arrival waits until visible',
  );
  live.props.onViewableItemsChanged({
    viewableItems: [
      { item: next.transactions[0], index: 0, isViewable: true },
      { item: next.transactions[1], index: 1, isViewable: true },
    ],
  });
  const entrance = live.props.renderItem({ item: next.transactions[0] }).children[0].props.entry;
  assert.equal(entrance.played, false, 'only a genuinely new live row receives an entrance');
  assert.equal(
    live.props.renderItem({ item: next.transactions[1] }).children[0].props.entry.played,
    true,
    'an existing row does not replay',
  );
  elements(lastRoot!)
    .find((node) => node.type === 'PersonalTransferRow')!
    .props.onExplain(next.transfers[0], () => {});
  view({ ...props, group: next, accepted: next, revision: 1 });
  const newer = {
    ...next,
    version: 5,
    transactions: [{ kind: 'bill', bill: billRow({ id: 'after-sheet' }) }, ...next.transactions],
  };
  assert.equal(
    view({ ...props, group: newer, accepted: newer, revision: 1 }).props.data,
    next.transactions,
    'an open explanation holds its current rows',
  );
  elements(lastRoot!)
    .find((node) => node.type === 'BalanceExplanation')!
    .props.onClose();
  assert.equal(
    view({ ...props, group: newer, accepted: newer, revision: 1 }).props.data,
    newer.transactions,
    'closing the sheet adopts the waiting version',
  );
  const adopted = view({ ...props, group: next, accepted: next, revision: 2 });
  assert.equal(adopted.props.data, next.transactions);
  assert.equal(updates.at(-1), false);
});
