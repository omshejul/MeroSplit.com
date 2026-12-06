import ChoiceGroup from './ChoiceGroup';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { accountOwner, request } from './api';

import { getDatabase } from './native';
import KeyboardDialog, { CloseDialogActions, Dialog, DialogScrollBody } from './KeyboardDialog';
import type { NotificationChannels } from './useNotificationChannels';
import { sendStatementRequest, type StatementDelivery as Delivery } from './statementRequest';
import type { Session } from './types';
import { Button, SectionHeading, SettingsRow } from './ui';
import { useToast } from './Toast';

type Preferences = { enabled: boolean; frequency: 'monthly' | 'weekly'; next_at: string | null; delivery: Delivery | null };
const path = '/me/balance-statements';

function statementMessage(delivery: Delivery) {
  if (delivery.state === 'accepted') return 'Your statement has been emailed.';
  if (delivery.error === 'too_big') return 'This statement is too large to email. Use Export data in your account.';
  if (delivery.state === 'held') return 'Delivery could not be confirmed. Check your inbox before sending another statement.';
  if (delivery.state === 'cancelled') return 'Your statement was cancelled because your records or settings changed.';
  if (delivery.state === 'failed') return 'Could not email this statement. Try again later.';
  if (delivery.error) return 'Your email is delayed. We will try again automatically.';
  return 'Your statement will be emailed.';
}

export default function BalanceStatements({
  session,
  visible,
  channels,
  busy,
}: {
  session: Session;
  visible: boolean;
  channels: NotificationChannels;
  busy: boolean;
}) {
  const toast = useToast();
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [working, setWorking] = useState(false),
    [frequencyOpen, setFrequencyOpen] = useState(false);
  const mounted = useRef(true),
    lock = useRef(false);
  const announced = useRef('');
  const message = delivery ? statementMessage(delivery) : '';
  useEffect(() => {
    if (!visible || !message || announced.current === message) return;
    announced.current = message;
    toast(message, true);
  }, [visible, message, toast]);
  const preferences = channels.state.value;
  async function load() {
    try {
      const value = await request<Preferences>(session, `${path}/preferences`);
      if (mounted.current) setDelivery(value.delivery);
    } catch {
      /* Delivery receipts are refreshed independently of local preferences. */
    }
  }
  useEffect(() => {
    mounted.current = visible;
    announced.current = '';
    if (visible) void load();
    return () => {
      mounted.current = false;
    };
  }, [session.token, visible]);
  useEffect(() => {
    if (!visible || !delivery || !['pending', 'sending'].includes(delivery.state) || delivery.error) return;
    const timer = setInterval(() => {
      if (Platform.OS === 'web' ? document.visibilityState === 'visible' : AppState.currentState === 'active') void load();
    }, 5000);
    return () => clearInterval(timer);
  }, [visible, delivery?.id, delivery?.state, delivery?.error, session.token]);
  async function send() {
    if (busy || lock.current || !preferences?.email_notifications) return;
    lock.current = true;
    setWorking(true);
    try {
      if (!(await channels.retry())) throw new Error('Reconnect to email your statement.');
      const result = await sendStatementRequest(await getDatabase(), accountOwner(session), Crypto.randomUUID, (command_id) =>
        request<Delivery>(session, `${path}/send`, 'POST', { command_id }),
      );
      if (mounted.current) {
        const feedback = statementMessage(result);
        announced.current = feedback;
        toast(feedback, true);
        setDelivery(result);
      }
    } catch (cause) {
      if (mounted.current) toast(cause instanceof Error ? cause.message : 'Could not email your statement. Try again.', true);
    } finally {
      lock.current = false;
      if (mounted.current) setWorking(false);
    }
  }
  return (
    <View role="region" accessibilityLabel="Balance statements" style={styles.section}>
      <SectionHeading level={3}>Balance statements</SectionHeading>
      <SettingsRow
        icon="history"
        label="Frequency"
        value={!preferences?.statement_enabled ? 'Not scheduled' : preferences.statement_frequency === 'weekly' ? 'Weekly' : 'Monthly'}
        disabled={busy}
        onPress={() => setFrequencyOpen(true)}
      />
      <Button
        title={working ? 'Sending…' : 'Email statement now'}
        accessibilityLabel="Email statement now"
        icon="mail"
        kind="tonal"
        disabled={busy || working || ['pending', 'sending'].includes(delivery?.state ?? '')}
        onPress={() => void send()}
      />
      <KeyboardDialog
        label="Statement frequency"
        placement="bottom"
        visible={frequencyOpen}
        dismissable={!busy}
        onDismiss={() => setFrequencyOpen(false)}
      >
        <Dialog.Title icon="history">Statement frequency</Dialog.Title>
        <DialogScrollBody>
          <ChoiceGroup
            group="statement-frequency"
            options={[
              { value: 'monthly', label: 'Monthly' },
              { value: 'weekly', label: 'Weekly' },
            ]}
            selected={preferences?.statement_enabled ? preferences.statement_frequency : ''}
            disabled={busy}
            onChoose={(statement_frequency) => {
              void channels.change({ statement_frequency: statement_frequency as 'weekly' | 'monthly' }).catch(() => {});
            }}
          />
        </DialogScrollBody>
        <CloseDialogActions disabled={busy} onClose={() => setFrequencyOpen(false)} />
      </KeyboardDialog>
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: 8, paddingTop: 8 } });
