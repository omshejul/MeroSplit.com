import test from 'node:test';
import assert from 'node:assert/strict';
import { isPersonalPayment } from '../src/personalBalances.ts';
import { paymentReturnNeedsConfirmation } from '../src/paymentReturn.ts';
import { find, group, harness, nodes, tick } from './billSimplificationFixtures.ts';

test('payment address stays selectable and reports copy results without changing button geometry', async () => {
  const copied: string[] = [], messages: string[] = [];
  let denied = false;
  const app = harness('src/PaymentPanels.tsx', 'PaymentAddress', { useToast: () => (message: string) => messages.push(message),
    copyText: async (value: string) => { if (denied) throw Error('Denied'); copied.push(value); } });
  const props = { name: 'Dev', vpa: 'full.dev.address@example' };
  let tree = app.render(props);
  assert.ok(nodes(tree).some(node => node.props.selectable && node.children.includes(props.vpa)));
  find(tree, 'title', 'Copy').props.onPress(); await tick();
  assert.deepEqual(copied, [props.vpa]); assert.deepEqual(messages, ['Copied UPI ID.']);
  tree = app.render(props);
  denied = true;
  find(tree, 'title', 'Copy').props.onPress(); await tick();
  assert.equal(messages.at(-1), 'Could not copy. Select the UPI ID to copy it.');
  assert.ok(find(app.render(props), 'title', 'Copy'));
});

test('payment page shows the other person’s address in both directions and the frozen payee on return', () => {
  const paymentGroup = {
    ...group,
    transfers: [],
    participants: [
      { id: 'self', name: 'Riya', profile_photo: { id: 'self-photo' }, payment_profile: { vpa: 'own@example' } },
      { id: 'other', name: 'Asha', profile_photo: { id: 'other-photo' }, payment_profile: { vpa: 'asha@example' } },
    ],
  };
  const env = {
    useMemo: (fn: () => unknown) => fn(),
    useUI: () => ({ ui: {}, palette: {} }),
    isPersonalPayment,
    paymentReturnNeedsConfirmation,
    PaymentAddress: 'PaymentAddress',
    PaymentHelpDialog: 'PaymentHelpDialog',
    LoadingSpinner: 'LoadingSpinner',
    UPIAppChooser: 'UPIAppChooser',
    WebPaymentQuote: 'WebPaymentQuote',
  };
  for (const incoming of [false, true]) {
    const props = {
      group: paymentGroup,
      selfId: 'self',
      busy: true,
      returnPayment: null,
      initial: { sender: incoming ? 'other' : 'self', recipient: incoming ? 'self' : 'other', amount: '500' },
    };
    const tree = harness('src/SettleForm.tsx', 'SettleForm', env).render(props);
    const portraits = nodes(tree).filter((node) => node.type === 'Avatar');
    assert.deepEqual(
      portraits.map((node) => node.props.name),
      incoming ? ['Asha', 'Riya'] : ['Riya', 'Asha'],
    );
    assert.deepEqual(
      portraits.map((node) => node.props.photo.id),
      incoming ? ['other-photo', 'self-photo'] : ['self-photo', 'other-photo'],
    );
    assert.ok(nodes(tree).some((node) => node.type === 'Icon' && node.props.name === 'direction'));
    const address = nodes(tree).find((node) => node.type === 'PaymentAddress')!;
    assert.equal(address.props.name, 'Asha');
    assert.equal(address.props.vpa, 'asha@example');
    assert.equal(address.props.disabled, undefined, 'copy remains available while financial actions are busy');
    const missing = harness('src/SettleForm.tsx', 'SettleForm', env).render({
      ...props,
      group: {
        ...paymentGroup,
        participants: paymentGroup.participants.map((person) =>
          person.id === 'other' ? { ...person, payment_profile: null } : person,
        ),
      },
    });
    assert.ok(!nodes(missing).some((node) => node.type === 'PaymentAddress'), 'never substitutes the signed-in person’s address');
  }
  const tree = harness('src/SettleForm.tsx', 'SettleForm', env).render({
    group: paymentGroup,
    selfId: 'self',
    busy: false,
    returnPayment: {
      groupId: 'g',
      sender: 'self',
      recipient: 'other',
      payeeName: 'Original Asha',
      vpa: 'frozen@example',
      amount: '500',
      launch: 'opened',
      decision: null,
    },
  });
  const address = nodes(tree).find((node) => node.type === 'PaymentAddress')!;
  assert.equal(address.props.name, 'Original Asha');
  assert.equal(address.props.vpa, 'frozen@example');
});

test('QR payment shows the same address row and asks directly whether the user paid', () => {
  const answers: boolean[] = [], quote = { recipient: 'Asha', vpa: 'frozen@example', amount: '500' };
  const app = harness('src/PaymentPanels.tsx', 'WebPaymentQuote', { PaymentAddress: 'PaymentAddress', QRCode: 'QRCode',
    useUI: () => ({ ui: {}, palette: { qrBackground: '#FFFFFF' } }) });
  const tree = app.render({ quote, url: 'upi://pay?synthetic', disabled: false, onAnswer: (paid: boolean) => answers.push(paid) });
  assert.equal(nodes(tree).find(node => node.type === 'QRCode')!.props.backgroundColor, '#FFFFFF');
  const address = nodes(tree).find(node => typeof node.type === 'function' && node.type.name === 'PaymentAddress')!;
  assert.equal(address.props.name, quote.recipient); assert.equal(address.props.vpa, quote.vpa);
  assert.ok(!find(tree, 'title', 'Copy payment link'));
  assert.ok(!find(tree, 'title', 'Review payment'));
  find(tree, 'title', 'Yes, I paid').props.onPress();
  find(tree, 'title', 'No').props.onPress();
  assert.deepEqual(answers, [true, false]);
});

test('clipboard uses the native write boundary on phones and awaits browser success or failure', async () => {
  const copied: string[] = [];
  const native = harness('src/clipboard.ts', 'copyText', { Clipboard: { setString: (value: string) => copied.push(value) } });
  await native.render('native@example');
  assert.deepEqual(copied, ['native@example']);
  let finish!: () => void;
  const web = harness('src/clipboard.web.ts', 'copyText', {
    navigator: {
      clipboard: {
        writeText: (value: string) =>
          new Promise<void>((resolve) => {
            copied.push(value);
            finish = resolve;
          }),
      },
    },
  });
  let complete = false;
  const pending = web.render('web@example').then(() => {
    complete = true;
  });
  await tick();
  assert.equal(complete, false);
  finish();
  await pending;
  assert.deepEqual(copied, ['native@example', 'web@example']);
  web.env.navigator.clipboard.writeText = async () => {
    throw Error('Denied');
  };
  await assert.rejects(web.render('denied@example'), /Denied/);
  web.env.navigator.clipboard = undefined;
  await assert.rejects(web.render('unsupported@example'));
});
