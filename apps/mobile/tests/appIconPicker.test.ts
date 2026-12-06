import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appIconFromNative,
  appIconLabel,
  appIcons,
  isAppIconChoice,
  markPaths,
  markTransform,
  nativeIconName,
  resolveAppIcon,
  themeAppIcon,
} from '../src/appIcons.ts';
import { colorFamilies, isColorFamily } from '../src/theme.ts';
import { source, tick } from './appIconsFixtures.ts';

type Element = { type: any; props: Record<string, any>; children: any[] };

const React = { Fragment: 'Fragment', createElement: (type: any, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }) };

const nodes = (value: any): Element[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'children' in value
      ? [value, ...value.children.flatMap(nodes)]
      : [];

function picker(
  options: {
    available?: string[];
    colorFamily?: string;
    save?: () => Promise<void>;
    apply?: (choice: string, family: string) => Promise<void>;
  } = {},
) {
  let states: any[] = [],
    cursor = 0;
  const effects: (() => any)[] = [],
    saves: string[] = [],
    applied: string[][] = [],
    focus: string[] = [];
  const env: Record<string, any> = {
    React,
    View: 'View',
    Card: 'Card',
    Pressable: 'Pressable',
    Text: 'Text',
    Dialog: { Title: 'Title', Actions: 'Actions' },
    Svg: 'Svg',
    G: 'G',
    Path: 'Path',
    Rect: 'Rect',
    DialogScrollBody: 'DialogScrollBody',
    RadioChoice: 'RadioChoice',
    KeyboardDialog: 'KeyboardDialog',
    SettingsRow: 'SettingsRow',
    Button: 'Button',
    ErrorText: 'ErrorText',
    pageGutter: 16,
    radii: { surface: 20 },
    appIconLabel,
    appIcons,
    markPaths,
    markTransform,
    themeAppIcon,
    colorFamilies,
    savedAppIcon: null,
    saveAppIcon: null,
    useUI: () => ({
      ui: {},
      palette: { accent: 'accent', text: 'text', line: 'line' },
      colorFamily: options.colorFamily ?? 'rose',
    }),
    useWindowDimensions: () => ({ height: 700 }),
    requestAnimationFrame: (fn: () => void) => fn(),
    availableAppIcons: async () => options.available ?? appIcons.map((icon) => icon.id),
    applyAppIcon:
      options.apply ??
      (async (choice: string, family: string) => {
        applied.push([choice, family]);
      }),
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
    useEffect: (fn: () => any) => {
      const id = cursor++;
      if (!(id in states)) {
        states[id] = true;
        effects.push(fn);
      }
    },
  };
  env.useSavedChoice = (initial: string) => {
    const [value, set] = env.useState(initial);
    return [
      value,
      async (next: string) => {
        saves.push(next);
        if (options.save) await options.save();
        set(next);
      },
    ];
  };
  const { AppIconSettings } = new Function('env', `with(env){${source('src/AppIconSettings.tsx')};return { AppIconSettings };}`)(
    env,
  );
  const render = () => {
    cursor = 0;
    const tree = AppIconSettings({ busy: false });
    effects.splice(0).forEach((fn) => fn());
    return tree;
  };
  return { render, saves, applied, focus };
}

test('App icon picker saves a choice at once and changes the icon only when the dialog closes', async () => {
  const app = picker();
  assert.equal(app.render(), null, 'hidden until the build reports its icons'); await tick();
  let tree = app.render();
  const row = nodes(tree).find(node => node.type === 'SettingsRow')!;
  assert.equal(row.props.label, 'App icon'); assert.equal(row.props.value, 'Match color');
  row.props.rowRef.current = { focus: () => app.focus.push('row') }; row.props.onPress();
  tree = app.render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog')!.props.visible, true);
  assert.ok(nodes(tree).some(node => node.type === 'Text' && node.children.join('') === 'Follows your Appearance color. Rose uses Rose.'));
  const tiles = () => nodes(app.render()).filter(node => node.type === 'Button' && node.props.role === 'radio');
  assert.deepEqual(tiles().map(node => node.props.accessibilityLabel), appIcons.map(icon => `${icon.label} icon`));
  assert.ok(tiles().every(node => node.props.role === 'radio' && node.props['aria-checked'] === false));
  assert.equal(nodes(app.render()).find(node => node.type === 'RadioChoice')!.props.selected, true);

  await tiles().find(node => node.props.accessibilityLabel === 'Cobalt icon')!.props.onPress(); await tick();
  await tiles().find(node => node.props.accessibilityLabel === 'Peacock icon')!.props.onPress(); await tick();
  assert.deepEqual(app.saves, ['cobalt', 'peacock']); assert.deepEqual(app.applied, [], 'trying icons shows no iOS alert');
  tree = app.render();
  assert.equal(nodes(tree).find(node => node.type === 'SettingsRow')!.props.value, 'Peacock');
  assert.deepEqual(tiles().filter(node => node.props['aria-checked']).map(node => node.props.accessibilityLabel), ['Peacock icon']);
  assert.equal(nodes(tree).find(node => node.type === 'RadioChoice')!.props.selected, false);

  await nodes(tree).find(node => node.type === 'Button' && node.props.title === 'Done')!.props.onPress(); await tick();
  assert.deepEqual(app.applied, [['peacock', 'rose']], 'one change, made on close');
  assert.equal(nodes(app.render()).find(node => node.type === 'KeyboardDialog')!.props.visible, false); assert.deepEqual(app.focus, ['row']);

  nodes(app.render()).find(node => node.type === 'SettingsRow')!.props.onPress();
  await nodes(app.render()).find(node => node.type === 'RadioChoice')!.props.onPress(); await tick();
  await nodes(app.render()).find(node => node.type === 'KeyboardDialog')!.props.onDismiss(); await tick();
  assert.deepEqual(app.applied, [['peacock', 'rose'], ['match', 'rose']], 'tapping outside also applies the choice');
});

test('App icon picker keeps the dialog open with a clear message when iOS refuses the change', async () => {
  const unsupported = Object.assign(new Error('This device cannot change the app icon.'), { code: 'ERR_APP_ICON_UNSUPPORTED' });
  for (const [cause, message] of [
    [new Error('NSPOSIXErrorDomain 35'), 'Could not change the app icon. Try again.'],
    [unsupported, 'This device cannot change the app icon.'],
  ] as const) {
    const app = picker({
      apply: async () => {
        throw cause;
      },
    });
    app.render();
    await tick();
    nodes(app.render())
      .find((node) => node.type === 'SettingsRow')!
      .props.onPress();
    await nodes(app.render())
      .find((node) => node.type === 'Button' && node.props.title === 'Done')!
      .props.onPress();
    await tick();
    const tree = app.render();
    assert.equal(nodes(tree).find((node) => node.type === 'KeyboardDialog')!.props.visible, true);
    assert.deepEqual(nodes(tree).find((node) => node.type === 'ErrorText')!.children, [message]);
  }
  const limited = picker({ available: ['default', 'cove'] });
  limited.render();
  await tick();
  nodes(limited.render())
    .find((node) => node.type === 'SettingsRow')!
    .props.onPress();
  assert.deepEqual(
    nodes(limited.render())
      .filter((node) => node.type === 'Button' && node.props.role === 'radio')
      .map((node) => node.props.accessibilityLabel),
    ['Default icon', 'Cove icon'],
  );
  const none = picker({ available: [] });
  none.render();
  await tick();
  assert.equal(none.render(), null, 'Android, web and older builds show no App icon row');
});

test('closing immediately after a pick waits for the saved choice', async () => {
  let saved!: () => void;
  const app = picker({ save: () => new Promise(resolve => { saved = resolve; }) });
  app.render(); await tick();
  nodes(app.render()).find(node => node.type === 'SettingsRow')!.props.onPress();
  nodes(app.render()).find(node => node.props.accessibilityLabel === 'Cobalt icon')!.props.onPress();
  nodes(app.render()).find(node => node.type === 'Button' && node.props.title === 'Done')!.props.onPress();
  await tick(); assert.deepEqual(app.applied, []);
  saved(); await tick(); assert.deepEqual(app.applied, [['cobalt', 'rose']]);
});
