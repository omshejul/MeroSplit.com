import { withSharedUI } from './componentHarness.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { accountOwner, ApiError, request } from '../src/api.ts';
import { APP_ORIGIN } from '../src/appLinks.ts';
import * as chat from '../src/billChat.ts';
import type { ChatPage, ChatMessage } from '../src/billChat.ts';
import type { Session } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://example.test', userId: '1', email: 'qa@example.test', token: 'synthetic' };

export const tick = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

export const message = (id: string): ChatMessage => ({
  id,
  client_id: id,
  sender_id: '2',
  sender: 'Asha',
  text: 'Synthetic text ' + id,
  created_at: '2026-10-19T10:00:00Z',
  hidden: false,
  seen_token: 'visible-token-' + id,
});

export const page = (messages: ChatMessage[]): ChatPage => ({
  messages,
  older_cursor: 'before',
  after_cursor: 'after',
  can_send: true,
  policy_accepted: true,
  policy_version: 1,
  blocked_users: [],
  unread: 2,
  has_more_newer: false,
  removed_ids: [],
});

type Element = { type: any; props: Record<string, any>; children: any[] };

export const nodes = (value: any): Element[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'children' in value
      ? [value, ...value.children.flatMap(nodes)]
      : [];

export const find = (tree: any, type: any) => nodes(tree).find(node => node.type === type)!;

export const button = (tree: any, title: string) => nodes(tree).find(node => node.props.title === title)!;

export function component(db: any, send: typeof request, extra: Record<string, any> = {}) {
  let cursor = 0,
    states: any[] = [],
    effects: (() => void)[] = [],
    cleanups: Record<number, any> = {},
    deps: Record<number, any[]> = {};
  let receive!: (value: ChatPage, older: boolean) => void, fail!: (error: unknown) => void;
  let starts = 0,
    stops = 0;
  const env: Record<string, any> = {
    APP_ORIGIN,
    ...chat,
    React: { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }) },
    Platform: { OS: 'native' },
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    useSafeAreaInsets: () => ({ top: 24, bottom: 24 }),
    storageIsDurable: () => true,
    View: 'View',
    BottomSafeArea: 'BottomSafeArea',
    Text: 'Text',
    FlatList: 'FlatList',
    ScrollView: 'ScrollView',
    Button: 'Button',
    TextField: 'TextField',
    TextInput: 'TextInput',
    Icon: 'Icon',
    ChatComposerSurface: 'ChatComposerSurface',
    IconAction: 'IconAction',
    SettingsRow: 'SettingsRow',
    ChatControls: 'ChatControls',
    ChatMenu: 'ChatMenu',
    KeyboardDialog: 'KeyboardDialog',
    Dialog: Object.assign(() => {}, { Title: 'Title', Content: 'Content', Actions: 'Actions' }),
    Crypto: { randomUUID: () => 'synthetic-client-uuid' },
    ApiError,
    accountOwner,
    request: send,
    getDatabase: async () => db,
    useUI: () => ({ ui: {}, palette: {}, motion: { enabled: true } }),
    useWindowDimensions: () => ({ height: 720 }),
    Linking: { openURL: async () => {} },
    sendChatMessage: (...args: any[]) => chat.sendChatMessage(args[0], args[1], args[2], args[3], send),
    startChatReads: (_session: any, _path: string, _known: any, onPage: any, onError: any) => {
      starts++;
      receive = onPage;
      fail = onError;
      return { stop: () => stops++, refresh: () => {}, older: async () => {}, hasOlder: () => true };
    },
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
  const pagingSource = ts.createSourceFile(
    'useScrollPagination.ts',
    readFileSync(new URL('../src/useScrollPagination.ts', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const pagingBody = pagingSource.statements
    .filter((node) => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
    .map((node) => node.getText(pagingSource).replace(/^export /, ''))
    .join('\n');
  env.useScrollPagination = new Function(
    'env',
    `with(env){${ts.transpile(pagingBody, { target: ts.ScriptTarget.ES2022 })};return useScrollPagination;}`,
  )(withSharedUI(env));
  env.LoadingSpinner = 'LoadingSpinner';
  env.ChatLoadingState = 'ChatLoadingState';
  Object.assign(env, { buttonHeights: { large: 52, small: 32 }, Chip: 'Chip', IconButton: 'IconButton' }, extra);
  const files = ['useBillChat.ts', 'BillChatScreen.tsx', 'ChatComposer.tsx', 'ChatEmptyState.tsx', 'ChatMessageRow.tsx'];
  const body = files
    .flatMap((file) => {
      const source = ts.createSourceFile(
        file,
        readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      return source.statements
        .filter((node) => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
        .map((node) => node.getText(source).replace(/^export (?:default )?/, ''));
    })
    .join('\n');
  const code = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const render = new Function('env', `with(env){${code}; return {BillChatScreen,ChatComposer,ChatEmptyState,ChatMessageRow};}`)(
    withSharedUI(env),
  );
  const props = { session, groupId: 'group', expenseId: 'bill', active: true, online: true };
  return {
    render: (changes = {}) => {
      cursor = 0;
      return render.BillChatScreen({ ...props, ...changes });
    },
    composer: render.ChatComposer,
    empty: render.ChatEmptyState,
    row: render.ChatMessageRow,
    commit: async () => {
      const pending = effects;
      effects = [];
      pending.forEach((fn) => fn());
      await tick();
    },
    page: (value: ChatPage, older = false) => receive(value, older),
    fail: (error: unknown) => fail(error),
    counts: () => ({ starts, stops }),
    unmount: () => Object.values(cleanups).forEach((fn) => fn?.()),
  };
}
