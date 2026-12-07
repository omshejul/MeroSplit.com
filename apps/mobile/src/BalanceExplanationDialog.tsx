import { useLoading } from './LoadingOverlay';
import { LoadingState } from './UIStates';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native-paper';
import { type Transfer } from './accounting';
import { balanceKey, changedBalance, explainTransfer } from './balanceExplanation';
import type { BalanceSource } from './balanceExplanationStorage';
import type { Command, Expense, Group, Session } from './types';
import BottomSheet from './BottomSheet';
import { type ExpenseIcons } from './categoryIcons';
import { useExpenseIcons } from './useExpenseIcons';
import ExplanationBody from './BalanceExplanationBody';
import type { Explanation } from './balanceExplanationDisplay';
import { Card } from './Card';
import { Button, ErrorText, useUI } from './ui';

export type BalanceSelection = {
  group: Group;
  accepted: Group;
  commands: Command[];
  selfId: string;
  transfer: Transfer;
  restoreFocus: () => void;
  load?: (expected: Group) => Promise<BalanceSource>;
};
export default function BalanceExplanation({
  selection,
  currentKey,
  onClose,
  categoryIcons = {},
  session = null,
  active = true,
  online = true,
  onOpenBill,
}: {
  onOpenBill: (bill: Expense) => void;
  selection: BalanceSelection | null;
  currentKey: string;
  onClose: () => void;
  categoryIcons?: ExpenseIcons;
  session?: Session | null;
  active?: boolean;
  online?: boolean;
}) {
  const { ui } = useUI();
  const [result, setResult] = useState<{ value: Explanation; saved: boolean } | null>(null),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const stale = !!selection && balanceKey(selection.group, selection.commands) !== currentKey;
  function close() {
    onClose();
    requestAnimationFrame(() => selection?.restoreFocus());
  }
  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    if (selection)
      void (async () => {
        try {
          const source = selection.load ? await selection.load(selection.accepted) : { group: selection.accepted, saved: true };
          const value = explainTransfer(source.group, selection.group, selection.selfId, selection.transfer, selection.commands);
          if (active) setResult({ value, saved: source.saved });
        } catch (cause) {
          if (active) setError(cause instanceof Error ? cause.message : 'Could not load the breakdown. Try again.');
        }
      })();
    return () => {
      active = false;
    };
  }, [selection, retry]);
  const value = selection && !stale && result?.value.group.id === selection.group.id ? result.value : null;
  const billIds = new Set(
    value?.group.simplify_debts === false
      ? value.directItems.filter((row) => row.id.startsWith('bill:')).map((row) => row.id.slice(5))
      : value?.history.single
        ? [value.history.single.id]
        : [],
  );
  const refs =
    value?.group.expenses
      .filter((bill) => !bill.deleted && billIds.has(bill.id))
      .map((bill) => ({ ...bill, groupId: value.group.id, title: bill.description })) ?? [];
  const icons = useExpenseIcons(session, refs, active && !!value && !value.pending, online, true);
  useLoading(!!selection && !stale && !result && !error);
  return (
    <BottomSheet visible={!!selection} onDismiss={close} disabled={false} title="Amount breakdown" icon="info" gap={12}>
      {stale || error ? (
        <Card style={{ padding: 12, gap: 12 }}>
          <ErrorText live>{stale ? changedBalance : error}</ErrorText>
          {!stale && <Button title="Try again" kind="tonal" onPress={() => setRetry((value) => value + 1)} />}
        </Card>
      ) : !result || !selection ? (
        <LoadingState label="Loading the full breakdown…" />
      ) : (
        <>
          <ExplanationBody
            key={`${selection.group.id}:${selection.transfer.sender}:${selection.transfer.recipient}`}
            value={result.value}
            selfId={selection.selfId}
            categoryIcons={{ ...categoryIcons, ...icons }}
            onOpenBill={(bill) => {
              onClose();
              onOpenBill(bill);
            }}
          />
          {result.saved && <Text style={ui.caption}>Saved on this device.</Text>}
        </>
      )}
    </BottomSheet>
  );
}
