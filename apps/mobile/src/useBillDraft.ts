import { useContext, useEffect, useRef, useState } from 'react';
import { adjustmentToPaise, integer, rupeesToPaise, validateExpense, type Split } from './accounting';
import { descriptionError, paise, payerAdjustment, startingDraft, summarizeBillDraft, usesPayerAmounts } from './billFormModel';
import type { BillFormDraft, BillFormProps } from './billFormModel';
import { expenseDraftStore } from './expenseDraft';
import { defaultPayerAmounts } from './expenseDefaults';
import { useLoading } from './LoadingOverlay';
import { clearStagedMedia } from './media';
import { getDatabase } from './native';
import { ScreenDraftDiscard, useScreenRemovalLock } from './screenRemoval';

export function useBillDraft({
  group,
  expense,
  selfId,
  busy,
  onSave,
  owner,
  writes,
  quickSplit,
  quickSplitContext,
  initialParticipantIds,
  onDiscard,
}: BillFormProps) {
  const [draft, setDraft] = useState(() => startingDraft(group, expense, selfId, undefined, initialParticipantIds)),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const draftRef = useRef(draft);
  const handedOff = useRef(false),
    mounted = useRef(true),
    discard = useContext(ScreenDraftDiscard);
  const pendingSave = useRef<Promise<void> | null>(null);
  const [ready, setReady] = useState(false);
  const storage = useRef<ReturnType<typeof expenseDraftStore> | null>(null);
  if (!storage.current)
    storage.current = expenseDraftStore(
      owner,
      group.id,
      expense?.id ?? null,
      writes,
      getDatabase,
      async (expired) => {
        if (expired.attachment) await clearStagedMedia(expired.attachment.file);
      },
      Date.now,
      quickSplitContext,
    );
  const store = storage.current;
  const discarded = useRef(onDiscard);
  discarded.current = onDiscard;
  useEffect(() => {
    mounted.current = true;
    const restored = (initial: BillFormDraft | null, saved: boolean) => {
      if (!mounted.current) return;
      if (initial) {
        draftRef.current = initial;
        setDraft(initial);
      }
      discard.hasDraft = saved || discard.hasDraft === true;
      setReady(true);
    };
    void store
      .read()
      .then((saved) => {
        if (saved || expense || quickSplit) {
          restored(saved, !!saved);
          return;
        }
        return store.readDefaults().then((defaults) => restored(startingDraft(group, undefined, selfId, defaults, initialParticipantIds), false));
      })
      .catch(() => {
        if (mounted.current) setError('Could not restore this saved bill or its defaults. Your draft is still on this device.');
      });
    const remove = async () => {
      if (handedOff.current) return true;
      if (lock.current) return false;
      lock.current = true;
      try {
        await store.write(null);
        if (draftRef.current.attachment) await clearStagedMedia(draftRef.current.attachment.file);
        discarded.current?.();
        return true;
      } catch {
        if (mounted.current) setError('Could not discard this draft. Try again.');
        return false;
      } finally {
        lock.current = false;
      }
    };
    discard.current = remove;
    return () => {
      mounted.current = false;
      if (discard.current === remove) {
        discard.current = null;
        discard.hasDraft = undefined;
      }
    };
  }, [store, discard]);
  const lock = useRef(false),
    disabled = !ready || busy || saving || fileBusy || handedOff.current;
  useLoading((!ready && !error) || saving || fileBusy);
  useScreenRemovalLock(saving || fileBusy);
  const acceptedExpense =
    group.expenses.find((value) => value.id === draft.id) ?? (group.focused_expense?.id === draft.id ? group.focused_expense : undefined);
  const label = (id: string) => {
    const person = group.participants.find((value) => value.id === id)!;
    const matching = group.participants.filter((value) => value.name === person.name);
    const duplicate = matching.length > 1 ? ` (${matching.findIndex((value) => value.id === id) + 1})` : '';
    const self = id === selfId && person.name.trim().toLowerCase() !== 'you' ? ' (you)' : '';
    return `${person.name}${person.removed ? ' (removed)' : ''}${duplicate}${self}`;
  };
  function change(patch: Partial<BillFormDraft>) {
    discard.hasDraft = true;
    if (patch.amount !== undefined && draftRef.current.equalDefaultPayers)
      patch = { ...patch, payerAmounts: defaultPayerAmounts(patch.amount, draftRef.current.payerIds) };
    else if (patch.payerAmounts !== undefined || patch.payerIds !== undefined) patch = { ...patch, equalDefaultPayers: false };
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    setError('');
    const pending = store.write(next);
    void pending.catch(() => {
      if (mounted.current && draftRef.current === next) setError('Could not save this draft on the device. Try again.');
    });
    return pending;
  }
  function togglePayer(id: string) {
    if (disabled || group.archived || !group.participants.some((person) => person.id === id && !person.removed)) return;
    const current = draftRef.current;
    if (!usesPayerAmounts(current)) {
      change({ payerIds: [id] });
      return;
    }
    const payerIds = current.payerIds.includes(id) ? current.payerIds.filter((value) => value !== id) : [...current.payerIds, id];
    change({ payerIds, multiplePayers: true });
  }
  function adjustPayer(id: string) {
    if (disabled || lock.current || group.archived || !group.participants.some((person) => person.id === id && !person.removed)) return;
    const patch = payerAdjustment(draftRef.current, id);
    if (patch) change(patch);
  }
  async function save() {
    if (!ready || lock.current || busy || fileBusy || handedOff.current || group.archived) return;
    setError('');
    try {
      if (!draft.description.trim() || draft.description.trim().length > 200) throw new Error(descriptionError);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
        Number.isNaN(Date.parse(draft.date)) ||
        new Date(draft.date).toISOString().slice(0, 10) !== draft.date
      )
        throw new Error('Choose a valid date.');
      if (draft.notes.length > 2000) throw new Error('Notes can contain up to 2,000 characters.');
      const total = rupeesToPaise(draft.amount);
      if (!draft.payerIds.length) throw new Error('Choose someone who paid.');
      const paid = Object.fromEntries(draft.payerIds.map((id) => [id, !usesPayerAmounts(draft) ? total : paise(draft.payerAmounts[id] ?? '')]));
      if (!draft.participantIds.length) throw new Error('Choose someone to share this bill.');
      const split: Split = {
        mode: draft.mode,
        values: Object.fromEntries(
          draft.participantIds.map((id) => [
            id,
            draft.mode === 'equal'
              ? '1'
              : draft.mode === 'exact'
                ? paise(draft.splitValues[id] ?? '')
                : draft.mode === 'adjustment'
                  ? adjustmentToPaise(draft.splitValues[id] || '0')
                  : (draft.splitValues[id] ?? ''),
          ]),
        ),
      };
      const vectors = validateExpense(
        total,
        paid,
        split,
        group.participants.filter((person) => acceptedExpense || !person.removed).map((person) => person.id),
      );
      if (
        group.participants.some(
          (person) =>
            person.removed &&
            (BigInt(vectors.paid[person.id] ?? '0') !== BigInt(acceptedExpense?.paid[person.id] ?? '0') ||
              BigInt(vectors.shares[person.id] ?? '0') !== BigInt(acceptedExpense?.shares[person.id] ?? '0')),
        )
      ) {
        throw new Error('Keep removed people’s paid amounts and shares unchanged.');
      }
      lock.current = true;
      setSaving(true);
      pendingSave.current = Promise.resolve().then(() =>
        onSave(
          {
            id: draft.id,
            version: draft.expenseVersion,
            description: draft.description.trim(),
            total,
            ...vectors,
            split,
            date: draft.date,
            ...(draft.time !== undefined ? { time: draft.time } : {}),
            notes: draft.notes,
            category: expense?.category ?? 'general',
            category_auto: expense?.category_auto ?? ['', 'general', 'other'].includes((expense?.category ?? '').trim().toLowerCase()),
            deleted: false,
          },
          draft.attachment,
          () => {
            handedOff.current = true;
            void store.write(null).catch(() => {});
          },
          draft.startNew,
        ),
      );
      await pendingSave.current;
      handedOff.current = true;
      await store.write(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not save the bill. Try again.';
      setError(message);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const summary = summarizeBillDraft(draft, group, label, selfId, !!quickSplit);

  return {
    draft,
    error,
    setError,
    saving,
    setFileBusy,
    disabled,
    acceptedExpense,
    label,
    change,
    togglePayer,
    adjustPayer,
    save,
    ...summary,
  };
}
