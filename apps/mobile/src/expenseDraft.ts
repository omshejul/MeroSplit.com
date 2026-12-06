import { readDraft, saveDraft } from './storage.ts';
import { readExpenseDefaults } from './expenseDefaults.ts';
import type { QuickSplitDraft } from './billTargets.ts';
import type { Database } from './storage.ts';
import type { BillFormDraft } from './billFormModel';

// A bill draft only protects against the app being killed mid-form, so it lapses after a day.
export const EXPENSE_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export type QuickSplitDraftContext = QuickSplitDraft & { reusable: boolean };
type StoredDraft = BillFormDraft & { savedAt?: number; quickSplitContext?: QuickSplitDraftContext };
type DraftWrites = { current: Promise<void> };
type OnExpired = (draft: BillFormDraft) => Promise<void>;

export function expenseDraftStore(
  owner: string,
  groupId: string,
  expenseId: string | null,
  writes: DraftWrites,
  database: () => Promise<Database>,
  onExpired?: OnExpired,
  now: () => number = Date.now,
  quickSplitContext?: QuickSplitDraftContext,
) {
  const key = expenseId ? `expense-edit:${groupId}:${expenseId}` : groupId;
  let revision = 0;
  async function readStored() {
    const current = revision;
    await writes.current;
    const db = await database();
    const saved = await readDraft<StoredDraft>(db, owner, key);
    if (current !== revision || !saved) return null;
    if (
      saved.schemaVersion !== 1 ||
      saved.groupId !== groupId ||
      saved.expenseId !== expenseId ||
      typeof saved.id !== 'string' ||
      !saved.id ||
      typeof saved.expenseVersion !== 'number' ||
      !['description', 'amount', 'date', 'notes'].every((field) => typeof saved[field as keyof BillFormDraft] === 'string') ||
      (saved.time != null && (typeof saved.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(saved.time))) ||
      !['equal', 'exact', 'percent', 'shares', 'adjustment'].includes(saved.mode) ||
      (saved.startNew !== undefined && typeof saved.startNew !== 'boolean') ||
      (saved.multiplePayers !== undefined && typeof saved.multiplePayers !== 'boolean') ||
      (saved.equalDefaultPayers !== undefined && typeof saved.equalDefaultPayers !== 'boolean') ||
      ![saved.payerIds, saved.participantIds].every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')) ||
      ![saved.payerAmounts, saved.splitValues].every(
        (values) =>
          values && typeof values === 'object' && !Array.isArray(values) && Object.values(values).every((value) => typeof value === 'string'),
      ) ||
      (saved.attachment &&
        (saved.attachment.path !== `/groups/${groupId}/expenses/${saved.id}/attachments` || typeof saved.attachment.file?.uri !== 'string'))
    ) {
      throw new Error('Could not restore this saved bill. Your draft is still on this device.');
    }
    const { savedAt, quickSplitContext, ...draft } = saved;
    if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || now() - savedAt > EXPENSE_DRAFT_TTL_MS) {
      if (current !== revision) return null;
      await saveDraft(db, owner, key, null);
      await onExpired?.(draft).catch(() => {});
      return null;
    }
    return { draft, quickSplitContext };
  }
  return {
    async readDefaults() {
      await writes.current;
      return readExpenseDefaults(await database(), owner, groupId);
    },
    async read() {
      return (await readStored())?.draft ?? null;
    },
    async readQuickSplitContext() {
      return (await readStored())?.quickSplitContext ?? null;
    },
    write(draft: BillFormDraft | null): Promise<void> {
      const current = ++revision;
      const snapshot = draft ? (JSON.parse(JSON.stringify({ ...draft, savedAt: now(), quickSplitContext })) as StoredDraft) : null;
      // Serialise account transitions and discard behind earlier writes. Only the latest revision may persist.
      const pending = writes.current
        .catch(() => {})
        .then(async () => {
          const db = await database();
          if (current === revision) await saveDraft(db, owner, key, snapshot);
        });
      writes.current = pending;
      return pending;
    },
  };
}

// Native cold launch resumes the last edited quick split. Web restores the
// draft identified by the browser's expense route.
export async function readQuickSplitDraft(
  owner: string,
  groupId: string | null,
  writes: DraftWrites,
  database: () => Promise<Database>,
  onExpired?: OnExpired,
): Promise<QuickSplitDraftContext | null> {
  if (!groupId) {
    await writes.current;
    const db = await database();
    const row = await db.getFirstAsync<{ group_id: string }>(
      `
      SELECT group_id FROM drafts WHERE owner=? AND group_id LIKE 'quick-%'
      AND json_type(body,'$.quickSplitContext')='object'
      ORDER BY json_extract(body,'$.savedAt') DESC LIMIT 1`,
      owner,
    );
    if (!row) return null;
    groupId = row.group_id;
  }
  const context = await expenseDraftStore(owner, groupId, null, writes, database, onExpired).readQuickSplitContext();
  if (
    context &&
    (context.group?.id !== groupId ||
      !Array.isArray(context.group.participants) ||
      !context.group.participants.some((person) => person?.id === context.selfId) ||
      !Array.isArray(context.people))
  ) {
    throw new Error('Could not restore this saved bill. Your draft is still on this device.');
  }
  return context;
}
