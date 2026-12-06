import { shortPersonName } from './billTargets';
import * as Crypto from 'expo-crypto';
import { formatMoney, integer, rupeesToPaise, type Split } from './accounting';
import { defaultExpenseChoices, type ExpenseDefaults } from './expenseDefaults';
import type { QuickSplitDraftContext } from './expenseDraft';
import type { PendingMediaUpload } from './media';
import type { Expense, Group } from './types';
export type BillFormDraft = {
  schemaVersion: 1;
  groupId: string;
  expenseId: string | null;
  id: string;
  expenseVersion: number;
  description: string;
  amount: string;
  date: string;
  time?: string | null;
  notes: string;
  payerIds: string[];
  payerAmounts: Record<string, string>;
  multiplePayers?: boolean;
  equalDefaultPayers?: boolean;
  mode: Split['mode'];
  attachment?: PendingMediaUpload;
  startNew?: boolean;
  participantIds: string[];
  splitValues: Record<string, string>;
};
export type BillFormProps = {
  group: Group;
  expense?: Expense;
  selfId: string;
  busy: boolean;
  autoFocusAmount?: boolean;
  quickSplit?: boolean;
  reusableSplit?: boolean;
  owner: string;
  writes: { current: Promise<void> };
  quickSplitContext?: QuickSplitDraftContext;
  initialParticipantIds?: string[];
  onDiscard?: () => void;
  onSave: (expense: Expense, attachment?: PendingMediaUpload, onQueued?: () => void, startNew?: boolean) => Promise<void>;
};

export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
export const rupees = (value: string) => {
  const signed = integer(value, true),
    amount = signed < 0n ? -signed : signed;
  return `${signed < 0n ? '-' : ''}${amount / 100n}.${(amount % 100n).toString().padStart(2, '0')}`;
};
export const paise = (value: string) => (['0', '0.0', '0.00'].includes(value) ? '0' : rupeesToPaise(value));
export const descriptionError = 'Enter a description of up to 200 characters.';

export const usesPayerAmounts = (draft: BillFormDraft) => draft.multiplePayers === true || draft.payerIds.length > 1;
export function payerDifference(draft: BillFormDraft): bigint | null {
  if (!usesPayerAmounts(draft)) return null;
  try {
    return integer(rupeesToPaise(draft.amount)) - draft.payerIds.reduce((sum, id) => sum + integer(paise(draft.payerAmounts[id] || '0')), 0n);
  } catch {
    return null;
  }
}

export function payerAdjustment(draft: BillFormDraft, id: string): Partial<BillFormDraft> | null {
  const difference = payerDifference(draft);
  if (difference === null || difference === 0n || !draft.payerIds.includes(id)) return null;
  const amount = integer(paise(draft.payerAmounts[id] || '0')) + difference;
  return amount >= 0n ? { payerAmounts: { ...draft.payerAmounts, [id]: rupees(amount.toString()) } } : null;
}

export function startingDraft(
  group: Group,
  expense: Expense | undefined,
  selfId: string,
  defaults?: ExpenseDefaults | null,
  initialParticipantIds?: string[],
): BillFormDraft {
  const ids = group.participants.map((person) => person.id);
  const choices = defaultExpenseChoices(group, selfId, defaults, initialParticipantIds);
  return {
    schemaVersion: 1,
    groupId: group.id,
    expenseId: expense?.id ?? null,
    id: expense?.id ?? Crypto.randomUUID(),
    expenseVersion: expense?.version ?? 0,
    description: expense?.description ?? '',
    amount: expense ? rupees(expense.total) : '',
    date: expense?.date ?? today(),
    time: expense ? expense.time : null,
    notes: expense?.notes ?? '',
    payerIds: expense ? ids.filter((id) => integer(expense.paid[id] ?? '0') > 0n) : choices.payerIds,
    payerAmounts: expense ? Object.fromEntries(ids.map((id) => [id, rupees(expense.paid[id] ?? '0')])) : {},
    ...(!expense && choices.payerIds.length > 1 ? { multiplePayers: true, equalDefaultPayers: true } : {}),
    mode: expense?.split.mode ?? choices.mode,
    participantIds: expense ? Object.keys(expense.split.values) : choices.participantIds,
    splitValues: expense
      ? Object.fromEntries(
          Object.entries(expense.split.values).map(([id, value]) => [
            id,
            expense.split.mode === 'exact' || expense.split.mode === 'adjustment' ? rupees(value) : value,
          ]),
        )
      : choices.splitValues,
  };
}

export type BillSelectionProps = {
  participants: Group['participants'];
  draft: BillFormDraft;
  disabled: boolean;
  preserveRemoved: boolean;
  label: (id: string) => string;
  onChange: (patch: Partial<BillFormDraft>) => void;
  status: string;
};
export const splitModes = {
  equal: 'Equally',
  exact: 'Exact amounts',
  percent: 'Percentages',
  shares: 'Shares',
  adjustment: 'By adjustment',
} as const;

export function summarizeBillDraft(draft: BillFormDraft, group: Group, label: (id: string) => string, selfId: string, quickSplit: boolean) {
  const people = draft.participantIds.map((id) => (quickSplit ? (id === selfId ? 'You' : shortPersonName(label(id))) : label(id)));
  const everyone =
    people.length === group.participants.filter((person) => !person.removed).length &&
    !draft.participantIds.some((id) => group.participants.find((person) => person.id === id)?.removed);
  const between = people.length
    ? `${quickSplit ? people.join(', ') : everyone ? 'Everyone' : `${people.length} people`} · ${splitModes[draft.mode].toLowerCase()}`
    : 'Choose people';
  let splitStatus = '',
    payerStatus = '';
  try {
    if (draft.mode === 'exact' || draft.mode === 'percent') {
      const sum = draft.participantIds.reduce((value, id) => value + integer(paise(draft.splitValues[id] || '0')), 0n);
      const target = draft.mode === 'percent' ? 10_000n : integer(rupeesToPaise(draft.amount));
      const difference = target - sum,
        absolute = (difference < 0n ? -difference : difference).toString();
      const display = draft.mode === 'percent' ? `${rupees(absolute)}%` : formatMoney(absolute);
      splitStatus = difference === 0n ? 'Adds up.' : `${display} ${difference > 0n ? 'left to split' : 'too much'}.`;
    }
  } catch {
    /* The save action keeps the existing accounting validation authoritative. */
  }
  const difference = payerDifference(draft);
  if (difference !== null)
    payerStatus =
      difference === 0n
        ? 'Adds up to the bill.'
        : `${formatMoney((difference < 0n ? -difference : difference).toString())} ${difference > 0n ? 'still to add' : 'too much'}.`;
  let formattedTotal: string | undefined;
  try {
    formattedTotal = formatMoney(rupeesToPaise(draft.amount));
  } catch {
    /* Keep incomplete input editable. */
  }
  return { between, splitStatus, payerStatus, formattedTotal };
}
