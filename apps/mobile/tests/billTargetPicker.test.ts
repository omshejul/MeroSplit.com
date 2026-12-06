import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import * as accounting from '../src/accounting.ts';
import * as targets from '../src/billTargets.ts';
import type { CachedGroup, Participant } from '../src/types';

const me = { id: 'self', name: 'You', user_id: 1 };
const dev = { id: 'dev', name: 'Dev Singh', user_id: 2 };
const neha = { id: 'neha', name: 'Neha Patel', user_id: 3 };
const ravi = { id: 'ravi', name: 'Ravi Shah', user_id: 4 };
const photo = { id: 'group-photo', name: 'house.jpg', content_type: 'image/jpeg', size: 100 };

function ledger(id: string, name: string, people: Participant[], direct = false, quick = false): CachedGroup {
  return { kind: 'shared', group: { id, name, is_direct: direct, quick_split: quick, owner_id: 1,
    version: 1, participants: [me, ...people], balances: { self: '128000' }, expenses: [], settlements: [], transfers: [],
    activity: [{ created_at: '2026-12-06T10:00:00Z' }] } };
}

const groups = [
  ledger('flat', 'Flat 402 ☀️', [dev, neha, ravi]),
  ledger('direct', 'Dev Singh', [dev], true),
  ledger('ravi', 'Ravi Shah', [ravi], true),
  ledger('split', 'Dev & Neha', [dev, neha], false, true),
];
groups[0].group.group_photo = photo;
const sources = new Map<string, string>();
const localFiles = [
  'BillTargetPicker.tsx', 'BillPickerActions.tsx', 'BillTargetAvatar.tsx', 'ChipRow.tsx',
  'BillTargetRow.tsx', 'AddBillPersonDialog.tsx', 'BillTargetRecent.tsx', 'BillTargetSuggestion.tsx', 'useBillSuggestions.ts', 'useBillTargetSelection.ts',
];
for (const file of localFiles) {
  sources.set(`./${file.split('.')[0]}`, ts.transpile(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
  }));
}

type Element = { type: string; props: any; children: unknown[] };

function all(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(all);
  if (!value || typeof value !== 'object') return [];
  const node = value as Element;
  return [node, ...node.children.flatMap(all)];
}
function find(tree: unknown, predicate: (node: Element) => boolean) {
  const found = all(tree).find(predicate);
  assert.ok(found);
  return found;
}

function picker(motionEnabled = false) {
  const state: unknown[] = [];
  let slot = 0, closed = 0;
  const opened: { group: string; participantIds?: string[] }[] = [], drafts: string[][] = [], durations: number[] = [];
  const effects: (() => void)[] = [];
  const react = {
    Fragment: 'Fragment',
    createElement: (type: string | Function, props: any, ...children: unknown[]) => {
      const components = ['BillPickerActions', 'BillTargetRecent', 'BillTargetSuggestion', 'BillTargetRow', 'AddBillPersonDialog', 'ChipRow'];
      if (typeof type === 'function' && components.includes(type.name)) {
        return type({ ...props, children });
      }
      return { type, props: props ?? {}, children };
    },
    useMemo: (compute: () => unknown) => compute(),
    useLayoutEffect: (effect: () => void, dependencies: unknown[]) => {
      const index = slot++, previous = state[index] as unknown[] | undefined;
      if (!previous || dependencies.some((value, i) => value !== previous[i])) effects.push(effect);
      state[index] = dependencies;
    },
    useRef: (initial: unknown) => {
      const index = slot++;
      return state[index] ??= { current: initial };
    },
    useState: (initial: any) => {
      const index = slot++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], (next: any) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
    },
  };
  const modules: Record<string, unknown> = {
    react,
    'react-native': { Animated: {
      View: 'AnimatedView', FlatList: 'FlatList', Value: class { setValue() {} interpolate() { return 0; } },
      add: () => 0, subtract: () => 1,
      event: (_mapping: unknown, config: { listener: () => void }) => config.listener,
      timing: (_value: unknown, config: { duration: number }) => config.duration,
      parallel: ([duration]: number[]) => ({ start: (done: (result: { finished: boolean }) => void) => { durations.push(duration); done({ finished: true }); } }),
    }, Platform: { OS: 'ios' }, Keyboard: { dismiss() {} }, ScrollView: 'ScrollView', StyleSheet: { create: (value: unknown) => value }, View: 'View' },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 34 }) },
    'react-native-paper': { Text: 'Text' },
    'expo-crypto': { randomUUID: () => 'guest' },
    './accounting': accounting,
    './billTargets': targets,
    './BottomSafeArea': 'BottomSafeArea',
    './usePickerTransition': { usePickerTransition: (present: boolean) => ({ present, opacity: 1, translateY: 0 }) },
    './KeyboardDialog': { FieldDialog: 'FieldDialog' },
    './FormFields': { PersonDetailsFields: 'PersonDetailsFields' },
    './UIStates': { EmptyState: 'EmptyState' },
    './SearchField': { SearchField: 'SearchField' },
    './ScreenHeader': { ScreenHeader: 'ScreenHeader' },
    './SelectionIndicator': { SelectionIndicator: 'SelectionIndicator' },
    './Chip': { Chip: 'Chip' },
    './Card': { Card: 'Card' },
    './Button': { pressedOpacity: 0.65 },
    './theme': { surfaceColors: { light: {}, dark: {} } },
    './ListRow': { __esModule: true, default: 'ListRow', standardRowHeight: 64 },
    './PersonRow': 'PersonRow',
    './pageLayout': { pageGutter: 16, pageWidthStyle: {} },
    './ui': { Avatar: 'Avatar', Button: 'Button', IconButton: 'IconButton', Icon: 'Icon', SectionHeading: 'SectionHeading', balanceColor: () => '',
      radii: { pill: 999, surface: 20 }, useUI: () => ({ palette: {}, ui: {}, currency: 'INR', motion: { enabled: motionEnabled } }) },
  };
  function load(key: string) {
    if (key in modules) return modules[key];
    const source = sources.get(key);
    assert.ok(source, key);
    const exports: Record<string, any> = {};
    new Function('require', 'exports', source)(load, exports);
    return modules[key] = exports;
  }
  const exports = load('./BillTargetPicker') as { default: Function };

  function render() {
    slot = 0;
    const tree = exports.default({ groups, userId: '1', disabled: false,
      onClose: () => closed++,
      onSelect: (row: CachedGroup, participantIds?: string[]) => opened.push({ group: row.group.id, participantIds }),
      onQuickSplit: (people: targets.PersonBillTarget[]) => drafts.push(people.map(person => person.person.id)),
    });
    effects.splice(0).forEach(effect => effect());
    const list = find(tree, node => node.type === 'FlatList');
    const row = (name: string) => {
      const index = list.props.data.findIndex((item: targets.BillTarget) => item.name === name);
      assert.ok(index >= 0, name);
      return find(list.props.renderItem({ item: list.props.data[index], index }), node => ['ListRow', 'PersonRow'].includes(node.type)).props;
    };
    const header = all(list.props.ListHeaderComponent);
    const slotRow = header.find(node => node.type === 'AnimatedView' && node.props.onLayout);
    slotRow?.props.onLayout({ nativeEvent: { layout: { y: 30, height: 80 } } });
    const suggestion = () => all(tree).find(node => node.type === 'ListRow' && node.props.accessibilityLabel?.startsWith('Add to '));
    const byLabel = (label: string) => find(tree, node => (node.props.accessibilityLabel ?? node.props.label) === label).props;
    const continueButton = () => all(tree).find(node => node.props.title?.startsWith('Continue with '))?.props;
    return { tree, list, row, header, suggestion, byLabel, continueButton };
  }
  return { render, opened, drafts, durations, closed: () => closed };
}

test('people toggle from Recent and the list, stay selected through search, and can be removed by chip', () => {
  const app = picker();
  let screen = app.render();
  assert.equal(screen.continueButton(), undefined);
  assert.ok(!all(screen.tree).some(node => ['Select', 'Select several', 'Cancel'].includes(node.props.title)));
  const recentDev = screen.header.find(node => node.props.accessibilityLabel === 'Dev, not selected');
  assert.ok(recentDev);
  assert.ok(all(recentDev).some(node => node.type === 'Text' && node.props.numberOfLines === 1 && node.children[0] === 'Dev'), 'Recent shows a person by first name so labels never collide');
  recentDev.props.onPress();
  screen = app.render();
  const checkedRecentDev = screen.header.find(node => node.props.accessibilityLabel === 'Dev, selected');
  assert.ok(checkedRecentDev);
  assert.ok(all(checkedRecentDev).some(node => node.props.badge && node.props.checked));
  assert.ok(screen.header.some(node => node.type === 'SectionHeading' && node.children.includes('All')));
  assert.equal(screen.row('Dev Singh').accessibilityLabel, 'Dev, selected');
  assert.deepEqual(screen.row('Dev Singh').selection, { role: 'checkbox', checked: true });
  assert.equal(screen.row('Dev Singh').accessibilityHint, 'Removes Dev from this bill');
  assert.equal(screen.continueButton().title, 'Continue with Dev');
  screen.byLabel('Search groups and people').onChangeText('Neha');
  screen = app.render();
  assert.equal(screen.header.filter(node => node.type === 'ScrollView').length, 0);
  assert.equal(screen.continueButton().title, 'Continue with Dev');
  screen.row('Neha Patel').onPress();
  screen = app.render();
  assert.equal(screen.continueButton().title, 'Continue with 2');
  assert.equal(screen.suggestion(), undefined);
  const overlay = find(screen.tree, node => node.type === 'AnimatedView');
  const actionArea = find(overlay, node => node.type === 'BottomSafeArea');
  const chipRow = find(actionArea, node => node.type === 'ScrollView');
  assert.ok(all(chipRow).some(node => node.props.accessibilityLabel === 'Remove Dev Singh'));
  assert.ok(overlay.props.style.some((style: any) => style.position === 'absolute'));
  assert.equal(overlay.props.pointerEvents, 'box-none');
  actionArea.props.onLayout({ nativeEvent: { layout: { height: 134 } } });
  screen = app.render();
  assert.equal(screen.list.props.ListFooterComponent.props.style.height, 146);
  screen.byLabel('Search groups and people').onChangeText('');
  screen = app.render();
  assert.ok(screen.header.some(node => node.type === 'ScrollView'));
  assert.ok(screen.header.some(node => node.type === 'SectionHeading' && node.children.includes('Suggested')));
  assert.ok(screen.suggestion());
  screen.byLabel('Remove Dev Singh').onPress();
  screen = app.render();
  assert.equal(screen.continueButton().title, 'Continue with Neha');
  screen.row('Neha Patel').onPress();
  screen = app.render();
  assert.equal(screen.continueButton(), undefined);
  assert.ok(screen.header.some(node => node.type === 'ScrollView'));
  assert.equal(screen.list.props.ListFooterComponent.props.style.height, 146, 'deselecting at the end retains the scrollable clearance');
});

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
  assert.ok(all(quickSplit.trailing).some(node => node.type === 'Text' && node.children.includes('Quick split')));
  assert.ok(all(quickSplit.trailing).some(node => node.props.name === 'next'));
  quickSplit.onPress();
  app.render().row('Neha Patel').onPress();
  const suggestion = app.render().suggestion();
  assert.ok(suggestion);
  assert.deepEqual(app.durations, []);
  suggestion.props.onPress();
  assert.deepEqual(app.opened, [{ group: 'flat', participantIds: undefined }, { group: 'split', participantIds: undefined }, { group: 'flat', participantIds: ['self', 'dev', 'neha'] }]);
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
  assert.equal(avatar.props.size, 44);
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
