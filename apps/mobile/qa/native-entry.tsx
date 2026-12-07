import React, { useEffect, useState } from 'react';
import { Dimensions, Linking, Text } from 'react-native';
import { registerRootComponent } from 'expo';
import { File, Paths } from 'expo-file-system';
import * as SplashScreen from 'expo-splash-screen';
import { savePaymentReturn } from '../src/paymentReturnStorage';
import { accountOwner } from '../src/api';
import { claimFirstSplitUPIPrompt, claimPushInvitation, getDatabase, saveAppearance, saveSession } from '../src/native';
import { enqueue, saveGroup } from '../src/storage';
import { account, createFixtureApi, fixtureId, groups, needsReviewCommand, summary } from './fixture-api';
import type { Session } from '../src/types';

const baseUrl = 'https://merosplit-review.invalid';
const session: Session = {
  baseUrl, userId: String(account.id), token: 'synthetic-qa-only',
  email: account.email, displayName: account.display_name,
};
const request = new File(Paths.document, 'qa-request.json');
export const scenario: { route: string; state: string; theme?: 'light' | 'dark' } = request.exists
  ? JSON.parse(request.textSync()) : { route: '/app', state: 'default' };
const api = createFixtureApi(scenario.state);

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
  const login = scenario.state === 'login';
  const db = await getDatabase();
  const owner = accountOwner(session);
  await saveSession(login ? null : session);
  await saveAppearance(scenario.theme ?? 'system');
  await db.runAsync('DELETE FROM expense_history WHERE owner=?', owner);
  await db.runAsync('DELETE FROM drafts WHERE owner=?', owner);
  await db.runAsync('DELETE FROM outbox WHERE owner=?', owner);
  await db.runAsync('DELETE FROM groups_cache WHERE owner=?', owner);
  await db.runAsync('DELETE FROM group_summaries WHERE owner=?', owner);
  if (!login) {
    for (const group of groups) await saveGroup(db, owner, summary(group), 'shared');
    if (scenario.state === 'needs-review') await enqueue(db, owner, needsReviewCommand());
    if (scenario.state === 'returned-payment') {
      const group = groups[0];
      const transfer = group.transfers.find(value => value.sender === group.participants[0].id)!;
      const payee = group.participants.find(person => person.id === transfer.recipient)!;
      await savePaymentReturn(db, owner, {
        ...transfer, schemaVersion: 1, groupId: group.id, groupVersion: group.version,
        attemptId: fixtureId(901), yesCommandId: fixtureId(902), noCommandId: fixtureId(903), settlementId: fixtureId(904),
        payeeName: payee.name, vpa: payee.payment_profile!.vpa, date: '2026-12-05',
        launch: 'opened', handoffConfirmed: true, leftApp: true, returned: true, reviewRequested: true, decision: null,
      });
    }
    await claimFirstSplitUPIPrompt(owner);
    await claimPushInvitation(owner);
  }
  new File(Paths.document, 'qa-width.txt').write(String(Dimensions.get('window').width));
}

function QAApp() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void prepare().then(() => setReady(true), cause => {
      setError(String(cause));
      void SplashScreen.hideAsync();
    });
  }, []);
  if (error) return <Text accessibilityRole="alert">{error}</Text>;
  if (!ready) return null;
  const App = require('../App').default as React.ComponentType;
  return <App />;
}
registerRootComponent(QAApp);
