import { readAppSource } from './appSource.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Mascot, React, productionFunction, type Element } from './mascotFixtures.ts';

function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('children' in tree)) return [];
  const element = tree as Element;
  return [
    element,
    ...element.children.flatMap(elements),
    ...elements(element.props.ListHeaderComponent),
    ...elements(element.props.ListFooterComponent),
    ...elements(element.props.data?.length ? undefined : element.props.ListEmptyComponent),
  ];
}

const uiEnv = {
  FlatList: 'FlatList',
  pageContentStyle: {},
  useRef: (value: unknown) => ({ current: value ?? null }),
  useScrollPagination: () => ({ events: {}, loading: false, failed: false }),
  LoadingSpinner: 'LoadingSpinner',
  Mascot,
  Text: 'Text',
  ErrorText: 'ErrorText',
  View: 'View',
  ActivityIndicator: 'Spinner',
  Button: 'Button',
  GroupListRow: 'GroupListRow',
  ActivityRow: 'ActivityRow',
  styles: {},
  s: {},
  useUI: () => ({ ui: {}, palette: {}, motion: { enabled: true } }),
};

test('Groups and Activity decorate only verified true empty states while retaining their existing copy', () => {
  const groups = productionFunction('src/GroupList.tsx', 'GroupList', uiEnv);
  const activity = productionFunction('src/ActivityScreen.tsx', 'ActivityScreen', {
    ...uiEnv,
    useHomeTabScrollInsets: () => ({ bottom: 0 }),
  });
  const base = { groups: [], commands: [], busy: false, direct: false, decorated: true, onOpen() {} };
  // Visible mascots only; an invisible Mascot keeps the footprint without an image.
  const count = (tree: unknown) => elements(tree).filter((value) => value.type === Mascot && value.props.visible).length;
  const slots = (tree: unknown) => elements(tree).filter((value) => value.type === Mascot).length;
  assert.equal(count(groups(base)), 0, 'cache/startup empty is not canonical emptiness');
  assert.equal(slots(groups(base)), 1, 'its footprint is reserved so the caption does not move once verified');
  const verified = groups({ ...base, emptyVerified: true });
  assert.equal(count(verified), 1);
  assert.ok(elements(verified).some((value) => value.type === 'Text' && value.children.includes('No groups yet')));
  for (const changed of [
    { direct: true },
    { busy: true },
    { commands: [{ group_id: 'pending' }] },
    { groups: [{ group: { id: 'existing' } }] },
  ])
    assert.equal(count(groups({ ...base, emptyVerified: true, ...changed })), 0);
  for (const changed of [{ busy: true }, { commands: [{ group_id: 'pending' }] }])
    assert.equal(
      slots(groups({ ...base, emptyVerified: true, ...changed })),
      1,
      'sync and saved work keep the same caption position',
    );
  for (const changed of [{ direct: true }, { decorated: false }])
    assert.equal(
      slots(groups({ ...base, emptyVerified: true, ...changed })),
      0,
      'People and archived/removed lists keep a plain caption',
    );
  const feed = { items: [], busy: false, onRefresh() {}, onOpen() {} };
  assert.equal(count(activity(feed)), 0);
  const suppressed = activity({ ...feed, emptyVerified: true, showEmpty: false });
  assert.ok(!elements(suppressed).some((value) => value.type === 'Text' && value.children.includes('No activity yet')));
  assert.equal(slots(suppressed), 0);
  const empty = activity({ ...feed, emptyVerified: true });
  assert.equal(count(empty), 1);
  assert.ok(elements(empty).some((value) => value.type === 'Text' && value.children.includes('No activity yet')));
  for (const changed of [
    { showEmpty: false },
    { busy: true },
    { error: 'Offline' },
    { hasMore: true },
    { items: [{ id: 'existing' }] },
  ])
    assert.equal(count(activity({ ...feed, emptyVerified: true, ...changed })), 0);
  const loading = activity({ ...feed, emptyVerified: true, busy: true });
  assert.equal(slots(loading), 1, 'refresh keeps the empty footprint');
  assert.ok(elements(loading).some((value) => value.type === 'Text' && value.children.includes('No activity yet')));
});

test('App keeps the Activity empty region during refresh but claims emptiness only when verified', () => {
  const app = readAppSource();
  assert.match(app, /emptyVerified=\{activityEmptyVerified\} showEmpty=\{activityEmptyVerified\}/);
  assert.match(app, /decorated=\{!showArchived && !showHidden && !archivedGroups\.length && !hiddenGroups\.length\}/);
});

test('approved PNG is unchanged and the image is decorative, contained and absent on short screens or keyboard', () => {
  const png = readFileSync(new URL('../assets/mascot.png', import.meta.url));
  assert.equal(createHash('sha256').update(png).digest('hex'), '902e652194de3568ce94adbc782946c31c5995b51c86dbbb3f6f161735799658');
  assert.equal(png.readUInt32BE(16), 1254);
  assert.equal(png.readUInt32BE(20), 1254);
  for (const size of ['welcome', 'empty'] as const) {
    const render = (height: number, keyboard: boolean, children?: Element) =>
      productionFunction('src/Mascot.tsx', 'Mascot', {
        Image: 'Image',
        View: 'View',
        Keyboard: { isVisible: () => keyboard },
        useWindowDimensions: () => ({ height }),
        useState: (initial: () => boolean) => [initial(), () => {}],
        useEffect: () => {},
        require: (path: string) => path,
      })({ size, children });
    const image = render(800, false) as Element;
    assert.equal(image.type, 'Image');
    assert.equal(image.props.resizeMode, 'contain');
    assert.equal(image.props.alt, '');
    assert.equal(image.props.accessible, false);
    assert.equal(image.props.accessibilityElementsHidden, true);
    assert.equal(image.props.importantForAccessibility, 'no-hide-descendants');
    assert.equal(image.props.focusable, false);
    assert.deepEqual(image.props.style, {
      width: size === 'welcome' ? 112 : 80,
      height: size === 'welcome' ? 112 : 80,
      alignSelf: 'center',
    });
    assert.equal(image.props.onPress, undefined);
    assert.equal(render(599, false), null);
    assert.equal(render(800, true), null);
    const caption = React.createElement('Text', { style: { color: 'caption' } }, 'No groups yet');
    const centered = elements(render(800, false, caption)).find((value) => value.type === 'View');
    assert.deepEqual(centered?.props.style, { alignItems: 'center' });
    assert.equal(centered?.children[0], caption);
    for (const hidden of [render(599, false, caption), render(800, true, caption)]) {
      assert.equal(elements(hidden).filter((value) => value.type === 'Image' || value.type === 'View').length, 0);
      assert.equal(
        elements(hidden).find((value) => value.type === 'Text'),
        caption,
      );
    }
    const reserve = (height: number, keyboard: boolean, children?: Element) =>
      productionFunction('src/Mascot.tsx', 'Mascot', {
        Image: 'Image',
        View: 'View',
        Keyboard: { isVisible: () => keyboard },
        useWindowDimensions: () => ({ height }),
        useState: (initial: () => boolean) => [initial(), () => {}],
        useEffect: () => {},
        require: (path: string) => path,
      })({ size, visible: false, children });
    const slot = reserve(800, false) as Element;
    assert.equal(slot.type, 'View', 'no mascot image while not eligible');
    assert.deepEqual(slot.props.style, image.props.style, 'same footprint as the image');
    assert.equal(slot.props['aria-hidden'], true);
    assert.equal(slot.props.accessible, false);
    assert.equal(slot.props.importantForAccessibility, 'no-hide-descendants');
    const reservedCaption = elements(reserve(800, false, caption));
    assert.equal(reservedCaption.filter((value) => value.type === 'Image').length, 0);
    assert.deepEqual(
      reservedCaption.find((value) => value.type === 'View' && value.children[0] === caption)?.props.style,
      { alignItems: 'center' },
      'caption keeps the decorated position',
    );
    assert.equal(reserve(599, false), null);
    assert.equal(
      elements(reserve(800, true, caption)).find((value) => value.type === 'Text'),
      caption,
    );
  }
});
