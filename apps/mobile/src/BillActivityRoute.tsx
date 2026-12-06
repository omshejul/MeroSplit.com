import React from 'react';
import { formatMoney } from './accounting';
import BillChatScreen from './BillChatScreen';
import ExpenseVersionHistory from './ExpenseVersionHistory';
import type { Expense, Group, Session } from './types';

export default function BillActivityRoute({
  screen,
  session,
  owner,
  group,
  expense,
  activityEditId,
  active,
  online,
  onOpenBill,
  onRead,
  onInvalidated,
}: {
  screen: 'billChat' | 'expenseVersions';
  session: Session;
  owner: string;
  group: Group;
  expense: Expense;
  activityEditId?: string;
  active: boolean;
  online: boolean;
  onOpenBill: () => void;
  onRead: () => void;
  onInvalidated: () => void;
}) {
  if (screen === 'billChat') {
    return (
      <BillChatScreen
        key={`${owner}|${group.id}|${expense.id}`}
        session={session}
        groupId={group.id}
        expenseId={expense.id}
        billTitle={expense.description}
        billAmount={formatMoney(expense.total)}
        onOpenBill={onOpenBill}
        active={active}
        online={online}
        onRead={onRead}
      />
    );
  }
  return (
    <ExpenseVersionHistory
      key={`${owner}|${session.token}|${expense.id}`}
      session={session}
      groupId={group.id}
      expenseId={expense.id}
      groupVersion={group.version}
      activityEditId={activityEditId}
      title={expense.description}
      onInvalidated={onInvalidated}
      active={active}
      online={online}
    />
  );
}
