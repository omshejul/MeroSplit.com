import { balanceRow, disclosureLayout, groupScreenGap, timeline } from '../src/theme.ts';
import { withSharedUI } from './componentHarness.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { categoryIcon, categoryMeaning, expenseCategory } from '../src/categoryIcons.ts';
import { expenseBalanceChange, formatMoney } from '../src/accounting.ts';
import { billImpact, displayDate } from '../src/recordDisplay.ts';
import { paymentPresentation } from '../src/activityPresentation.ts';
import { personalSettlements, personalTransfers } from '../src/personalBalances.ts';
import { cachedTimeline, orderTimeline } from '../src/groupTimeline.ts';
import { groupParticipantDisplayName } from '../src/groupParticipants.ts';

export type Element = { type: unknown; props: Record<string, any>; children: unknown[] };

const React = {
  useMemo: (fn: () => unknown) => fn(),
  createElement: (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Element => ({
    type,
    props: props ?? {},
    children,
  }),
};

const Animated = {
  View: 'Animated.View',
  Value: class {
    value: number;
    constructor(value: number) {
      this.value = value;
    }
    stopAnimation() {}
    setValue(value: number) {
      this.value = value;
    }
  },
  timing: () => ({ start() {} }),
};

const sourceFile = (name: string) => ts.createSourceFile(
  name, readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
);

const groupSource = sourceFile('GroupScreen.tsx');

const componentFiles = {
  BillDetail: 'BillDetail', RecordAttribution: 'RecordSummary', RecordSummary: 'RecordSummary',
  LogRow: 'BillTimelineRow', LogDate: 'BillTimelineRow', BillEffect: 'BillTimelineRow',
  PaymentRow: 'BillTimelineRow', PersonalTransferRow: 'PersonalTransferRow', BillSearch: 'BillSearch',
  GroupBalances: 'GroupBalances', billSearchOffset: 'useBillSearchScroll', PaymentDetail: 'PaymentDetail', LegacyPayments: 'LegacyPayments',
};

export function production(name: string, overrides: Record<string, any> = {}) {
  const file = componentFiles[name as keyof typeof componentFiles] ?? name;
  const source = file === 'GroupScreen' ? groupSource : sourceFile(file + (file === 'useBillSearchScroll' ? '.ts' : '.tsx'));
  const helpers = source.statements
    .filter(
      (node) =>
        (ts.isVariableStatement(node) &&
          node.declarationList.declarations.some((declaration) => ['s', 'rowTextGap'].includes(declaration.name.getText(source)))) ||
        (ts.isFunctionDeclaration(node) && node.name?.text === 'transactionKey'),
    )
    .map((node) => node.getText(source))
    .join('\n');
  const node = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(node);
  const code = ts.transpile(`${helpers}\n${node.getText(source).replace(/^export (?:default )?/, '')}\nreturn ${name};`, {
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.React,
  });
  return new Function('env', `with(env) { const StaggerItem = 'StaggerItem'; ${code} }`)(
    withSharedUI({
      React,
      Animated,
      billImpact,
      displayDate,
      GroupTimelineSort: 'GroupTimelineSort',
      useBillSearchScroll: () => ({ autoFocus: false, request() {}, onLayout() {} }),
      participantName: (people: any[], self: string, id: string) =>
        id === self ? 'You' : (people.find((person) => person.id === id)?.name ?? 'Former member'),
      groupParticipantDisplayName,
      useTheme: () => ({ colors: { elevation: { level4: '#F3EEF7' } } }),
      Keyboard: { dismiss() {} },
      TextInput: 'TextInput',
      Platform: { OS: 'web' },
      useLayoutEffect: () => {},
      useEffect: () => {},
      categoryIcon,
      categoryMeaning,
      expenseCategory,
      TransactionIcon: 'TransactionIcon',
      BillIconButton: 'BillIconButton',
      BillHistoryButton: 'BillHistoryButton',
      PagingFooter: 'PagingFooter',
      LegacyPayments: 'LegacyPayments',
      GroupBalances: 'GroupBalances',
      FlatList: 'FlatList',
      ScrollView: 'ScrollView',
      pageContentStyle: {},
      LoadingSpinner: 'LoadingSpinner',
      useScrollPagination: (options: any) => ({
        events: {},
        loading: false,
        failed: false,
        canLoadMore: !!options.cursor,
        loadMore() {},
        loadAhead() {},
        retry() {},
      }),
      useTransactionReveal: () => ({ visible: { current: [] }, cancel() {}, scrolled() {} }),
      orderTimeline,
      expenseBalanceChange,
      formatMoney,
      paymentPresentation,
      cachedTimeline,
      personalSettlements,
      personalTransfers,
      BalanceExplanation: 'BalanceExplanation',
      balanceKey: () => '',
      useRef: (initial: unknown) => ({ current: initial }),
      useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, () => {}],
      Avatar: 'Avatar',
      AmountText: 'AmountText',
      Text: 'Text',
      Card: 'Card',
      SectionHeading: 'SectionHeading',
      View: 'View',
      Pressable: 'Pressable',
      Icon: 'Icon',
      Button: 'Button',
      RecordSummary: 'RecordSummary',
      ParticipantAmountRow: 'ParticipantAmountRow',
      LogRow: 'LogRow',
      LogDate: 'LogDate',
      BillEffect: 'BillEffect',
      VisibleExpense: 'VisibleExpense',
      HistoryPages: 'HistoryPages',
      BillSearch: 'BillSearch',
      PaymentRow: 'PaymentRow',
      BillTimelineRow: 'BillTimelineRow',
      DetailDialog: 'DetailDialog',
      BillPeople: 'BillPeople',
      RecordAttribution: 'RecordAttribution',
      balanceRow,
      disclosureLayout,
      groupScreenGap,
      timeline,
      PersonalTransferRow: 'PersonalTransferRow',
      PendingChangeRow: 'PendingChangeRow',
      StyleSheet: { create: (styles: unknown) => styles },
      radii: { surface: 16 },
      balanceColor: (amount: string) => (BigInt(amount) < 0n ? 'negative' : 'positive'),
      useUI: () => ({
        motion: { enabled: false },
        ui: { section: { lineHeight: 24 }, rowSub: { lineHeight: 20 }, numeric: { fontSize: 32, fontWeight: '600' },
          caption: { fontSize: 14 }, row: { minHeight: 52, paddingVertical: 6 } },
        palette: { muted: 'muted', line: '#334455', outline: 'outline', softPressed: 'pressed', surface: 'surface',
          text: 'text', accentTint: 'accent tint', soft: 'soft' },
      }),
      ...overrides,
    }),
  );
}

export function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('children' in tree)) return [];
  const node = tree as Element;
  return [
    node,
    ...node.children.flatMap(elements),
    ...elements(node.props.ListHeaderComponent),
    ...elements(node.props.ListFooterComponent),
    ...(node.props.data && node.props.renderItem
      ? node.props.data.flatMap((item: any, index: number) => elements(node.props.renderItem({ item, index })))
      : []),
  ];
}

export function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join('');
  if (tree && typeof tree === 'object' && 'children' in tree) {
    const node = tree as Element;
    return text(node.children) + text(node.props.ListHeaderComponent) + text(node.props.ListFooterComponent);
  }
  return typeof tree === 'string' || typeof tree === 'number' ? String(tree) : '';
}

export const group = { id: 'g', participants: [{ id: 'self', name: 'Actual self name' }, { id: 'other', name: 'Noor' }] };

export const billRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'bill',
  version: 1,
  description: 'Lunch',
  total: '1001',
  paid: { self: '401', other: '600' },
  shares: { self: '667', other: '334' },
  date: '2026-10-18',
  deleted: false,
  ...overrides,
});
