import { readAppSource } from './appSource.ts';
import { componentSource, billFormSources, billSelectionSources } from './sourceHarness.ts';
import { withSharedUI } from './componentHarness.ts';
import { currencySymbol } from '../src/currency.ts';
import { categoryIcon, expenseCategory, categoryKey } from '../src/categoryIcons.ts';
import { explainTransfer, balanceKey, changedBalance } from '../src/balanceExplanation.ts';
import { channelSummary } from '../src/channelPreferences.ts';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
import { defaultExpenseChoices, defaultPayerAmounts } from '../src/expenseDefaults.ts';
import { adjustmentToPaise, formatMoney, integer, rupeesToPaise, validateExpense } from '../src/accounting.ts';
import { validUPIAddress } from '../src/upi.ts';

export type Element = { type: any; props: Record<string, any>; children: any[] };

export const React = { createElement: (type: any, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }) };

export const Dialog = Object.assign(() => {}, { Title: 'Title', Content: 'Content', Actions: 'Actions' });

export const nodes = (value: any): Element[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'children' in value
      ? [value, ...value.children.flatMap(nodes), ...nodes(value.props?.anchor)]
      : [];

export const find = (tree: any, prop: string, value: string) => nodes(tree).find(node => node.props[prop] === value)!;

export const payerContent = (tree: any) => {
  const child = find(tree, 'title', 'Who paid?').children[0];
  return typeof child === 'function' ? child(() => {}) : child;
};

export const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };

export const Animated = {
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
    interpolate(value: any) {
      return value;
    }
  },
};

export function harness(file: string, name: string, extra: Record<string, any> = {}) {
  let cursor = 0,
    states: any[] = [],
    effects: (() => void)[] = [],
    cleanups: Record<number, () => void> = {};
  const deps: Record<number, any[]> = {};
  const draftDiscard = { current: null as null | (() => Promise<boolean>) };
  const env: Record<string, any> = {
    createContext: (value: any) => ({ Provider: 'Provider', value }),
    PrefetchTrigger: 'PrefetchTrigger',
    defaultExpenseChoices,
    defaultPayerAmounts,
    Animated,
    motionDuration: { feedback: 180 },
    balanceColor: (amount: string, palette: any) =>
      BigInt(amount) > 0n ? palette.positive : BigInt(amount) < 0n ? palette.negative : palette.muted,
    channelSummary,
    categoryIcon,
    expenseCategory,
    changedBalance,
    useExpenseIcons: () => ({}),
    animateLayout() {},
    PeopleSheet: 'PeopleSheet',
    currencySymbol,
    cachedRead: () => undefined,
    rememberRead() {},
    invalidateRead() {},
    getDatabase: async () => ({}),
    draftDiscard,
    ScreenDraftDiscard: {},
    useContext: () => draftDiscard,
    useId: () => 'test-field',
    expenseDraftStore: () => ({
      readDefaults: () => ({ then: (done: (value: null) => void) => done(null) }),
      read: () => ({
        then: (done: (value: null) => void) => {
          done(null);
          return { catch() {} };
        },
      }),
      write: async () => {},
    }),
    React,
    Dialog,
    PersonInviteDialog: 'PersonInviteDialog',
    useToast: () => () => {},
    DetailDialog: 'DetailDialog',
    useScreenRemovalLock() {},
    validUPIAddress,
    View: 'View',
    ScrollView: 'ScrollView',
    KeyboardDialog: 'KeyboardDialog',
    BottomSheet: 'BottomSheet',
    Pressable: 'Pressable',
    Text: 'Text',
    LoadingSpinner: 'LoadingSpinner',
    NotificationSwitch: 'NotificationSwitch',
    PushSettings: 'PushSettings',
    PushStatus: 'PushStatus',
    BalanceStatements: 'BalanceStatements',
    DialogScrollBody: 'DialogScrollBody',
    Form: 'Form',
    SectionHeading: 'SectionHeading',
    Button: 'Button',
    Icon: 'Icon',
    SettingsRow: 'SettingsRow',
    BillPeople: 'BillPeople',
    DraftAttachment: 'DraftAttachment',
    LocalAttachment: 'LocalAttachment',
    AmountField: 'AmountField',
    TextField: 'TextField',
    DateField: 'DateField',
    ErrorText: 'ErrorText',
    Checkbox: { Item: 'Checkbox' },
    RadioChoice: 'RadioChoice',
    Crypto: { randomUUID: () => 'bill-id' },
    StyleSheet: { create: (value: any) => value },
    Keyboard: { dismiss() {} },
    useWindowDimensions: () => ({ height: 667 }),
    useSafeAreaInsets: () => ({ top: 20, bottom: 0 }),
    Platform: { OS: 'native' },
    requestAnimationFrame: (fn: () => void) => fn(),
    useUI: () => ({ ui: {} }),
    adjustmentToPaise,
    formatMoney,
    integer,
    rupeesToPaise,
    validateExpense,
    ...extra,
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in states)) states[id] = typeof initial === 'function' ? initial() : initial;
      return [
        states[id],
        (value: any) => {
          states[id] = typeof value === 'function' ? value(states[id]) : value;
        },
      ];
    },
    useRef: (initial: any) => {
      const id = cursor++;
      return (states[id] ??= { current: initial });
    },
    useEffect: (fn: () => any, values: any[]) => {
      const id = cursor++;
      if (!deps[id] || values.some((value, i) => value !== deps[id][i])) {
        effects.push(() => {
          cleanups[id]?.();
          cleanups[id] = fn();
        });
        deps[id] = values;
      }
    },
  };
  env.useRowBoundary ??= () => ({});
  env.DateHeader ??= 'DateHeader';
  env.PreviousMembersDialog ??= 'PreviousMembersDialog';
  env.PaymentPersonChoices ??= 'PaymentPersonChoices';
  env.MemberRow ??= 'MemberRow';
  env.PersonEmailDialog ??= 'PersonEmailDialog';
  env.EditNameDialog ??= 'EditNameDialog';
  env.AddPersonDialog ??= 'AddPersonDialog';
  env.PreviousBalances ??= 'PreviousBalances';
  env.AppState ??= { currentState: 'active', addEventListener: () => ({ remove() {} }) };
  if (name === 'BillForm') {
    env.PayerFields ??= 'PayerFields';
    env.SplitFields ??= 'SplitFields';
  }
  const readUI = env.useUI;
  env.useUI = () => ({ motion: { enabled: false }, palette: {}, ...readUI() });
  const body =
    file === 'src/BillForm.tsx'
      ? componentSource(...(name === 'BillForm' ? billFormSources : billSelectionSources))
      : file === 'src/BalanceExplanationDialog.tsx'
        ? componentSource(
            'src/balanceExplanationDisplay.ts',
            'src/BalanceInlineDetails.tsx',
            'src/BalanceHistoryRecords.tsx',
            'src/BalanceExplanationBody.tsx',
            file,
          )
        : file === 'src/BillAttachments.tsx'
          ? componentSource('src/useBillAttachments.ts', file)
          : file === 'src/SettleForm.tsx'
            ? componentSource('src/useSettleReturn.ts', 'src/useAppConfirmation.tsx', file)
            : name === 'MemberSettings'
              ? componentSource('src/useMemberActions.ts', file)
              : componentSource(file);
  const code = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const render = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code}; return ${name};}`)(withSharedUI(env));
  return {
    render: (props: any) => {
      cursor = 0;
      let tree = render(props);
      // Arithmetic/render tests hydrate an empty draft immediately. Real SQLite recovery is covered in expenseDraft.test.ts.
      if (name === 'BillForm' && effects.length) {
        const pending = effects;
        effects = [];
        pending.forEach((fn) => fn());
        cursor = 0;
        tree = render(props);
      }
      return tree;
    },
    commit: () => {
      const pending = effects;
      effects = [];
      pending.forEach((fn) => fn());
    },
    unmount: () => Object.values(cleanups).forEach((fn) => fn?.()),
    env,
  };
}

export function appAction(name: string, env: Record<string, any>) {
  env.navigation ??= { complete: env.navigate };
  if (name === 'saveExpense') env.vpa ??= 'already@bank';
  const path = name === 'withBill' ? '../src/billRoutes.ts' : name === 'withPayment' ? '../src/groupPaymentDetail.ts' : '../App.tsx';
  const text = path === '../App.tsx' ? readAppSource() : readFileSync(new URL(path, import.meta.url), 'utf8');
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function find(node: ts.Node): ts.FunctionDeclaration | undefined {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) return node;
    return ts.forEachChild(node, find);
  }
  const fn = find(source)!;
  const code = ts.transpile(fn.getText(source).replace(/^export /, ''), { target: ts.ScriptTarget.ES2022 });
  return new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code};return ${name};}`)(withSharedUI(env));
}

export const group = { id: 'g', name: 'Example', expenses: [], participants: [{ id: 'self', name: 'Example' }, { id: 'other', name: 'Jordan' }] };

export function payerFields(app: ReturnType<typeof harness>, props: any) {
  const selection = payerContent(app.render(props));
  const tree = harness('src/BillForm.tsx', 'PayerFields', { PayerAmountRow: 'PayerAmountRow' }).render(selection.props);
  return { ...selection.props, fields: nodes(tree).filter(node => node.type === 'PayerAmountRow' && node.props.selected) };
}
