import { avatarCorner, cardLayout, cardTileRadius, concentricRadius, selection } from '../src/theme.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import assert from 'node:assert/strict';
import * as accounting from '../src/accounting.ts';
import * as targets from '../src/billTargets.ts';
import type { CachedGroup, Participant } from '../src/types';

const me = { id: 'self', name: 'You', user_id: 1 };

const dev = { id: 'dev', name: 'Dev Singh', user_id: 2 };

const neha = { id: 'neha', name: 'Neha Patel', user_id: 3 };

const ravi = { id: 'ravi', name: 'Ravi Shah', user_id: 4 };

export const photo = { id: 'group-photo', name: 'house.jpg', content_type: 'image/jpeg', size: 100 };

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

export type Element = { type: string; props: any; children: unknown[] };

export function all(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(all);
  if (!value || typeof value !== 'object') return [];
  const node = value as Element;
  return [node, ...node.children.flatMap(all)];
}

export function find(tree: unknown, predicate: (node: Element) => boolean) {
  const found = all(tree).find(predicate);
  assert.ok(found);
  return found;
}

export function picker(motionEnabled = false) {
  const state: unknown[] = [];
  let slot = 0,
    closed = 0;
  const opened: { group: string; participantIds?: string[] }[] = [],
    drafts: string[][] = [],
    durations: number[] = [];
  const effects: (() => void)[] = [];
  const react = {
    Fragment: 'Fragment',
    createElement: (type: string | Function, props: any, ...children: unknown[]) => {
      const components = [
        'BillPickerActions',
        'BillTargetRecent',
        'BillTargetSuggestion',
        'BillTargetRow',
        'AddBillPersonDialog',
        'ChipRow',
      ];
      if (typeof type === 'function' && components.includes(type.name)) {
        return type({ ...props, children });
      }
      return { type, props: props ?? {}, children };
    },
    useMemo: (compute: () => unknown) => compute(),
    useLayoutEffect: (effect: () => void, dependencies: unknown[]) => {
      const index = slot++,
        previous = state[index] as unknown[] | undefined;
      if (!previous || dependencies.some((value, i) => value !== previous[i])) effects.push(effect);
      state[index] = dependencies;
    },
    useRef: (initial: unknown) => {
      const index = slot++;
      return (state[index] ??= { current: initial });
    },
    useState: (initial: any) => {
      const index = slot++;
      if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [
        state[index],
        (next: any) => {
          state[index] = typeof next === 'function' ? next(state[index]) : next;
        },
      ];
    },
  };
  const modules: Record<string, unknown> = {
    react,
    'react-native': {
      Animated: {
        View: 'AnimatedView',
        FlatList: 'FlatList',
        Value: class {
          setValue() {}
          interpolate() {
            return 0;
          }
        },
        add: () => 0,
        subtract: () => 1,
        event: (_mapping: unknown, config: { listener: () => void }) => config.listener,
        timing: (_value: unknown, config: { duration: number }) => config.duration,
        parallel: ([duration]: number[]) => ({
          start: (done: (result: { finished: boolean }) => void) => {
            durations.push(duration);
            done({ finished: true });
          },
        }),
      },
      Platform: { OS: 'ios' },
      Keyboard: { dismiss() {} },
      ScrollView: 'ScrollView',
      StyleSheet: { create: (value: unknown) => value },
      View: 'View',
    },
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
    './theme': { avatarCorner, cardLayout, cardTileRadius, concentricRadius, selection, surfaceColors: { light: {}, dark: {} } },
    './ListRow': { __esModule: true, default: 'ListRow', standardRowHeight: 64 },
    './PersonRow': 'PersonRow',
    './pageLayout': { pageGutter: 16, pageWidthStyle: {} },
    './ui': {
      Avatar: 'Avatar',
      Button: 'Button',
      IconButton: 'IconButton',
      Icon: 'Icon',
      SectionHeading: 'SectionHeading',
      balanceColor: () => '',
      radii: { pill: 999, surface: 20 },
      useUI: () => ({ palette: {}, ui: {}, currency: 'INR', motion: { enabled: motionEnabled } }),
    },
  };
  function load(key: string) {
    if (key in modules) return modules[key];
    const source = sources.get(key);
    assert.ok(source, key);
    const exports: Record<string, any> = {};
    new Function('require', 'exports', source)(load, exports);
    return (modules[key] = exports);
  }
  const exports = load('./BillTargetPicker') as { default: Function };

  function render() {
    slot = 0;
    const tree = exports.default({
      groups,
      userId: '1',
      disabled: false,
      onClose: () => closed++,
      onSelect: (row: CachedGroup, participantIds?: string[]) => opened.push({ group: row.group.id, participantIds }),
      onQuickSplit: (people: targets.PersonBillTarget[]) => drafts.push(people.map((person) => person.person.id)),
    });
    effects.splice(0).forEach((effect) => effect());
    const list = find(tree, (node) => node.type === 'FlatList');
    const row = (name: string) => {
      const index = list.props.data.findIndex((item: targets.BillTarget) => item.name === name);
      assert.ok(index >= 0, name);
      return find(list.props.renderItem({ item: list.props.data[index], index }), (node) =>
        ['ListRow', 'PersonRow'].includes(node.type),
      ).props;
    };
    const header = all(list.props.ListHeaderComponent);
    const slotRow = header.find((node) => node.type === 'AnimatedView' && node.props.onLayout);
    slotRow?.props.onLayout({ nativeEvent: { layout: { y: 30, height: 80 } } });
    const suggestion = () =>
      all(tree).find((node) => node.type === 'ListRow' && node.props.accessibilityLabel?.startsWith('Add to '));
    const byLabel = (label: string) => find(tree, (node) => (node.props.accessibilityLabel ?? node.props.label) === label).props;
    const continueButton = () => all(tree).find((node) => node.props.title?.startsWith('Continue with '))?.props;
    return { tree, list, row, header, suggestion, byLabel, continueButton };
  }
  return { render, opened, drafts, durations, closed: () => closed };
}
