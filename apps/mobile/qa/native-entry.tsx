import React, { useEffect, useState } from 'react';
import { Dimensions, Linking, Text } from 'react-native';
import { registerRootComponent } from 'expo';
import { File, Paths } from 'expo-file-system';
import * as SplashScreen from 'expo-splash-screen';
import { loadAsync } from 'expo-font';
import { appFontFaces } from '../src/typography';
import { savePaymentReturn } from '../src/paymentReturnStorage';
import { startingDraft } from '../src/billFormModel';
import { expenseDraftStore } from '../src/expenseDraft';
import { accountOwner } from '../src/api';
import { claimFirstSplitUPIPrompt, claimPushInvitation, getDatabase, saveSession } from '../src/native';
import { enqueue, saveGroup } from '../src/storage';
import { account, createFixtureApi, fixtureGroup, fixtureId, groups, needsReviewCommand, summary } from './fixture-api';
import type { Session } from '../src/types';
import type { PaymentReturn } from '../src/paymentReturn';

const baseUrl = 'https://merosplit-review.invalid';
const session: Session = {
  baseUrl, userId: String(account.id), token: 'synthetic-qa-only',
  email: account.email, displayName: account.display_name,
};
type Scenario = { id: string; route: string; state: string };
type Entry = Scenario & { platforms?: string[]; ios?: Partial<Omit<Scenario, 'id'>> };

const screens = (require('./screens.json') as Entry[]).filter(entry => !entry.platforms || entry.platforms.includes('ios'));
const ready = new File(Paths.document, 'qa-ready.json');
const booted = new File(Paths.document, 'qa-booted');
const failure = new File(Paths.document, 'qa-error.txt');
const request = new File(Paths.document, 'qa-request.json');
export let scenario: Scenario = { id: 'groups', route: '/app', state: 'default' };
let api = createFixtureApi(scenario.state);
let requestId = '';

export function markScenarioReady() {
  const { width, height } = Dimensions.get('window');
  ready.write(JSON.stringify({ id: scenario.id, requestId, width, height }));
}

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== baseUrl) throw new Error('QA blocked an external request');
  const [data, status = 200] = api(url, init?.method ?? 'GET', typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
};
Linking.openURL = async () => undefined;
Linking.canOpenURL = async url => /^(phonepe|gpay):/.test(url);
Linking.getInitialURL = async () => scenario.route.includes('/invite/join#')
  ? 'https://merosplit.com' + scenario.route : null;

async function prepare() {
  require('./secure-store.fixture.cjs').reset();
  const login = scenario.state === 'login';
  const db = await getDatabase();
  const owner = accountOwner(session);
  await saveSession(login ? null : session);
  await db.runAsync('DELETE FROM expense_history WHERE owner=?', owner);
  await db.runAsync('DELETE FROM drafts WHERE owner=?', owner);
  await db.runAsync('DELETE FROM outbox WHERE owner=?', owner);
  await db.runAsync('DELETE FROM groups_cache WHERE owner=?', owner);
  await db.runAsync('DELETE FROM group_summaries WHERE owner=?', owner);
  if (!login) {
    for (const source of groups) {
      const group = fixtureGroup(source, scenario.state);
      const visible = summary(group);
      const bill = group.expenses.find(value => scenario.route.includes(value.id));
      await saveGroup(db, owner, bill ? { ...visible, focused_expense: bill } : visible, 'shared');
    }
    if (scenario.state === 'needs-review') await enqueue(db, owner, needsReviewCommand());
    const mode = scenario.state.replace(/^split-/, '');
    if (mode === 'equal' || mode === 'exact' || mode === 'percent' || mode === 'shares' || mode === 'adjustment') {
      const group = groups[0];
      const draft = startingDraft(group, undefined, group.participants[0].id);
      const store = expenseDraftStore(owner, group.id, null, { current: Promise.resolve() }, getDatabase);
      await store.write({
        ...draft, mode, splitValues: Object.fromEntries(draft.participantIds.map(id => [id, mode === 'shares' ? '1' : ''])),
      });
    }

    await claimFirstSplitUPIPrompt(owner);
    await claimPushInvitation(owner);
  }
  await loadAsync(appFontFaces);
}

function screenFixture() {
  const group = groups[0];
  const transfer = group.transfers.find(value => value.sender === group.participants[0].id);
  if (!transfer) throw new Error('The QA fixture needs an outgoing balance');
  const payee = group.participants.find(person => person.id === transfer.recipient);
  if (!payee?.payment_profile) throw new Error('The QA fixture needs a payment profile');
  const target = { name: payee.name, vpa: payee.payment_profile.vpa };
  const paymentReturn: PaymentReturn | null = scenario.state === 'returned-payment' ? {
    ...transfer, schemaVersion: 1, groupId: group.id, groupVersion: group.version,
    attemptId: fixtureId(901), yesCommandId: fixtureId(902), noCommandId: fixtureId(903), settlementId: fixtureId(904),
    payeeName: target.name, vpa: target.vpa, date: '2026-12-05',
    launch: 'opened', handoffConfirmed: true, leftApp: true, returned: true, reviewRequested: true, decision: null,
  } : null;
  return {
    id: scenario.id, transfer, paymentReturn, target,
    apps: [{ id: 'phonepe', name: 'PhonePe' }, { id: 'google-pay', name: 'Google Pay' }],
  };
}

function QAApp() {
  const [scene, setScene] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let generation = 0;
    let queue = Promise.resolve();
    let requested = '';
    booted.write('ready');
    function open(id: string, nextRequestId: string) {
      const entry = screens.find(item => item.id === id);
      if (!entry) return;
      const current = ++generation;
      setScene(null);
      setError('');
      queue = queue.then(async () => {
        if (generation !== current) return;
        scenario = { ...entry, ...entry.ios };
        requestId = nextRequestId;
        api = createFixtureApi(scenario.state);
        const fixture = screenFixture();
        Object.assign(globalThis, { __meroQA: fixture });
        await prepare();
        if (fixture.paymentReturn) await savePaymentReturn(await getDatabase(), accountOwner(session), fixture.paymentReturn);
        if (generation === current) setScene(current);
      }).catch(cause => {
        if (generation !== current) return;
        const message = String(cause);
        failure.write(message);
        setError(message);
        void SplashScreen.hideAsync();
      });
    }
    const timer = setInterval(() => {
      if (!request.exists) return;
      const signal = JSON.parse(request.textSync()) as { id: string; requestId: string };
      if (signal.requestId === requested) return;
      requested = signal.requestId;
      open(signal.id, signal.requestId);
    }, 120);
    return () => { generation++; clearInterval(timer); };
  }, []);
  if (error) return <Text accessibilityRole="alert">{error}</Text>;
  if (scene === null) return null;
  const App = require('../App').default as React.ComponentType;
  return <App key={scene} />;
}
registerRootComponent(QAApp);
