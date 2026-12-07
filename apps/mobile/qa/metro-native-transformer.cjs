const { relative, resolve } = require('node:path');
const upstream = require(require('../metro.config.cjs').transformer.babelTransformerPath);
const appRoot = resolve(__dirname, '..');
const screen = 'globalThis.__meroQA?.id';
const openOn = (...ids) => ids.map(id => `${screen} === ${JSON.stringify(id)}`).join(' || ');
const toggle = (setter, ...ids) => [`${setter}] = useState(false)`, `${setter}] = useState(${openOn(...ids)})`];

// Seed the production components' local UI state in the QA bundle only.
// Exact anchors make a screen refactor fail the bundle instead of capturing a closed dialog.
const seeds = {
  'src/app/renderAppRoot.tsx': [
    ['<AppStack scope=', '<AppStack qaReady={ready} scope='],
  ],
  'src/app/renderAppSettlement.tsx': [
    ['group={preview} initial={transfer}', 'group={preview} initial={globalThis.__meroQA?.transfer ?? transfer}'],
    ['returnPayment={returnPayment} onArmReturn=', 'returnPayment={globalThis.__meroQA?.paymentReturn ?? returnPayment} onArmReturn='],
  ],
  'src/BillPeople.tsx': [
    ['[open, setOpen] = useState(false)', '[open, setOpen] = useState(title === "Who paid?" ? globalThis.__meroQA?.id === "payer" : ' +
      'globalThis.__meroQA?.id.startsWith("split-") ?? false)'],
  ],
  'src/useBillChat.ts': [toggle('setSettings', 'chat-settings')],
  'src/AccountNotifications.tsx': [
    toggle('setOpen', 'notifications', 'statement-frequency'),
    toggle('setFrequencyOpen', 'statement-frequency'),
  ],
  'src/BillDefaultsSettings.tsx': [toggle('setOpen', 'bill-defaults')],
  'src/GroupScreen.tsx': [
    [
      'const [explanation, setExplanation] = useState<BalanceSelection | null>(null);',
      `const [explanation, setExplanation] = useState<BalanceSelection | null>(() =>
        (${openOn('balance-explanation', 'balance-explanation-error')}) && globalThis.__meroQA
          ? { group, accepted, commands: pending, selfId, transfer: globalThis.__meroQA.transfer, restoreFocus: () => {}, load: onLoadBalanceGroup }
          : null);`,
    ],
  ],
  'src/SettleForm.tsx': [
    [
      'apps: UPIApp[] } | null>(null);',
      'apps: UPIApp[] } | null>(globalThis.__meroQA?.id === "upi-chooser" && proposal ? ' +
        '{ payment: proposal, target: globalThis.__meroQA.target, apps: globalThis.__meroQA.apps } : null);',
    ],
  ],
};

exports.transform = function transform(input) {
  const entries = input.options.platform === 'ios' && seeds[relative(appRoot, resolve(input.filename))];
  if (!entries) return upstream.transform(input);
  let src = input.src;
  for (const [before, after] of entries) {
    if (src.split(before).length !== 2) throw new Error(`Update the iOS QA state fixture for ${input.filename}: ${before}`);
    src = src.replace(before, () => after);
  }
  return upstream.transform({ ...input, src });
};
