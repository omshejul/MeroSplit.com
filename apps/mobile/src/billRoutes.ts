import type { Dispatch, SetStateAction } from 'react';
import { expensePayload, request } from './api';
import { quickSplitDraft, reusableQuickSplit, type PersonBillTarget, type QuickSplitDraft } from './billTargets';
import { expenseIconChoices } from './categoryIcons';
import type { QuickSplitDraftContext } from './expenseDraft';
import { retryAccountMediaUploads, type PendingMediaUpload } from './media';
import { getDatabase, isOnline } from './native';
import type { RouteParams, Screen } from './routes';
import type { CachedGroup, Command, Expense, Group, Session } from './types';

export type QuickBillDraft = {
  owner: string;
  groupId: string;
  context: QuickSplitDraftContext | null;
  failed?: boolean;
};
type Navigate = (screen: Screen, params?: RouteParams) => void;

type Dependencies = {
  owner: string;
  groupId: string | null;
  session: Session | null;
  selected: CachedGroup | null;
  groups: CachedGroup[];
  myName: string;
  draftWrites: { current: Promise<void> };
  activeSessionRef: { current: Session | null };
  browse: <T>(key: string, action: (current: () => boolean) => Promise<T>) => Promise<T>;
  perform: <T>(action: () => Promise<T>, reportError?: boolean) => Promise<T>;
  command: (method: Command['method'], path: string, body: Record<string, unknown>) => Command;
  queue: (
    command: Command,
    replacing?: string,
    attachment?: PendingMediaUpload,
    onQueued?: () => void,
  ) => Promise<Record<string, unknown>[] | undefined>;
  navigate: Navigate;
  navigation: { complete: Navigate; ref: { getRootState: () => unknown } };
  uuid: () => string;
  setQuickDraft: Dispatch<SetStateAction<QuickBillDraft | null>>;
  setReviewCommand: (command: null) => void;
  setReviewInput: (expense: undefined) => void;
  setSyncProblem: (problem: boolean) => void;
  load: (owner: string) => Promise<void>;
};

export function createBillActions({
  owner,
  groupId,
  session,
  selected,
  groups,
  myName,
  draftWrites,
  activeSessionRef,
  browse,
  perform,
  command,
  queue,
  navigate,
  navigation,
  uuid,
  setQuickDraft,
  setReviewCommand,
  setReviewInput,
  setSyncProblem,
  load,
}: Dependencies) {
  async function openExpense(value?: Expense, target?: CachedGroup, initialParticipantIds?: string[]) {
    const billGroupId = target?.group.id ?? groupId;
    await browse(`edit:${billGroupId}:${value?.id ?? 'new'}`, async (current) => {
      await draftWrites.current;
      if (!current()) return;
      setReviewCommand(null);
      setReviewInput(undefined);
      navigate('expense', {
        groupId: billGroupId,
        expenseId: value?.id ?? null,
        fromAddBill: !!target,
        initialParticipantIds,
      });
    });
  }
  function openQuickSplit(people: PersonBillTarget[]) {
    if (!session || !people.length) return;
    const value = quickSplitDraft(people, session.userId, myName, uuid);
    setQuickDraft({
      owner,
      groupId: value.group.id,
      context: { ...value, reusable: !!reusableQuickSplit(groups, people, session.userId) },
    });
    setReviewCommand(null);
    setReviewInput(undefined);
    navigate('expense', { groupId: value.group.id, expenseId: null, fromAddBill: true });
  }
  async function saveQuickSplit(
    draft: QuickSplitDraft,
    value: Expense,
    attachment: PendingMediaUpload | undefined,
    onQueued: () => void,
    startNew = false,
  ) {
    await perform(async () => {
      if (!session || draft.group.id !== groupId) throw new Error('Open this split again.');
      const active = session;
      await draftWrites.current;
      const pending = command('POST', '/quick-splits/expenses', {
        ...expensePayload(value),
        self_participant_id: draft.selfId,
        people: draft.people,
        start_new: startNew,
      });
      const receipts = await queue(pending, undefined, attachment, onQueued);
      if (activeSessionRef.current?.token !== active.token) return;
      const accepted = receipts?.find((receipt) => receipt.expense_id === value.id);
      if (typeof accepted?.id === 'string') {
        await load(owner).catch(() => setSyncProblem(true));
        navigation.complete('group', { groupId: accepted.id, tab: 'Groups' });
        if (attachment && isOnline()) {
          const waiting = await retryAccountMediaUploads(await getDatabase(), active).catch(() => 1);
          if (waiting) setSyncProblem(true);
        }
      } else navigation.complete('home', { tab: 'Groups' });
      clearQuickSplitDraft(draft.group.id);
    }, false);
  }
  function clearQuickSplitDraft(draftGroupId: string) {
    setQuickDraft((current) =>
      current?.owner === owner && current.groupId === draftGroupId
        ? { owner, groupId: draftGroupId, context: null }
        : current,
    );
  }
  async function changeExpenseIcon(value: Expense, category: string, onQueued: () => void) {
    await perform(async () => {
      if (!selected || selected.group.archived || value.deleted) throw new Error('This bill cannot be changed.');
      if (!expenseIconChoices.some((item) => item.category === category)) throw new Error('Choose an available icon.');
      if (value.category === category && value.category_auto === false) {
        onQueued();
        return;
      }
      await draftWrites.current;
      await queue(
        command(
          'PUT',
          `/groups/${groupId}/expenses/${value.id}`,
          expensePayload({ ...value, category, category_auto: false }, true),
        ),
        undefined,
        undefined,
        onQueued,
      );
    }, false);
  }
  async function reverseExpense(value: Expense) {
    const route = navigation.ref.getRootState();
    if (!selected) return;
    if (selected.group.archived) throw new Error('Reopen this group in settings before making changes.');
    await queue(command('POST', `/groups/${groupId}/expenses/${value.id}/reverse`, { version: value.version }));
    if (navigation.ref.getRootState() === route) navigate('group');
  }
  return { openExpense, openQuickSplit, saveQuickSplit, clearQuickSplitDraft, changeExpenseIcon, reverseExpense };
}

export async function withBill(active: Session, group: Group, id?: string): Promise<Group> {
  if (!id) return group;
  const cached =
    group.expenses.find((value) => value.id === id) ??
    (group.focused_expense?.id === id ? group.focused_expense : undefined);
  if (cached) return group;
  const path = `/groups/${group.id}/expenses/${encodeURIComponent(id)}?version=${group.version}`;
  const detail = await request<Expense & { group_version: number; group_id: string }>(active, path);
  if (detail.group_version !== group.version || detail.group_id !== group.id)
    throw new Error('This bill changed. Refresh the group and try again.');
  return {
    ...group,
    expenses: group.expenses.map((value) => (value.id === id ? detail : value)),
    focused_expense: detail,
  };
}
