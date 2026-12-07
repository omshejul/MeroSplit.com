import { withSharedUI } from './componentHarness.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { colorFamilies, isDarkOnly } from '../src/theme.ts';
import { validUPIAddress } from '../src/upi.ts';
import { React, nodes, tick, source } from './themeChoiceTestHelpers.ts';

test('Appearance dialog offers four colors and three modes, applies each at once and stays open until Done', async () => {
  const calls: string[] = [], focus: string[] = [], synced: string[] = [];
  let states: any[] = [], cursor = 0;
  const env: Record<string, any> = {
    React,
    View: 'View',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    KeyboardDialog: 'KeyboardDialog',
    Dialog: { Title: 'Title', Content: 'Content', Actions: 'Actions' },
    Text: 'Text',
    RadioChoice: 'RadioChoice',
    Button: 'Button',
    ErrorText: 'ErrorText',
    SettingsRow: 'SettingsRow',
    CancelDialogActions: 'CancelDialogActions',
    DialogScrollBody: 'DialogScrollBody',
    syncAppIcon: async (family: string) => { synced.push(family); },
    colorFamilies,
    isDarkOnly,
    validUPIAddress,
    Platform: { OS: 'ios' },
    Keyboard: { dismiss() {} },
    requestAnimationFrame: (fn: () => void) => fn(),
    useWindowDimensions: () => ({ height: 400 }),
    useUI: () => ({ ui: {}, inputColors: {}, appearance: 'system', colorFamily: 'cove' }),
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in states)) states[id] = initial;
      return [states[id], (value: any) => { states[id] = typeof value === 'function' ? value(states[id]) : value; }];
    },
    useRef: (initial: any) => { const id = cursor++; return states[id] ??= { current: initial }; },
    useEffect: () => {},
  };
  const ProfileSettings = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';` +
    ` const AppIconSettings = 'AppIconSettings';` +
    ` const syncAppIcon = env.syncAppIcon ?? (async () => {});${source('src/ProfileSettings.tsx')};return ProfileSettings;}`,
  )(withSharedUI(env));
  const props = {
    name: 'Asha',
    vpa: '',
    busy: false,
    onSaveName: async () => {},
    onSaveUPI: async () => {},
    onAppearance: async (value: string) => { calls.push(`mode ${value}`); },
    onColorFamily: async (value: string) => { calls.push(`color ${value}`); },
  };
  // ChoiceGroup is a component; expand it like React would.
  const expand = (tree: any): any => {
    for (const node of nodes(tree)) node.children = node.children.map((child: any) => typeof child?.type === 'function' ? child.type(child.props) : child);
    return tree;
  };
  const render = () => { cursor = 0; return expand(ProfileSettings(props)); };
  let tree = render();
  const row = nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Appearance')!;
  assert.equal(row.props.value, 'Cove · System');
  assert.equal(row.props.wrapValue, true);
  row.props.rowRef.current = { focus: () => focus.push('row') };
  row.props.onPress();
  tree = render();
  const dialog = nodes(tree).find(node => node.type === 'KeyboardDialog')!, body = nodes(tree).find(node => node.type === 'DialogScrollBody')!;
  assert.equal(dialog.props.visible, true);
  assert.equal(body.props.longList, true);
  assert.equal(nodes(body).filter(node => node.type === 'RadioChoice').length, 8);
  const actions = nodes(tree).find(node => node.type === 'Actions')!;
  assert.ok(!nodes(body).includes(actions));
  assert.ok(nodes(actions).some(node => node.type === 'Button' && node.props.title === 'Done'), 'Done stays outside the scroll body');
  const groups = nodes(tree).filter(node => node.props.role === 'radiogroup');
  assert.deepEqual(groups.map(node => node.props['aria-label']), ['Color', 'Mode']);
  const radios = nodes(tree).filter(node => node.type === 'RadioChoice');
  assert.deepEqual(radios.map(node => node.props.label), ['Basic', 'Cove', 'Orchid', 'Rose', 'Obsidian', 'System', 'Light', 'Dark']);
  assert.ok(radios.every(node => !node.props.disabled));
  assert.ok(!nodes(tree).some(node => node.type === 'Text' && String(node.children).includes('always dark')));
  assert.deepEqual(radios.filter(node => node.props.selected).map(node => node.props.label), ['Cove', 'System']);
  assert.deepEqual([...new Set(radios.map(node => node.props.group))], ['color', 'mode']);
  radios.find(node => node.props.label === 'Rose')!.props.onPress();
  await tick();
  tree = render();
  nodes(tree).filter(node => node.type === 'RadioChoice').find(node => node.props.label === 'Dark')!.props.onPress();
  await tick();
  assert.deepEqual(calls, ['color rose', 'mode dark']);
  assert.deepEqual(synced, [], 'trying colors does not change the icon');
  tree = render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog')!.props.visible, true, 'choices do not close the dialog');
  assert.ok(!nodes(dialog).some(node => node.type === 'CancelDialogActions'), 'nothing to cancel once applied');
  const done = nodes(tree).find(node => node.type === 'Button' && node.props.title === 'Done')!;
  done.props.onPress();
  tree = render();
  assert.equal(nodes(tree).find(node => node.type === 'KeyboardDialog')!.props.visible, false);
  assert.deepEqual(focus, ['row']);
  assert.deepEqual(synced, ['cove'], 'closing Appearance syncs the icon once');
  env.useUI = () => ({ ui: {}, inputColors: {}, appearance: 'light', colorFamily: 'basic' });
  assert.equal(
    nodes(render()).find(node => node.type === 'SettingsRow' && node.props.label === 'Appearance')!.props.value,
    'Light',
    'Basic keeps the released row text',
  );

  // Obsidian: honest dark-only look; the saved mode stays selected but cannot change.
  calls.length = 0;
  env.useUI = () => ({ ui: {}, inputColors: {}, appearance: 'light', colorFamily: 'obsidian' });
  tree = render();
  const obsidianRow = nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Appearance')!;
  assert.equal(obsidianRow.props.value, 'Obsidian');
  obsidianRow.props.onPress();
  tree = render();
  const modeRadios = nodes(tree).filter(node => node.type === 'RadioChoice' && node.props.group === 'mode');
  assert.ok(modeRadios.every(node => node.props.disabled), 'Mode is unavailable while Obsidian is selected');
  assert.deepEqual(modeRadios.filter(node => node.props.selected).map(node => node.props.label), ['Light'], 'saved mode is retained for the other colors');
  assert.equal(nodes(tree).find(node => node.props.role === 'radiogroup' && node.props['aria-label'] === 'Mode')!.props['aria-disabled'], true);
  assert.ok(nodes(tree).some(node => node.type === 'Text' && node.children.includes('Obsidian is always dark. Other colors use this mode.')));
  assert.ok(nodes(tree).filter(node => node.type === 'RadioChoice' && node.props.group === 'color').every(node => !node.props.disabled));
  nodes(tree).find(node => node.type === 'RadioChoice' && node.props.label === 'Basic')!.props.onPress();
  await tick();
  assert.deepEqual(calls, ['color basic'], 'leaving Obsidian writes only the color; the appearance key is untouched');
});

test('web Appearance starts on the selected color and restores its trigger on dismissal', async () => {
  let states: any[] = [], cursor = 0, effects: (() => any)[] = [], deps: Record<number, any[]> = {}, active: any = null;
  const listeners: Record<string, ((event: any) => void)[]> = {};
  const element = (name: string, group?: any) => ({
    name,
    disabled: false,
    focus() { active = this; },
    getAttribute: () => null,
    closest: () => group ?? null,
  });
  const colorGroup = { contains: (value: any) => value?.name?.startsWith('color') }, modeGroup = { contains: (value: any) => value?.name?.startsWith('mode') };
  const color = element('color checked', colorGroup),
    otherColor = element('color other', colorGroup),
    mode = element('mode checked', modeGroup),
    done = element('done'),
    row = element('row');
  const env: Record<string, any> = {
    React,
    View: 'View',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    KeyboardDialog: 'KeyboardDialog',
    Dialog: { Title: 'Title', Content: 'Content', Actions: 'Actions' },
    Text: 'Text',
    RadioChoice: 'RadioChoice',
    Button: 'Button',
    ErrorText: 'ErrorText',
    SettingsRow: 'SettingsRow',
    CancelDialogActions: 'CancelDialogActions',
    DialogScrollBody: 'DialogScrollBody',
    colorFamilies,
    isDarkOnly,
    validUPIAddress,
    Platform: { OS: 'web' },
    Keyboard: { dismiss() {} },
    requestAnimationFrame: (fn: () => void) => { fn(); return 1; },
    cancelAnimationFrame() {},
    useWindowDimensions: () => ({ height: 900 }),
    document: {
      get activeElement() { return active; },
      addEventListener: (type: string, fn: any) => { (listeners[type] ??= []).push(fn); },
      removeEventListener: (type: string, fn: any) => { listeners[type] = (listeners[type] ?? []).filter(value => value !== fn); },
    },
    useUI: () => ({ ui: {}, inputColors: {}, appearance: 'dark', colorFamily: 'orchid' }),
    useState: (initial: any) => {
      const id = cursor++;
      if (!(id in states)) states[id] = initial;
      return [states[id], (value: any) => { states[id] = typeof value === 'function' ? value(states[id]) : value; }];
    },
    useRef: (initial: any) => { const id = cursor++; return states[id] ??= { current: initial }; },
    useEffect: (fn: () => any, values: any[]) => {
      const id = cursor++;
      if (!deps[id] || values.some((value, i) => value !== deps[id][i])) { deps[id] = values; effects.push(fn); }
    },
  };
  const ProfileSettings = new Function(
    'env',
    `with(env){ const StaggerItem = 'StaggerItem';` +
    ` const AppIconSettings = 'AppIconSettings';` +
    ` const syncAppIcon = env.syncAppIcon ?? (async () => {});${source('src/ProfileSettings.tsx')};return ProfileSettings;}`,
  )(withSharedUI(env));
  const cleanups: any[] = [];
  const render = () => {
    cursor = 0;
    const tree = ProfileSettings({
      name: 'Asha',
      vpa: '',
      busy: false,
      onSaveName: async () => {},
      onSaveUPI: async () => {},
      onAppearance: async () => {},
      onColorFamily: async () => {},
    });
    return tree;
  };
  const commit = () => effects.splice(0).forEach(fn => cleanups.push(fn()));
  let tree = render();
  commit();
  const appearance = nodes(tree).find(node => node.type === 'SettingsRow' && node.props.label === 'Appearance')!;
  appearance.props.rowRef.current = row;
  appearance.props.onPress();
  tree = render();
  const refs = nodes(tree).filter(node => node.type === 'View' && node.props.ref).map(node => node.props.ref);
  refs[0].current = { querySelector: (selector: string) => selector.includes('color') ? color : selector.includes('mode') ? mode : null };
  commit();
  assert.equal(active, color, 'focus starts on the selected color');
  assert.equal(listeners.keydown?.length ?? 0, 0, 'the modal owns key handling');
  nodes(tree).find(node => node.type === 'KeyboardDialog')!.props.onDismiss();
  assert.equal(active, row, 'dismissal restores the Appearance row');
  assert.equal(nodes(render()).find(node => node.type === 'KeyboardDialog')!.props.visible, false);
});
