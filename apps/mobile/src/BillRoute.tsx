import React from 'react';
import BillAttachments from './BillAttachments';
import { BillChatEntry } from './BillChatEntry';
import BillDetail from './BillDetail';
import BillForm from './BillForm';
import LoadingSpinner from './LoadingSpinner';
import { ErrorText } from './ui';
import type { ExpenseIcons } from './categoryIcons';
import type { QuickSplitDraftContext } from './expenseDraft';
import type { QuickSplitDraft } from './billTargets';
import type { PendingMediaUpload } from './media';
import type { RouteParams, Screen } from './routes';
import type { CachedGroup, Command, Expense, Group, Session } from './types';
import type { NoticeVisibility } from './useExpenseNotices';
import type { BillHistoryCue } from './BillHistoryButton';

type Props = {
  screen: 'expense' | 'expenseDetail';
  owner: string;
  groupId: string | null;
  expenseId: string | null;
  selected: CachedGroup | null;
  preview: Group | null;
  expense?: Expense;
  reviewInput?: Expense;
  localSplitId: string | null;
  split: { context: QuickSplitDraftContext | null; failed?: boolean } | null;
  fromAddBill?: boolean;
  initialParticipantIds?: string[];
  focused: boolean;
  active: boolean;
  busy: boolean;
  selfId: string;
  pending: Command[];
  session: Session | null;
  writes: { current: Promise<void> };
  categoryIcons: ExpenseIcons;
  historyCue?: BillHistoryCue;
  noticeVisibility?: NoticeVisibility;
  navigate: (screen: Screen, params?: RouteParams) => void;
  onHistory: () => void;
  onEdit: (expense: Expense) => void;
  onReverse: (expense: Expense) => void;
  onAttachmentBusy: (busy: boolean) => void;
  onAttachmentChanged: () => Promise<void>;
  saveExpense: (expense: Expense, file?: PendingMediaUpload, queued?: () => void) => Promise<void>;
  saveQuickSplit: (
    draft: QuickSplitDraft,
    expense: Expense,
    file: PendingMediaUpload | undefined,
    queued: () => void,
    startNew?: boolean,
  ) => Promise<void>;
  clearQuickSplitDraft: (id: string) => void;
  billQueued: () => void;
};

export default function BillRoute({
  screen,
  owner,
  groupId,
  expenseId,
  selected,
  preview,
  expense,
  reviewInput,
  localSplitId,
  split,
  fromAddBill,
  initialParticipantIds,
  focused,
  active,
  busy,
  selfId,
  pending,
  session,
  writes,
  categoryIcons,
  historyCue,
  noticeVisibility,
  navigate,
  onHistory,
  onEdit,
  onReverse,
  onAttachmentBusy,
  onAttachmentChanged,
  saveExpense,
  saveQuickSplit,
  clearQuickSplitDraft,
  billQueued,
}: Props) {
  const splitDraft = split?.context ?? null;
  const group = selected?.group;
  const accepted =
    group &&
    expense &&
    (group.expenses.some((value) => value.id === expense.id) || group.focused_expense?.id === expense.id);
  const existingBillAttachments =
    expense && group && accepted && !expense.deleted ? (
      <BillAttachments
        key={`${owner}|${groupId}|${expense.id}`}
        session={session}
        groupId={group.id}
        expenseId={expense.id}
        billTitle={expense.description}
        revision={group.version}
        readOnly={group.archived || !!pending.length}
        busy={busy}
        onBusyChange={onAttachmentBusy}
        onChanged={onAttachmentChanged}
      />
    ) : undefined;
  if (screen === 'expenseDetail') {
    if (!group || !expense) return null;
    return (
      <BillDetail
        onShowInGroup={() => navigate('group', { groupId, revealRecord: `bill:${expense.id}` })}
        onIconPress={() => navigate('expenseIcon', { groupId, expenseId: expense.id })}
        categoryIcons={categoryIcons}
        historyCue={historyCue}
        onHistory={onHistory}
        noticeVisibility={noticeVisibility}
        selfId={selfId}
        expense={expense}
        group={preview ?? group}
        busy={busy}
        pending={pending.some((row) => row.body.id === expense.id)}
        canEdit={
          !group.archived &&
          !pending.some((row) => row.body.id === expense.id && (row.attempted || row.state !== 'pending'))
        }
        onEdit={() => onEdit(expense)}
        onReverse={() => onReverse(expense)}
        attachments={existingBillAttachments}
        chat={
          session && accepted ? (
            <BillChatEntry
              key={`${owner}|${expense.id}`}
              session={session}
              groupId={group.id}
              expenseId={expense.id}
              active={active}
              disabled={busy}
              onOpen={() => navigate('billChat')}
            />
          ) : undefined
        }
      />
    );
  }
  return (
    <>
      {group && (!expenseId || expense || reviewInput) && (
        <BillForm
          key={`${owner}|${groupId}|${expenseId ?? 'new'}`}
          group={preview ?? group}
          expense={reviewInput ?? expense}
          existingAttachments={expense?.id === (reviewInput ?? expense)?.id ? existingBillAttachments : undefined}
          selfId={selfId}
          initialParticipantIds={Array.isArray(initialParticipantIds) ? initialParticipantIds : undefined}
          busy={busy}
          autoFocusAmount={focused && !expenseId && !reviewInput}
          owner={owner}
          writes={writes}
          onSave={(value, attachment, onQueued) =>
            saveExpense(value, attachment, () => {
              onQueued?.();
              billQueued();
            })
          }
        />
      )}
      {splitDraft && (
        <BillForm
          key={`${owner}|${splitDraft.group.id}`}
          group={splitDraft.group}
          quickSplit
          autoFocusAmount={focused}
          reusableSplit={splitDraft.reusable}
          selfId={splitDraft.selfId}
          busy={busy}
          owner={owner}
          writes={writes}
          quickSplitContext={splitDraft}
          onDiscard={() => clearQuickSplitDraft(splitDraft.group.id)}
          onSave={(value, attachment, onQueued, startNew) =>
            saveQuickSplit(
              splitDraft,
              value,
              attachment,
              () => {
                onQueued?.();
                billQueued();
              },
              startNew,
            )
          }
        />
      )}
      {localSplitId && !split && <LoadingSpinner visible label="Opening saved bill" />}
      {split?.failed && <ErrorText live>Could not restore this saved quick split.</ErrorText>}
      {(localSplitId ? split && !splitDraft && !split.failed : fromAddBill && !selected) && (
        <ErrorText live>This group or person is unavailable. Go back to choose another.</ErrorText>
      )}
    </>
  );
}
