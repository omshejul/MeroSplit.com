import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import BillHistoryButton, { type BillHistoryCue } from './BillHistoryButton';
import BillPeople from './BillPeople';
import MarkdownNotes from './MarkdownNotes';
import { PersonAmountRow } from './PersonRow';
import RecordSummary, { RecordAttribution } from './RecordSummary';
import { NoticeBanner } from './UIStates';
import { expenseBalanceChange } from './accounting';
import { expenseCategory, type ExpenseIcons } from './categoryIcons';
import { billImpact, displayDate } from './recordDisplay';
import type { Expense, Group } from './types';
import { balanceColor, Button, useUI } from './ui';
import { VisibleExpense, type NoticeVisibility } from './useExpenseNotices';

export default function BillDetail({
  onShowInGroup,
  categoryIcons = {},
  noticeVisibility,
  expense,
  group,
  selfId,
  busy,
  canEdit,
  pending = false,
  onEdit,
  onReverse,
  onHistory,
  historyCue,
  attachments,
  chat,
  onIconPress,
}: {
  onShowInGroup?: () => void;
  onIconPress?: () => void;
  categoryIcons?: ExpenseIcons;
  noticeVisibility?: NoticeVisibility;
  header?: React.ReactNode;
  expense: Expense;
  group: Group;
  selfId: string;
  busy: boolean;
  canEdit: boolean;
  pending?: boolean;
  onEdit: () => void;
  onReverse: () => void;
  onHistory?: () => void;
  historyCue?: BillHistoryCue;
  attachments?: React.ReactNode;
  chat?: React.ReactNode;
}) {
  const { palette: colors, ui } = useUI();
  const hasCategory = !!expense.category && !['general', 'other'].includes(expense.category);
  const change = expenseBalanceChange(expense, selfId);
  const payers = group.participants.filter((person) => BigInt(expense.paid[person.id] ?? '0') > 0n);
  const sharing = group.participants.filter((person) => Object.hasOwn(expense.split.values, person.id));
  const peopleLabel = (people: Group['participants']) =>
    people.length === 1 ? people[0].name : `${people.length} people`;
  return (
    <View role="region" accessibilityLabel={group.name} style={{ gap: 10 }}>
      <VisibleExpense
        groupId={group.id}
        expense={expense}
        visibility={
          (group.expenses.find((value) => value.id === expense.id) ?? group.focused_expense) === expense
            ? noticeVisibility
            : undefined
        }
      >
        <RecordSummary
          trailing={attachments}
          key={expense.id}
          onIconPress={onIconPress}
          iconDisabled={busy || !canEdit || !!expense.deleted}
          categoryText={hasCategory}
          category={
            expense.deleted
              ? null
              : (expenseCategory({ ...expense, groupId: group.id, title: expense.description }, categoryIcons) ?? null)
          }
          reversed={!!expense.deleted}
          title={expense.description}
          amount={expense.total}
        >
          <Text style={[ui.body, { color: balanceColor(change, colors) }]}>{billImpact(change)}</Text>
          <Text style={ui.caption}>
            {group.name} · {displayDate(expense.date)}
            {expense.time ? ` · ${expense.time}` : ''}
            {onShowInGroup && (
              <>
                {' '}
                ·{' '}
                <Text
                  accessibilityRole="link"
                  onPress={onShowInGroup}
                  style={{ color: colors.accent, textDecorationLine: 'underline' }}
                >
                  Show in group
                </Text>
              </>
            )}
          </Text>
          {pending ? (
            <Text style={ui.caption}>Saved on device. Pending sync.</Text>
          ) : (
            <RecordAttribution action="Added" name={expense.added_by} />
          )}
          {expense.deleted && <RecordAttribution action="Reversed" name={expense.reversal?.actor_name} />}
        </RecordSummary>
      </VisibleExpense>
      {expense.deleted ? (
        <NoticeBanner>Bill record reversed. The original and its reversal are kept in history.</NoticeBanner>
      ) : (
        <Button title="Edit bill" icon="bill" kind="primary" disabled={busy || !canEdit} onPress={onEdit} />
      )}
      {chat}
      <BillPeople icon="pay" title="Who paid?" summary={peopleLabel(payers)} inline={false} disabled={busy}>
        {payers.map((person) => (
          <PersonAmountRow
            key={person.id}
            name={person.name}
            photo={person.profile_photo}
            amount={expense.paid[person.id] ?? '0'}
          />
        ))}
      </BillPeople>
      <BillPeople icon="people" title="Split between" summary={peopleLabel(sharing)} inline={false} disabled={busy}>
        {sharing.length > 1 && (
          <Text style={ui.caption}>
            {expense.split.mode === 'equal'
              ? 'Shared equally'
              : expense.split.mode === 'exact'
                ? 'Exact amounts'
                : expense.split.mode === 'percent'
                  ? 'By percentage'
                  : expense.split.mode === 'adjustment'
                    ? 'By adjustment'
                    : 'By shares'}
          </Text>
        )}
        {sharing.map((person) => (
          <PersonAmountRow
            key={person.id}
            name={person.name}
            photo={person.profile_photo}
            amount={expense.shares[person.id] ?? '0'}
          />
        ))}
      </BillPeople>
      {!!expense.notes && (
        <View style={{ gap: 10, paddingVertical: 4 }}>
          <MarkdownNotes source={expense.notes} />
        </View>
      )}
      {onHistory && <BillHistoryButton disabled={busy || pending} onPress={onHistory} cue={historyCue} />}
      {!expense.deleted && (
        <Button title="Reverse record" kind="destructive" disabled={busy || !canEdit || pending} onPress={onReverse} />
      )}
      {!canEdit && (
        <Text style={ui.caption}>
          {group.archived
            ? 'Reopen this group in settings before changing a bill.'
            : 'Send or discard saved changes before changing this bill.'}
        </Text>
      )}
    </View>
  );
}
