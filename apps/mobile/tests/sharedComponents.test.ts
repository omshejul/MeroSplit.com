import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CURRENCY, setDefaultCurrency } from '../src/currency.ts';
import { formatMoney } from '../src/accounting.ts';
import { nodes, text, fixture } from './sharedComponentsTestHelpers.ts';

test('a selected chip gives its leading and trailing icons the foreground color', () => {
  const f = fixture({ useUI: () => ({ ui: {}, palette: { accent: 'accent', onAccent: 'foreground', soft: 'soft' } }) });
  for (const selected of [false, true]) {
    const chip = f.render('Chip', { label: 'Equally', selected, leadingIcon: 'equal', trailingIcon: 'check', onPress() {} });
    const color = selected ? 'foreground' : 'accent';
    assert.deepEqual(nodes(chip).filter(node => node.type === 'Icon').map(node => node.props.color), [color, color]);
  }
});

test('ListRow renders the same content with or without an action and forwards interaction/ref contracts', () => {
  const f = fixture();
  let clicked = 0;
  const ref = { current: null };
  const props = { ref, leading: 'Leading', trailing: 'Trailing', children: 'Name', accessibilityLabel: 'Open name', disabled: true, onPress: () => clicked++ };
  const button = f.render('ListRow', props);
  assert.equal(button.type, 'Button');
  assert.equal(button.props.ref, ref);
  assert.equal(button.props.disabled, true);
  assert.equal(button.props.accessibilityLabel, 'Open name');
  assert.equal(text(button), 'LeadingNameTrailing');
  button.props.onPress();
  assert.equal(clicked, 1);
  const row = f.render('ListRow', { ...props, onPress: undefined });
  assert.equal(row.type, 'View');
  assert.equal(row.props.ref, ref);
  assert.equal(text(row), text(button));
});

test('PersonRow retains photo identity, custom title, subtitle and trailing action', () => {
  const f = fixture(), photo = { id: 'photo' };
  const tree = f.render('PersonRow', { name: 'Asha', title: 'Asha (you)', photo, children: 'Organizer', trailing: 'Manage' });
  assert.equal(f.find(tree, n => n.type === 'Avatar').props.photo, photo);
  assert.equal(text(tree), 'Asha (you)OrganizerManage');
  assert.equal(nodes(f.render('PersonRow', { name: 'Asha', avatar: false })).some(n => n.type === 'Avatar'), false);
});

test('PersonRow exposes the correct choice semantics and preserves disabled state', () => {
  for (const role of ['checkbox', 'radio']) {
    const f = fixture();
    const row = f.render('PersonRow', {
      name: 'Asha', accessibilityLabel: 'Asha, ₹0.00', selection: { role, checked: true }, disabled: true, onPress() {},
    });
    assert.equal(row.props.disabled, true);
    assert.equal(row.props.accessibilityRole, role);
    assert.equal(row.props.accessibilityState.checked, true);
    assert.equal(row.props.accessibilityLabel, 'Asha, ₹0.00');
    assert.ok(nodes(row).some(n => n.type === 'View' && n.props['aria-hidden']));
  }
});

test('PersonSelectionList keeps stable IDs and labels through selection, including duplicate display names', () => {
  const f = fixture(), picked: string[] = [];
  const tree = f.render('PersonSelectionList', {
    people: [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Sam' }], selected: 'b', disabled: false,
    label: (p: any) => p.name + ' ' + p.id, onSelect: (id: string) => picked.push(id),
  });
  const rows = nodes(tree).filter(n => n.props.accessibilityRole === 'radio');
  assert.deepEqual(rows.map(r => [r.props.accessibilityLabel, r.props.accessibilityState.checked]), [['Sam a', false], ['Sam b', true]]);
  rows[0].props.onPress();
  assert.deepEqual(picked, ['a']);
});

test('PersonAmountRow preserves zero, negative and currency amounts, or a supplied balance description', () => {
  const f = fixture();
  for (const amount of ['0', '-1', '1001']) {
    const tree = f.render('PersonAmountRow', { name: 'Asha', amount });
    assert.equal(f.find(tree, n => n.type === 'AmountText').props.amount, amount);
  }
  const label = f.render('PersonAmountRow', { name: 'Asha', amountLabel: 'Settled', avatar: false });
  assert.equal(text(label), 'AshaSettled');
  try {
    setDefaultCurrency('USD');
    assert.equal(formatMoney('1001'), '$10.01');
    setDefaultCurrency('INR');
    assert.equal(formatMoney('1001'), '₹10.01');
  } finally { setDefaultCurrency(DEFAULT_CURRENCY); }
});

test('ChoiceGroup retains group name, selected value, note and disabled option controls', () => {
  const f = fixture(), choices: string[] = [];
  const tree = f.render('ChoiceGroup', {
    label: 'Currency',
    group: 'currency',
    note: 'Symbols only',
    options: [{ value: 'INR', label: 'Rupees' }, { value: 'USD', label: 'Dollars' }],
    selected: 'USD',
    disabled: true,
    onChoose: (v: string) => choices.push(v),
  });
  assert.equal(tree.props.role, 'radiogroup');
  assert.equal(tree.props['aria-label'], 'Currency');
  const radios = nodes(tree).filter(n => n.type === 'RadioChoice');
  assert.deepEqual(radios.map(n => [n.props.group, n.props.selected, n.props.disabled]), [['currency', false, true], ['currency', true, true]]);
  radios[0].props.onPress();
  assert.deepEqual(choices, ['INR']);
  assert.ok(text(tree).includes('Symbols only'));
});

test('FieldDialog guards dismissal while saving and keeps valid actions outside the scroll body', () => {
  const f = fixture();
  let closed = 0, saved = 0;
  const base = {
    title: 'Name',
    visible: true,
    disabled: false,
    canSave: true,
    onClose: () => closed++,
    onSave: () => saved++,
    children: 'Input',
    error: 'Could not save',
  };
  const tree = f.render('FieldDialog', base);
  assert.equal(tree.props.visible, true);
  tree.props.onDismiss();
  assert.equal(closed, 1);
  const save = f.find(tree, n => n.props.title === 'Save');
  assert.equal(save.props.disabled, false);
  save.props.onPress();
  assert.equal(saved, 1);
  assert.equal(nodes(f.find(tree, n => n.type === 'DialogScrollBody')).some(n => n.props.title === 'Save'), false);
  const busy = f.render('FieldDialog', { ...base, disabled: true });
  assert.equal(closed, 1);
  assert.equal(busy.props.dismissable, false);
  assert.equal(f.find(f.render('FieldDialog', { ...base, canSave: false }), n => n.props.title === 'Save').props.disabled, true);
});

test('NoticeBanner keeps its message, tone and announcement role without another container', () => {
  const f = fixture();
  for (const tone of ['success', 'warning', 'error']) {
    const tree = f.render('NoticeBanner', { tone, children: 'Retained message' });
    assert.equal(tree.type, 'Text');
    assert.equal(text(tree), 'Retained message');
    assert.equal(tree.props.accessibilityRole, tone === 'error' ? 'alert' : undefined);
  }
});

test('ErrorState renders one explicit retry, preserves disabled state and supports errors without retry', () => {
  const f = fixture();
  let retried = 0;
  const tree = f.render('ErrorState', {
    error: 'Offline',
    onRetry: () => retried++,
    retryLabel: 'Refresh',
    retryAccessibilityLabel: 'Refresh photo',
    disabled: true,
  });
  const retry = f.find(tree, n => n.type === 'Button');
  assert.equal(retry.props.title, 'Refresh');
  assert.equal(retry.props.accessibilityLabel, 'Refresh photo');
  assert.equal(retry.props.disabled, true);
  assert.equal(retried, 0);
  retry.props.onPress();
  assert.equal(retried, 1);
  assert.equal(nodes(f.render('ErrorState', { error: 'Unavailable' })).some(n => n.type === 'Button'), false);
});

test('EmptyState preserves illustration and message; LoadingState exposes a spinner only when requested', () => {
  const f = fixture();
  const empty = f.render('EmptyState', { message: 'No bills', illustration: 'Mascot' });
  assert.equal(text(empty), 'MascotNo bills');
  const plain = f.render('LoadingState', { label: 'Loading files…' });
  assert.equal(text(plain), 'Loading files…');
  assert.equal(nodes(plain).some(n => n.type === 'LoadingSpinner'), false);
  assert.equal(f.find(f.render('LoadingState', { label: 'Opening', spinner: true }), n => n.type === 'LoadingSpinner').props.label, 'Opening');
});

test('PaginationFooter never fetches on render, disables duplicate loads and offers retry only after failure', () => {
  const f = fixture();
  let loads = 0, retries = 0;
  const paging = { canLoadMore: true, failed: false, loading: false, loadMore: () => loads++, retry: () => retries++ };
  const tree = f.render('PaginationFooter', { paging });
  assert.equal(loads, 0);
  const load = f.find(tree, n => n.props.title === 'Load older');
  load.props.onPress();
  assert.equal(loads, 1);
  const waiting = f.render('PaginationFooter', { paging: { ...paging, loading: true }, loadingLabel: 'Loading…' });
  assert.equal(f.find(waiting, n => n.type === 'Button').props.disabled, true);
  const failed = f.render('PaginationFooter', { paging: { ...paging, failed: true } });
  assert.equal(nodes(failed).some(n => n.props.title === 'Load older'), false);
  f.find(failed, n => n.props.title === 'Try again').props.onPress();
  assert.equal(retries, 1);
  assert.equal(nodes(f.render('PaginationFooter', { paging: { ...paging, canLoadMore: false } })).some(n => n.type === 'Button'), false);
});
