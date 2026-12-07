import React, { useState } from 'react';
import { Text } from 'react-native-paper';
import DetailDialog from './DetailDialog';
import RowGroup from './RowGroup';
import { PersonAmountRow } from './PersonRow';
import { ConfirmDialog } from './ConfirmDialog';
import { DialogError } from './KeyboardDialog';
import { NoticeBanner } from './UIStates';
import { Button, useUI } from './ui';
import { formatMoney } from './accounting';
import type { Group, Participant } from './types';
import type { Feedback } from './memberSettingsTypes';

function balanceDescription(amount: string) {
  const value = BigInt(amount);
  return value === 0n ? 'Settled' : `${value < 0n ? 'Owes' : 'Is owed'} ${formatMoney((value < 0n ? -value : value).toString())}`;
}

function PreviousBalanceRow({
  person,
  selfId,
  balance,
  agreed,
}: {
  person: Participant;
  selfId: string;
  balance: string;
  agreed: boolean;
}) {
  const { palette: colors, ui } = useUI();
  return (
    <PersonAmountRow
      name={person.name}
      avatar={false}
      title={`${person.name}${person.id === selfId && person.name.toLowerCase() !== 'you' ? ' (you)' : ''}`}
      amountLabel={balanceDescription(balance)}
      amountStyle={{ color: colors.text }}
    >
      {agreed && <Text style={ui.rowSub}>Agreed</Text>}
    </PersonAmountRow>
  );
}

export default function PreviousBalances({
  group,
  selfId,
  disabled,
  feedback,
  onAgree,
}: {
  group: Group;
  selfId: string;
  disabled: boolean;
  feedback: Feedback;
  onAgree: (id: string) => void;
}) {
  const { ui } = useUI();
  const [agreeing, setAgreeing] = useState<string | null>(null);
  const opening = group.opening_balance;
  if (!opening) return null;
  const self = group.participants.find((person) => person.id === selfId);
  const needsOpeningAgreement =
    !opening.accepted &&
    self?.user_id != null &&
    (opening.balances[selfId] ?? '0') !== '0' &&
    !Object.hasOwn(opening.acknowledgments, selfId);
  return (
    <DetailDialog busy={disabled} icon="payment" title="Previous balances" initialOpen={needsOpeningAgreement}>
      <NoticeBanner tone={opening.accepted ? 'success' : 'warning'}>
        {opening.accepted ? 'Agreed and included in balances.' : 'Waiting for agreement. Not included in balances yet.'}
      </NoticeBanner>
      <Text style={ui.body}>From {opening.source}</Text>
      <Text style={ui.caption}>As of {opening.cutoff}</Text>
      <RowGroup>
        {group.participants.map((person) => (
          <PreviousBalanceRow
            key={person.id}
            person={person}
            selfId={selfId}
            balance={opening.balances[person.id] ?? '0'}
            agreed={Object.hasOwn(opening.acknowledgments, person.id)}
          />
        ))}
      </RowGroup>
      {needsOpeningAgreement && (
        <>
          <Button
            title="I agree to my previous balance"
            kind="primary"
            disabled={disabled || !!group.archived}
            onPress={() => setAgreeing(opening.id)}
          />
          <ConfirmDialog
            visible={!group.archived && agreeing === opening.id}
            title="Agree to your previous balance?"
            message={`${balanceDescription(opening.balances[selfId])}. From ${opening.source}, as of ${opening.cutoff}. ` +
              'It affects balances once all required members agree.'}
            kind="primary"
            action="Agree to balance"
            disabled={disabled}
            onCancel={() => setAgreeing(null)}
            onConfirm={() => {
              if (disabled || group.archived || agreeing !== opening.id) return;
              setAgreeing(null);
              onAgree(opening.id);
            }}
          />
          {group.archived && <Text style={ui.caption}>Reopen the group before agreeing to previous balances.</Text>}
        </>
      )}

      <DialogError message={feedback?.section === 'opening' && feedback.error ? feedback.text : undefined} />
    </DetailDialog>
  );
}
