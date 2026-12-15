import test from 'node:test';
import assert from 'node:assert/strict';
import { isPersonalPayment } from '../src/personalBalances.ts';
import { paymentReturnNeedsConfirmation } from '../src/paymentReturn.ts';
import { find, group, harness, nodes } from './billSimplificationFixtures.ts';

test('Payment failed opens frozen-address help without answering or changing the payment', () => {
  let writes = 0;
  const env = {
    useMemo: (fn: () => unknown) => fn(),
    useUI: () => ({ ui: {}, palette: {} }),
    isPersonalPayment,
    paymentReturnNeedsConfirmation,
    PaymentAddress: 'PaymentAddress',
    StatusChip: 'StatusChip',
    PaymentHelpDialog: 'PaymentHelpDialog',
    LoadingSpinner: 'LoadingSpinner',
    UPIAppChooser: 'UPIAppChooser',
  };
  const app = harness('src/SettleForm.tsx', 'SettleForm', env);
  const props = {
    group: { ...group, transfers: [] },
    selfId: 'self',
    busy: false,
    returnPayment: {
      groupId: 'g',
      sender: 'self',
      recipient: 'other',
      payeeName: 'Original payee',
      vpa: 'original@example',
      amount: '500',
      launch: 'opened',
      decision: null,
      reviewRequested: true,
    },
    onSave: () => writes++,
    onResolveReturn: () => writes++,
    onReturnPaymentChange: () => writes++,
  };
  let tree = app.render(props);
  assert.ok(find(tree, 'title', 'Yes, I paid'));
  assert.ok(find(tree, 'title', 'No'));
  const failed = find(tree, 'label', 'Payment failed');
  assert.equal(failed.props.tone, 'negative');
  failed.props.onPress();
  tree = app.render(props);
  const help = nodes(tree).find((node) => node.type === 'PaymentHelpDialog')!;
  assert.equal(help.props.visible, true);
  assert.equal(help.props.vpa, 'original@example');
  assert.equal(help.props.name, 'Original payee');
  help.props.onClose();
  assert.equal(nodes(app.render(props)).find((node) => node.type === 'PaymentHelpDialog')!.props.visible, false);
  assert.equal(writes, 0);
  const dialog = harness('src/PaymentPanels.tsx', 'PaymentHelpDialog', { DialogFocus: 'DialogFocus' }).render({
    visible: true,
    name: 'Original payee',
    vpa: 'original@example',
    onClose() {},
  });
  assert.deepEqual(
    nodes(dialog)
      .filter((node) => node.type === 'Button')
      .map((node) => node.props.title),
    ['Done'],
  );
  assert.ok(
    nodes(dialog).some(
      (node) => typeof node.type === 'function' && node.type.name === 'PaymentAddress' && node.props.vpa === 'original@example',
    ),
  );
});

test('Google Pay info button opens address help without selecting an app or preparing a payment', () => {
  let chosen = 0;
  const app = harness('src/PaymentPanels.tsx', 'UPIAppChooser', {
    TouchableRipple: 'TouchableRipple',
    radii: { button: 8 },
    useUI: () => ({ palette: {} }),
    UPIAppIcon: 'UPIAppIcon',
    CancelDialogActions: 'CancelDialogActions',
  });
  const props = {
    apps: [
      { id: 'google-pay', name: 'Google Pay' },
      { id: 'upi', name: 'Other UPI app' },
    ],
    recipient: { name: 'Asha', vpa: 'asha@example' },
    disabled: false,
    onChoose: () => chosen++,
    onDismiss() {},
  };
  let tree = app.render(props);
  app.commit();
  const info = find(tree, 'accessibilityLabel', 'Why Google Pay might fail');
  assert.ok(info);
  assert.ok(!nodes(tree).some(node => node.type === 'ScrollView' && node.props.horizontal));
  info.props.onPress();
  tree = app.render(props);
  const help = nodes(tree).find((node) => node.type?.name === 'PaymentHelpDialog')!;
  assert.equal(help.props.visible, true);
  assert.equal(help.props.kind, 'google-pay');
  assert.equal(help.props.vpa, props.recipient.vpa);
  assert.equal(chosen, 0);
  const content = harness('src/PaymentPanels.tsx', 'PaymentHelpDialog').render(help.props);
  assert.equal(nodes(content).find((node) => node.type === 'DialogScrollBody')!.props.paddingVertical, undefined);
  const address = nodes(content).find((node) => node.type?.name === 'PaymentAddress')!;
  assert.equal(address.props.name, 'Asha');
  help.props.onClose();
  tree = app.render(props);
  const launch = find(tree, 'accessibilityLabel', 'Google Pay');
  const row = nodes(tree).find(
    (node) =>
      node.type === 'View' &&
      nodes(node.children).includes(launch) &&
      nodes(node.children).some((child) => child.props.accessibilityLabel === 'Why Google Pay might fail'),
  )!;
  assert.ok(row && !row.props.onPress, 'main and info are sibling actions in one noninteractive visual surface');
  assert.ok(
    !nodes(info)
      .slice(1)
      .some((node) => node.props.onPress),
    'no nested interactive control',
  );
  launch.props.onPress();
  assert.equal(chosen, 1);
  const locked = app.render({ ...props, disabled: true });
  assert.equal(find(locked, 'accessibilityLabel', 'Google Pay').props.disabled, true);
  assert.equal(find(locked, 'accessibilityLabel', 'Why Google Pay might fail').props.disabled, true);
  app.unmount();
});
