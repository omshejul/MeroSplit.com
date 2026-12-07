import { withSharedUI } from './componentHarness.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { confirmedGroupInvite } from '../src/appLinks.ts';
import * as members from '../src/members.ts';
import type { Group } from '../src/types.ts';
import { ApiError } from '../src/api.ts';

export type Element = { type: any; props: Record<string, any>; children: any[] };

export const nodes = (value: any): Element[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'children' in value
      ? [value, ...value.children.flatMap(nodes)]
      : [];

export const component = (tree: any, name: string) => nodes(tree).find(node => node.type === name || node.type?.name === name)!;

export const button = (tree: any, title: string) => nodes(tree).find(node => node.props.title === title)!;

export const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

export function production(file: string, extra: Record<string, any> = {}) {
  let cursor = 0,
    nextId = 0;
  const toasts: string[] = [];
  const states: any[] = [],
    dependencies: Record<number, any[]> = {},
    cleanups: Record<number, any> = {},
    timers = new Map<number, () => void>();
  let effects: (() => void)[] = [];
  const env: Record<string, any> = {
    ...members,
    confirmedGroupInvite,
    copyText: async (value: string | Promise<string>) => {
      await value;
    },
    React: {
      Fragment: 'Fragment',
      createElement: (type: any, props: any, ...children: any[]) => ({ type, props: props ?? {}, children }),
    },
    useToast: () => (message: string) => toasts.push(message),
    PersonInviteDialog: 'PersonInviteDialog',
    DetailDialog: 'DetailDialog',
    __DEV__: false,
    SettingsRow: 'SettingsRow',
    Platform: { OS: 'native' },
    View: 'View',
    Text: 'Text',
    Switch: 'Switch',
    Pressable: 'Pressable',
    Button: 'Button',
    Avatar: 'Avatar',
    Icon: 'Icon',
    IconAction: 'IconAction',
    Constants: { platform: { ios: { buildNumber: '27' }, android: { versionCode: 26 } } },
    requireOptionalNativeModule: () => ({ nativeApplicationVersion: '1.2', nativeBuildVersion: '27' }),
    EmailField: 'EmailField',
    TextField: 'TextField',
    GroupMembershipActions: 'GroupMembershipActions',
    KeyboardDialog: 'KeyboardDialog',
    SendInviteDialog: 'SendInviteDialog',
    Modal: 'Modal',
    SafeAreaProvider: 'SafeAreaProvider',
    ScrollView: 'ScrollView',
    AppFrame: 'AppFrame',
    ScreenHeader: 'ScreenHeader',
    pageContentStyle: {},
    ApiError,
    LoadingSpinner: 'LoadingSpinner',
    DialogFocus: 'DialogFocus',
    DialogScrollBody: 'DialogScrollBody',
    CancelDialogActions: 'CancelDialogActions',
    CloseDialogActions: 'CloseDialogActions',
    ErrorText: 'ErrorText',
    Dialog: Object.assign(() => {}, { Title: 'Dialog.Title' }),
    Keyboard: { dismiss() {} },
    StyleSheet: { create: (value: any) => value, hairlineWidth: 1 },
    Crypto: { randomUUID: () => `id-${++nextId}` },
    useUI: () => ({ ui: {}, palette: {} }),
    requestAnimationFrame: (callback: () => void) => {
      callback();
      return 1;
    },
    cancelAnimationFrame() {},
    setTimeout: (callback: () => void) => {
      const id = ++nextId;
      timers.set(id, callback);
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in states)) states[id] = initial;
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
      if (!dependencies[id] || values.some((value, i) => value !== dependencies[id][i])) {
        effects.push(() => {
          cleanups[id]?.();
          cleanups[id] = fn();
        });
        dependencies[id] = values;
      }
    },
    cachedRead: () => undefined,
    PreviousBalances: 'PreviousBalances',
    ...extra,
  };
  const files =
    file === 'MembersScreen.tsx'
      ? [
          file,
          'useMemberActions.ts',
          'MemberRow.tsx',
          'PreviousMembersDialog.tsx',
          'AddPersonDialog.tsx',
          'EditNameDialog.tsx',
          'PersonEmailDialog.tsx',
          'ContactEmailDialog.tsx',
        ]
      : [file];
  const sources = files.map((name) =>
    ts.createSourceFile(
      name,
      readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    ),
  );
  const body = sources
    .flatMap((source) =>
      source.statements
        .filter((node) => !ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
        .map((node) => node.getText(source).replace(/^export (?:default )?/, '')),
    )
    .join('\n');
  const names = sources.flatMap((source) =>
    source.statements
      .filter(ts.isFunctionDeclaration)
      .map((node) => node.name?.text)
      .filter(Boolean),
  );
  const code = ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React });
  const functions = new Function('env', `with(env){ const StaggerItem = 'StaggerItem';${code}; return {${names.join(',')}};}`)(
    withSharedUI(env),
  );
  return {
    toasts,
    invoke(name: string, argument: any): any {
      return functions[name](argument);
    },
    render(name: string, props: any): Element {
      cursor = 0;
      return functions[name](props);
    },
    async commit() {
      const pending = effects;
      effects = [];
      pending.forEach((fn) => fn());
      await tick();
    },
    timer() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach((fn) => fn());
    },
    unmount() {
      Object.values(cleanups).forEach((fn) => fn?.());
    },
  };
}

export function joinChoice(tree: Element) {
  return nodes(tree).find(node => node.props.accessibilityRole === 'radio');
}

export function prepareJoin(app: ReturnType<typeof production>, props: any, title: string | null = null, name = 'Friend') {
  const picker = app.render('GroupJoinDialog', props);
  if (title === 'This is me') joinChoice(picker)!.props.onPress();
  else if (title) button(picker, title).props.onPress();
  if (title !== 'This is me') component(app.render('GroupJoinDialog', props), 'TextField').props.onChangeText(name);
  return app.render('GroupJoinDialog', props);
}

export function settings(
  linked = false,
  deliver?: (path: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>,
  os = 'native',
) {
  const group: Group = {
    id: 'group',
    name: 'Trip',
    owner_id: 1,
    version: 1,
    participants: [{ id: 'self', name: 'You', user_id: 1 }],
    expenses: [],
    settlements: [],
    balances: {},
    transfers: [],
    activity: [],
  };
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const app = production('MembersScreen.tsx', { Platform: { OS: os } });
  let addPersonRequest = 0;
  const props = {
    group,
    selfId: 'self',
    busy: false,
    onMembership() {},
    onAction: async (path: string, body: Record<string, unknown>) => {
      calls.push({ path, body });
      if (path === '/participants') {
        group.participants.push({
          id: String(body.id),
          name: String(body.name),
          email: String(body.email),
          user_id: linked ? 2 : null,
        });
        return { id: group.id, version: ++group.version, linked_participant_ids: linked ? [body.id] : [] };
      }
      return deliver
        ? deliver(path, body)
        : {
            id: group.id,
            version: ++group.version,
            linked_participant_ids: [],
            invite: { id: body.command_id, state: 'sent', retry_after: 60 },
          };
    },
  };
  const render = () => app.render('MemberSettings', { ...props, addPersonRequest });
  return {
    ...app,
    group,
    calls,
    render,
    async add(email = 'noor@example.invalid') {
      render();
      await app.commit();
      addPersonRequest++;
      render();
      await app.commit();
      let tree = render(),
        dialog = component(tree, 'AddPersonDialog');
      dialog.props.onName('Noor');
      dialog.props.onEmail(email);
      tree = render();
      dialog = component(tree, 'AddPersonDialog');
      dialog.props.onSave();
      dialog.props.onSave();
      await tick();
      tree = render();
      await app.commit();
      return tree;
    },
  };
}
