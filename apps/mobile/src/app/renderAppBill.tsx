import { type AppRoute, type Screen } from '../routes';
import React from 'react';
import { accountOwner, fetchGroup } from '../api';
import BillRoute from '../BillRoute';
import { type QuickBillDraft } from '../billRoutes';
import type { CachedGroup, Command, Expense, Group } from '../types';
import type { WindowFrame } from '../expenseNotices';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppInteractions } from './useAppInteractions';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppAuthState } from './useAppAuthState';
import type { useAppRequests } from './useAppRequests';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppStorageView } from './useAppStorageView';
import type { ExpenseNotice } from '../expenseNotices';

type Inputs = Pick<ReturnType<typeof useAppAccountState>, 'owner' | 'draftWrites' | 'foreground' | 'scroll' | 'confirm' | 'ownerRef'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'reviewInput' | 'session' | 'expired' | 'navigation'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'categoryIcons'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'saveExpense' | 'saveQuickSplit' | 'clearQuickSplitDraft' | 'openExpense' | 'reverseExpense'>
  & Pick<ReturnType<typeof useAppAuthState>, 'authHeld'>
  & Pick<ReturnType<typeof useAppRequests>, 'open' | 'setSubmission'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & {
  screen: Screen;
  groupId: string | null;
  expenseId: string | null;
  selected: CachedGroup | null;
  preview: Group | null;
  expense: Expense | undefined;
  localSplitId: string | null;
  split: QuickBillDraft | null;
  fromAddBill: boolean | undefined;
  initialParticipantIds: string[] | undefined;
  focused: boolean;
  busy: boolean;
  selfId: string;
  pending: Command[];
  noticeVisibility: { notices: ExpenseNotice[]; enabled: boolean; viewport: WindowFrame | null; scrollEpoch: number; onVisible: (groupId: string,
    expenseId: string, version: number, stillVisible: () => boolean) => void; };
  billQueued: () => void;
  activityEditId: string | undefined;
  route: AppRoute;
};

export function renderAppBill({
  screen, owner, groupId, expenseId, selected, preview, expense, reviewInput, localSplitId, split, fromAddBill, initialParticipantIds, focused,
  busy, selfId, pending, session, categoryIcons, noticeVisibility, navigate, saveExpense, saveQuickSplit, clearQuickSplitDraft, billQueued,
  draftWrites, foreground, authHeld, expired, activityEditId, scroll, navigation, open, openExpense, confirm, reverseExpense, setSubmission, route,
  saveReadGroup, ownerRef, load,
}: Inputs) {
  return ((screen === 'expense' || screen === 'expenseDetail') && <BillRoute
        {...{ screen, owner, groupId, expenseId, selected, preview, expense, reviewInput, localSplitId, split, fromAddBill,
          initialParticipantIds, focused, busy, selfId, pending, session, categoryIcons, noticeVisibility, navigate,
          saveExpense, saveQuickSplit, clearQuickSplitDraft, billQueued }}
        writes={draftWrites} active={focused && foreground && !authHeld && !expired}
        historyCue={activityEditId ? { id: activityEditId, active: focused && foreground && !authHeld && !expired, scroll } : undefined}
        onHistory={() => navigation.complete('expenseVersions', { activityEditId })} onEdit={value => open(() => openExpense(value))}
        onReverse={value => confirm('Reverse bill record?', 'Creates a reversal record and updates balances. The original bill stays in history.',
          () => reverseExpense(value), 'Reverse bill')}
        onAttachmentBusy={value => setSubmission(value, `${route.key}|attachments`)}
        onAttachmentChanged={async () => {
          if (!session || !selected) return;
          const scope = accountOwner(session), updated = await fetchGroup(session, selected.group.id);
          if (await saveReadGroup(session, updated, () => ownerRef.current === scope, false)) await load(scope);
        }} />);
}
