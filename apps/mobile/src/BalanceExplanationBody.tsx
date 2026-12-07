import React from 'react';
import { Card } from './Card';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import HistoryRecords, { RecordRow } from './BalanceHistoryRecords';
import InlineDetails from './BalanceInlineDetails';
import { formatMoney } from './accounting';
import { absolute, balanceText, dateText, nameFor, netText, type Explanation } from './balanceExplanationDisplay';
import { categoryIcon, expenseCategory, type ExpenseIcons } from './categoryIcons';
import { useRowBoundary } from './rowDividers';
import type { Expense } from './types';
import { balanceColor, Button, Icon, IconBadge, SectionHeading, useUI } from './ui';

export default function ExplanationBody({
  value,
  selfId,
  categoryIcons = {},
  onOpenBill,
}: {
  value: Explanation;
  selfId: string;
  categoryIcons?: ExpenseIcons;
  onOpenBill: (bill: Expense) => void;
}) {
  const { ui, palette } = useUI(),
    { group, plan, index, people, history } = value;
  const boundary = useRowBoundary();
  const own = people.find((person) => person.id === selfId)!,
    chosen = plan[index],
    sender = nameFor(group, selfId, chosen.sender),
    recipient = nameFor(group, selfId, chosen.recipient),
    direct = people.length === 2;
  const summary = (
    <View style={{ gap: 6, paddingBottom: 12 }}>
      <Text style={ui.body}>
        {direct || group.simplify_debts === false
          ? sender === 'You'
            ? `You owe ${recipient}`
            : `${sender} owes you`
          : sender === 'You'
            ? `You should pay ${recipient}`
            : `${sender} should pay you`}
      </Text>
      <Text
        style={[
          ui.numeric,
          { flexShrink: 1, color: balanceColor(chosen.recipient === selfId ? chosen.amount : -BigInt(chosen.amount), palette) },
        ]}
      >
        {formatMoney(chosen.amount)}
      </Text>
      <Text style={ui.caption}>{group.name}</Text>
      {value.pending && <Text style={ui.caption}>Includes changes waiting to sync.</Text>}
    </View>
  );
  if (group.simplify_debts === false)
    return (
      <>
        {summary}
        <SimplifyNote>Simplify debts is off. Bills and payments are combined between the same two people.</SimplifyNote>
        <SectionHeading parentGap={12}>What makes up this amount</SectionHeading>
        <Card flush>
          {value.directItems.map((row) => {
            const bill = row.id.startsWith('bill:') ? group.expenses.find((bill) => `bill:${bill.id}` === row.id) : undefined;
            const debtor = BigInt(row.amount) < 0n ? chosen.recipient : chosen.sender,
              creditor = debtor === chosen.sender ? chosen.recipient : chosen.sender;
            const from = nameFor(group, selfId, debtor),
              to = creditor === selfId ? 'you' : nameFor(group, selfId, creditor);
            return (
              <InlineDetails
                key={row.id}
                title={row.title}
                icon={
                  bill
                    ? categoryIcon(expenseCategory({ ...bill, groupId: group.id, title: bill.description }, categoryIcons))
                    : row.id.startsWith('payment:')
                      ? 'payment'
                      : 'history'
                }
                amount={row.amount}
                amountEffect={(BigInt(row.amount) * (chosen.recipient === selfId ? 1n : -1n)).toString()}
                onOpenBill={bill ? () => onOpenBill(bill) : undefined}
              >
                {bill && (
                  <Text style={ui.caption}>
                    {Object.entries(bill.paid)
                      .filter(([, amount]) => BigInt(amount) > 0n)
                      .map(([id, amount]) => `${nameFor(group, selfId, id)} paid ${formatMoney(amount)}`)
                      .join(', ')}
                  </Text>
                )}
                {bill && (
                  <Text style={ui.caption}>
                    {debtor === selfId ? 'Your share' : `${from}'s share`}: {formatMoney(bill.shares[debtor] ?? '0')}
                  </Text>
                )}
                {(!bill || BigInt(bill.shares[debtor] ?? '0') !== BigInt(absolute(row.amount))) && (
                  <Text style={ui.caption}>
                    {bill
                      ? `${from} ${debtor === selfId ? 'owe' : 'owes'} ${to} ${formatMoney(absolute(row.amount))} for this bill`
                      : `${BigInt(row.amount) < 0n ? 'Reduces this payment by' : 'Adds to this payment:'} ${formatMoney(absolute(row.amount))}`}
                  </Text>
                )}
              </InlineDetails>
            );
          })}
        </Card>
        <Text style={ui.caption}>
          Positive amounts add to this payment. Negative amounts reduce it. Each bill keeps its original shares.
        </Text>
      </>
    );
  if (!direct) {
    const after = (BigInt(own.balance) + (chosen.sender === selfId ? 1n : -1n) * BigInt(chosen.amount)).toString();
    const totals = [
      { label: 'You paid for bills', amount: own.paid },
      { label: 'Your share of bills', amount: (-BigInt(own.share)).toString() },
      { label: 'Payments you sent', amount: own.sent },
      { label: 'Payments you received', amount: (-BigInt(own.received)).toString() },
      { label: 'Agreed starting balance', amount: own.opening },
    ].filter((row) => BigInt(row.amount) !== 0n);
    return (
      <>
        {summary}
        <SimplifyNote>Simplify combines group debts into fewer payments. Your shares don't change.</SimplifyNote>
        <Text style={ui.body}>
          {after === '0'
            ? 'This payment would settle your group balance.'
            : `After this payment, you would still ${BigInt(after) > 0n ? 'be owed' : 'owe'} ${formatMoney(absolute(after))}.`}
        </Text>
        <InlineDetails title="How your balance adds up" icon="info">
          {totals.map((row) => (
            <View key={row.label} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
              <Text style={[ui.caption, { flex: 1 }]}>{row.label}</Text>
              <Text style={[ui.body, { color: balanceColor(row.amount, palette), fontVariant: ['tabular-nums'] }]}>
                {BigInt(row.amount) < 0n ? '−' : '+'}
                {formatMoney(absolute(row.amount))}
              </Text>
            </View>
          ))}
          <View style={[{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingTop: 8 }, boundary]}>
            <Text style={[ui.body, { flex: 1 }]}>{BigInt(own.balance) > 0n ? 'You are owed' : 'You owe'}</Text>
            <Text style={[ui.body, { color: balanceColor(own.balance, palette), fontVariant: ['tabular-nums'] }]}>
              {formatMoney(absolute(own.balance))}
            </Text>
          </View>
        </InlineDetails>
        <InlineDetails title={`Bills and payments (${history.entries.length})`} icon="history">
          <Text style={ui.caption}>Each amount changes your total group balance.</Text>
          <HistoryRecords rows={history.entries} group={group} selfId={selfId} onOpenBill={onOpenBill} categoryIcons={categoryIcons} />
        </InlineDetails>
        {!!history.excluded.length && (
          <InlineDetails title={`${history.excluded.length} reversed record${history.excluded.length === 1 ? '' : 's'}`} icon="refresh">
            <HistoryRecords rows={history.excluded} group={group} selfId={selfId} onOpenBill={onOpenBill} categoryIcons={categoryIcons} />
          </InlineDetails>
        )}
        <InlineDetails title="Group payment plan" icon="simplify">
          {people.map((person) => (
            <Text key={person.id} style={ui.body}>
              {netText(person.name, person.balance)}
            </Text>
          ))}
          <SectionHeading parentGap={12}>Suggested payments</SectionHeading>
          {plan.map((row, step) => (
            <Text key={`${row.sender}:${row.recipient}`} style={ui.body}>
              {nameFor(group, selfId, row.sender)} to {nameFor(group, selfId, row.recipient)} · {formatMoney(row.amount)}
              {step === index ? ' · This payment' : ''}
            </Text>
          ))}
        </InlineDetails>
      </>
    );
  }
  const bill = history.single;
  const otherId = direct ? group.participants.find((person) => person.id !== selfId)!.id : '';
  const share =
    bill && BigInt(bill.paid[selfId] ?? '0') === 0n
      ? { label: 'Your share', amount: bill.shares[selfId] ?? '0' }
      : bill && bill.paid[selfId] === bill.total
        ? { label: `${nameFor(group, selfId, otherId)}'s share`, amount: bill.shares[otherId] ?? '0' }
        : { label: 'Effect on your balance', amount: absolute(own.balance) };
  return (
    <>
      {summary}
      <Text style={ui.body}>
        {bill
          ? `${BigInt(bill.paid[selfId] ?? '0') === 0n ? 'Your share of' : 'From'} ${bill.description}.`
          : 'Your balance combines bills and recorded payments.'}
        {history.settledDate ? ` Your earlier balance was settled on ${dateText(history.settledDate)}.` : ''}
      </Text>
      {bill ? (
        <View style={{ gap: 12, marginVertical: 12 }}>
          <SectionHeading parentGap={12}>What makes up {formatMoney(absolute(own.balance))}</SectionHeading>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconBadge name={categoryIcon(expenseCategory({ ...bill, groupId: group.id, title: bill.description }, categoryIcons))} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={1} ellipsizeMode="tail" style={ui.body}>{bill.description}</Text>
              <Text style={ui.caption}>{dateText(bill.date)}</Text>
            </View>
            <Text style={ui.body}>{formatMoney(bill.total)}</Text>
          </View>
          <Text style={ui.caption}>
            {Object.entries(bill.paid)
              .filter(([, amount]) => BigInt(amount) > 0n)
              .map(([id, amount]) => `${nameFor(group, selfId, id)} paid ${formatMoney(amount)}`)
              .join(', ')}
          </Text>
          {BigInt(bill.paid[selfId] ?? '0') > 0n && bill.paid[selfId] !== bill.total && (
            <Text style={ui.caption}>Your share {formatMoney(bill.shares[selfId] ?? '0')}.</Text>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <Text style={ui.body}>{share.label}</Text>
            <Text style={ui.body}>{formatMoney(share.amount)}</Text>
          </View>
          {bill.split.mode === 'equal' && bill.split.values[selfId] === '1' && bill.split.values[otherId] === '1' && (
            <Text style={ui.caption}>Split equally between you and {nameFor(group, selfId, otherId)}.</Text>
          )}
          {history.settledDate && <Text style={ui.caption}>No amount carried over from earlier bills.</Text>}
          <Button
            title="Open bill"
            icon="bill"
            kind="tonal"
            accessibilityLabel={`Open bill: ${bill.description}`}
            onPress={() => onOpenBill(bill)}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      ) : (
        <View style={{ gap: 12, marginVertical: 12 }}>
          <SectionHeading parentGap={12}>Recent changes to your balance</SectionHeading>
          {history.recent.slice(-3).map((row) => (
            <RecordRow
              key={row.key}
              row={row}
              group={group}
              selfId={selfId}
              current={row.key === history.entries.at(-1)?.key}
              onOpenBill={onOpenBill}
            />
          ))}
          {history.recent.length > 3 && (
            <Text style={ui.caption}>
              {history.recent.length === 1 ? 'The change is in the running balance below.' :
                `All ${history.recent.length} changes are in the running balance below.`}
            </Text>
          )}
          {!history.recent.length && <Text style={ui.body}>{netText('You', own.opening)} from the agreed starting balance.</Text>}
        </View>
      )}
      <InlineDetails title="Show running balance" expandedTitle="Hide running balance">
        <Text style={ui.caption}>
          {history.ordered
            ? 'Based on current bills and recorded payment dates. Balances are shown after each date.'
            : 'Some records have no date or predate the agreed starting balance. ' +
              'Their effects are shown below; a chronological running balance is unavailable.'}
        </Text>
        {group.opening_balance?.accepted && (
          <>
            <SectionHeading parentGap={12}>Agreed starting balance</SectionHeading>
            <Text style={ui.body}>{balanceText(group, selfId, history.opening, true)}</Text>
            <Text style={ui.caption}>
              {dateText(group.opening_balance.cutoff)} · {group.opening_balance.source}
            </Text>
          </>
        )}
        <HistoryRecords rows={history.entries} group={group} selfId={selfId} onOpenBill={onOpenBill} categoryIcons={categoryIcons} />
        {group.opening_balance && !group.opening_balance.accepted && (
          <Text style={ui.caption}>The proposed starting balance is waiting for agreement and is not included.</Text>
        )}
      </InlineDetails>
      {!!history.excluded.length && (
        <InlineDetails
          title={`${history.excluded.length} reversed record${history.excluded.length === 1 ? '' : 's'} excluded`}
          icon="refresh"
        >
          <HistoryRecords rows={history.excluded} group={group} selfId={selfId} onOpenBill={onOpenBill} categoryIcons={categoryIcons} />
        </InlineDetails>
      )}
    </>
  );
}

function SimplifyNote({ children }: { children: string }) {
  const { ui } = useUI();
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Icon name="simplify" size={20} />
      <Text style={[ui.caption, { flex: 1 }]}>{children}</Text>
    </View>
  );
}
