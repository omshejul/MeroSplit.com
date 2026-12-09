import { countLabel } from '../src/countLabel.ts';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { usableFoldRegion } from '../src/foldGeometry.ts';
import * as newBillGlyph from '../src/newBillGlyph.ts';
import { pageGutter } from '../src/pageLayout.ts';
import {
  accentForeground, assistantConnectionPadding, avatarCorner, balanceRow, cardLayout, cardTileRadius, chatBubble, concentricRadius, dialogLayout,
  homeTab, mobileText, radioLayout, sectionSpacing, selection,
} from '../src/theme.ts';

const files = [
  'AttachmentGallery', 'AttachmentTile', 'ListRow', 'PersonRow', 'PersonSelectionList', 'SplitPersonRow', 'PayerAmountRow',
  'ChoiceGroup', 'UIStates', 'PaginationFooter', 'PopoverMenu', 'AttachmentPicker', 'AttachmentRow', 'MediaPreviewFrame',
  'OverflowMenu', 'AppLogo', 'ResendControls', 'FallbackTabLayout', 'BillSummary', 'FloatingActionContainer',
  'KeyboardDialog', 'Chip', 'StatusChip', 'ChipRow', 'SettlePeople', 'PickerRow', 'SelectionIndicator', 'ProfileChoiceOptions',
];
const programs = [...files, 'SignInMethods'].map((name) => {
  const source = ts.createSourceFile(
    name + '.tsx',
    readFileSync(new URL(`../src/${name}.tsx`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const statements = source.statements.filter(
    (n) =>
      !ts.isImportDeclaration(n) &&
      !ts.isExportDeclaration(n) &&
      (name !== 'KeyboardDialog' || (ts.isFunctionDeclaration(n) && n.name?.text === 'FieldDialog')) &&
      (name !== 'SignInMethods' || (ts.isFunctionDeclaration(n) && n.name?.text === 'ConnectedProviderRow')),
  );
  const names = statements.flatMap((n) =>
    ts.isFunctionDeclaration(n) && n.name
      ? [n.name.text]
      : ts.isVariableStatement(n)
        ? n.declarationList.declarations.filter((d) => ts.isIdentifier(d.name)).map((d) => d.name.getText(source))
        : [],
  );
  const body = statements.map((n) => n.getText(source).replace(/^export (?:default )?/, '')).join('\n');
  return {
    names,
    build: new Function(
      'env',
      `with(env){${ts.transpile(body, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React })};return {${names.join(',')}};}`,
    ),
  };
});

// The existing screen tests substitute native hosts. Resolve extracted production
// components through the same host/hook environment instead of copying their JSX.
export function withSharedUI<T extends Record<string, any>>(input: T): T & Record<string, any> {
  if (input) (input as Record<string, any>).startLoading ??= () => () => {};
  if (!input?.React?.createElement || input.__sharedUI) return input;
  const env: Record<string, any> = input;
  env.__sharedUI = true;
  Object.assign(env, newBillGlyph);
  for (const [name, value] of Object.entries({
    assistantConnectionPadding, balanceRow, cardLayout, cardTileRadius, dialogLayout, radioLayout, sectionSpacing,
  })) env[name] ??= value;
  env.createContext ??= (value: unknown) => ({ value, Provider: env.React.Fragment });
  env.useCallback ??= (fn: Function) => fn;
  env.useContext ??= (context: { value: unknown }) => context.value;
  env.Children ??= { toArray: (children: any) => [children].flat() };
  env.isValidElement ??= (child: any) => !!child?.props;
  env.useCardRow ??= () => undefined;
  env.useDialogScrollMetrics ??= () => ({ onLayout() {}, onContentSizeChange() {}, onScroll() {} });
  env.useDialogScrollEdge ??= () => ({ clipped: false, setClipped() {} });
  env.DialogScrollEdge ??= 'DialogScrollEdge';
  env.accentForeground ??= accentForeground;
  env.countLabel ??= countLabel;
  env.avatarCorner ??= avatarCorner;
  env.chatBubble ??= chatBubble;
  env.homeTab ??= homeTab;
  env.concentricRadius ??= concentricRadius;
  env.mobileText ??= mobileText;
  env.selection ??= selection;
  env.FieldLabel ??= 'FieldLabel';
  env.pressedOpacity ??= 0.65;
  env.attachmentDiameter ??= 64;
  env.hasFocusedInput ??= () => !!env.TextInput?.State?.currentlyFocusedInput?.();
  env.useLayoutEffect ??= env.useEffect ?? (() => {});
  const iconButton =
    env.IconButton ??
    ((props: any) =>
      env.React.createElement(
        env.Button,
        props,
        typeof props.icon === 'function' ? props.icon({ color: env.useUI().palette.accent, size: 18 }) : null,
      ));
  env.IconButton = iconButton;
  env.ConfirmDialog ??= 'ConfirmDialog';
  env.Card ??= 'View';
  env.SwitchRow ??= 'SwitchRow';
  env.SearchField ??= 'SearchField';
  env.ScreenHeader ??= 'ScreenHeader';
  env.HugeiconsIcon ??= 'HugeiconsIcon';
  env.NoteEditIcon ??= 'NoteEditIcon';
  env.Svg ??= 'Svg';
  env.Path ??= 'Path';
  for (const name of [
    'GroupIdentity',
    'EditableName',
    'MarkdownNotes',
    'NotesField',
    'RowGroup',
    'PeopleSheet',
    'View',
    'ScrollView',
    'Text',
    'Switch',
    'Button',
    'ErrorText',
    'Avatar',
    'Icon',
    'IconBadge',
    'TextField',
    'EmailField',
    'RadioChoice',
    'SectionHeading',
    'DialogScrollBody',
    'CancelDialogActions',
    'BottomSafeArea',
    'ScrollBottomInset',
    'ActivityIndicator',
    'Menu',
    'ProviderEmail',
    'StatementFrequency',
  ])
    env[name] ??= name;
  if (env.TextField === 'TextField' && input.TextInput) env.TextField = input.TextInput;
  env.Animated ??= { View: 'Animated.View' };
  env.useListAnchor ??= () => ({ rowRef: () => () => {}, viewable() {}, scrolled() {}, dragging() {} });
  env.useRef ??= (initial: any) => ({ current: initial });
  env.useState ??= (initial: any) => [typeof initial === 'function' ? initial() : initial, () => {}];
  env.useWindowDimensions ??= () => ({ width: 390, height: 844, fontScale: 1 });
  env.useFoldRegions ??= () => [];
  env.usableFoldRegion ??= usableFoldRegion;
  env.useEffect ??= () => {};
  env.useDialogRegistration ??= () => {};
  env.canTakePhoto ??= () => false;
  env.useLoading ??= () => () => {};
  env.startLoading ??= () => () => {};
  env.LoadingOverlay ??= 'LoadingOverlay';
  env.ToastOverlay ??= 'ToastOverlay';
  env.DialogError ??= 'DialogError';
  env.useRowDivider ??= (divider?: boolean) => divider ?? true;
  env.animateLayout ??= () => {};
  env.StyleSheet ??= { hairlineWidth: 1, create: (value: any) => value };
  env.StyleSheet.create ??= (value: any) => value;
  env.StyleSheet.flatten ??= (value: any) => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));
  env.pageGutter ??= pageGutter;
  env.useSafeAreaInsets ??= () => ({ bottom: 0 });
  env.pageWidthStyle ??= {};
  env.radii ??= { control: 12, surface: 16, checkbox: 6 };
  env.Platform ??= { OS: 'native' };
  const shared = new Set<Function>(),
    original = input.React.createElement;
  env.React = {
    ...input.React,
    Fragment: input.React.Fragment ?? 'Fragment',
    createElement(type: any, props: any, ...children: any[]) {
      if (type === env.React.Fragment) return children.flat(Infinity);
      if (type === env.TextField && (props?.left || props?.right)) children = [props.left, ...children, props.right];
      if (!children.length && props?.children !== undefined) children = [props.children];
      return shared.has(type)
        ? type({ ...props, children: children.length > 1 ? children : children[0] })
        : original(type, type === env.ErrorText ? { accessibilityRole: 'alert', ...props } : props, ...children);
    },
  };
  if (typeof iconButton === 'function') shared.add(iconButton);
  const readUI = input.useUI ?? (() => ({}));
  env.useUI = () => {
    const value = readUI();
    return { ...value, ui: { field: {}, body: {}, error: { lineHeight: 22 }, ...value.ui }, palette: { ...value.palette } };
  };
  Object.assign(env, {
    PersonDetailsFields: ({ name, email }: any) =>
      env.React.createElement(
        env.React.Fragment,
        {},
        env.React.createElement(env.TextField, name),
        env.React.createElement(env.EmailField, email),
      ),
    UPIAddressField: (props: any) =>
      env.React.createElement(env.TextField, {
        autoCorrect: false,
        autoCapitalize: 'none',
        autoComplete: 'off',
        keyboardType: 'email-address',
        maxLength: 254,
        ...props,
      }),
  });
  shared.add(env.PersonDetailsFields);
  shared.add(env.UPIAddressField);
  if (!env.CloseDialogActions) {
    env.CloseDialogActions = ({ onClose, title = 'Done', ...props }: any) =>
      env.React.createElement(
        env.Dialog?.Actions ?? 'Dialog.Actions',
        {},
        env.React.createElement(env.Button, { title, ...props, onPress: onClose }),
      );
    shared.add(env.CloseDialogActions);
  }
  for (const { build } of programs) {
    for (const [name, value] of Object.entries(build(env)))
      if (!(name in env)) {
        env[name] = value;
        if (typeof value === 'function') shared.add(value as Function);
      }
  }
  return env as T & Record<string, any>;
}
