import { readDraft, saveDraft } from './storage.ts';
import { readExpenseDefaults } from './expenseDefaults.ts';
import type { Database } from './storage.ts';
import type { ExpenseFormDraft } from './ExpenseForm';

// A bill draft only protects against the app being killed mid-form, so it lapses after a day.
export const EXPENSE_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
type StoredDraft = ExpenseFormDraft & { savedAt?: number };

export function expenseDraftStore(owner: string, groupId: string, expenseId: string | null, writes: { current: Promise<void> }, database: () => Promise<Database>,
  onExpired?: (draft: ExpenseFormDraft) => Promise<void>, now: () => number = Date.now) {
  const key = expenseId ? `expense-edit:${groupId}:${expenseId}` : groupId;
  let revision = 0;
  return {
    async readDefaults() {
      await writes.current;
      return readExpenseDefaults(await database(), owner, groupId);
    },
    async read(): Promise<ExpenseFormDraft | null> {
      const current = revision;
      await writes.current;
      const db = await database();
      const saved = await readDraft<StoredDraft>(db, owner, key);
      if (current !== revision || !saved) return null;
      if (saved.schemaVersion !== 1 || saved.groupId !== groupId || saved.expenseId !== expenseId ||
          typeof saved.id !== 'string' || !saved.id || typeof saved.expenseVersion !== 'number' ||
          !['description', 'amount', 'date', 'notes'].every(field => typeof saved[field as keyof ExpenseFormDraft] === 'string') ||
          saved.time != null && (typeof saved.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(saved.time)) ||
          !['equal', 'exact', 'percent', 'shares', 'adjustment'].includes(saved.mode) ||
          saved.startNew !== undefined && typeof saved.startNew !== 'boolean' ||
          saved.multiplePayers !== undefined && typeof saved.multiplePayers !== 'boolean' ||
          saved.equalDefaultPayers !== undefined && typeof saved.equalDefaultPayers !== 'boolean' ||
          ![saved.payerIds, saved.participantIds].every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string')) ||
          ![saved.payerAmounts, saved.splitValues].every(values => values && typeof values === 'object' && !Array.isArray(values) && Object.values(values).every(value => typeof value === 'string')) ||
          saved.attachment && (saved.attachment.path !== `/groups/${groupId}/expenses/${saved.id}/attachments` || typeof saved.attachment.file?.uri !== 'string')) {
        throw new Error('Could not restore this saved bill. Your draft is still on this device.');
      }
      const { savedAt, ...draft } = saved;
      if (typeof savedAt !== 'number' || now() - savedAt > EXPENSE_DRAFT_TTL_MS) {
        if (current !== revision) return null;
        await saveDraft(db, owner, key, null);
        await onExpired?.(draft).catch(() => {});
        return null;
      }
      return draft;
    },
    write(draft: ExpenseFormDraft | null): Promise<void> {
      const current = ++revision, snapshot = draft ? { ...JSON.parse(JSON.stringify(draft)) as ExpenseFormDraft, savedAt: now() } : null;
      // Serialise account transitions and discard behind earlier writes. Only the latest revision may persist.
      const pending = writes.current.catch(() => {}).then(async () => {
        const db = await database();
        if (current === revision) await saveDraft(db, owner, key, snapshot);
      });
      writes.current = pending;
      return pending;
    },
  };
}
