import { ApiError, expensePayload, refreshGroups, request, syncOutbox } from '../api';
import { getDatabase, storageIsDurable, isOnline, claimFirstSplitUPIPrompt } from '../native';
import { enqueue, enqueueBill, readGroup, replaceCommand } from '../storage';
import { createBillActions } from '../billRoutes';
import { enqueueExpenseWithMedia, retryAccountMediaUploads, type PendingMediaUpload } from '../media';
import type { CachedGroup, Command, Expense, Group } from '../types';
import { uuid, type Transfer } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppRequests } from './useAppRequests';
import type { useAppInteractions } from './useAppInteractions';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>,
  | 'groupId' | 'session' | 'setSyncProblem' | 'setSyncing' | 'setExpired' | 'setGroups' | 'groups' | 'navigation' | 'setReviewCommand'
  | 'setReviewInput' | 'expenseId' | 'reviewCommand'
>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'selfId' | 'pending'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'owner' | 'ownerRef' | 'draftWrites' | 'setPushOpportunity' | 'myName' | 'activeSessionRef' | 'setQuickDraft' | 'vpa' | 'upiPrompts'
  | 'setUpiAfterSplit' | 'setUpiSetup'
>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppRequests>, 'browse' | 'perform'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>;

export function createAppBillMutations({
  groupId, selected, session, owner, load, ownerRef, setSyncProblem, setSyncing, setExpired, browse, draftWrites, setGroups, navigate,
  setPushOpportunity, groups, myName, activeSessionRef, perform, navigation, setQuickDraft, setReviewCommand, setReviewInput, expenseId, vpa,
  selfId, reviewCommand, upiPrompts, setUpiAfterSplit, setUpiSetup, pending,
}: Inputs) {
  function command(method: Command['method'], path: string, body: Record<string, unknown>): Command {
    const id = typeof body.command_id === 'string' ? body.command_id : uuid(); return { command_id: id, group_id: groupId!,
      base_version: selected?.group.version ?? 0, method, path, body: { ...body, command_id: id }, state: 'pending', error: null };
  }
  function requireConnectionForTemporaryStorage() {
    if (!storageIsDurable()
      && !isOnline()) throw new Error('This temporary browser tab needs an internet connection to save changes. Keep the tab open and reconnect.');
  }
  async function queue(value: Command, replacing?: string, attachment?: PendingMediaUpload, onQueued?: () => void) {
    requireConnectionForTemporaryStorage();
    if (attachment) {
      if (!session) throw new Error('Sign in to save the file.');
      await enqueueExpenseWithMedia(await getDatabase(), session, value, attachment, replacing);
    } else if (replacing) await replaceCommand(await getDatabase(), owner, replacing, value);
    else if (/\/expenses(?:\/[^/]+)?$/.test(value.path)) await enqueueBill(await getDatabase(), owner, value);
    else await enqueue(await getDatabase(), owner, value);
    onQueued?.();
    await load(owner).catch(() => { if (ownerRef.current === owner) setSyncProblem(true); });
    if (session && isOnline()) {
      setSyncing(true);
      try { return await syncOutbox(await getDatabase(), session, 'summary'); }
      catch (error) { if (error instanceof ApiError && error.status === 401) setExpired(true); setSyncProblem(true); return; }
      finally { if (ownerRef.current === owner) setSyncing(false); }
    }
  }
  async function openGroup(row: CachedGroup) {
    await browse(`group:${row.group.id}`, async current => {
      await draftWrites.current;
      const full = !isOnline() ? await readGroup(await getDatabase(), owner, row.group.id) : null;
      if (!current()) return;
      if (full?.kind === 'shared' && full.group.version === row.group.version) setGroups(rows => rows.map(value => value.group.id === row.group.id
        ? full : value));
      navigate('group', { groupId: row.group.id, expenseId: null });
      if (session && row.kind === 'shared') setPushOpportunity({ owner, token: session.token, groupId: row.group.id });
    });
  }
  const { openExpense, openQuickSplit, saveQuickSplit, clearQuickSplitDraft, changeExpenseIcon, reverseExpense } = createBillActions({
    owner, groupId, session, selected, groups, myName, draftWrites, activeSessionRef, browse, perform, command, queue,
    navigate, navigation, uuid, setQuickDraft, setReviewCommand, setReviewInput, setSyncProblem, load,
  });
  async function saveExpense(value: Expense, attachment?: PendingMediaUpload, onQueued?: () => void) {
    const active = session, shouldPrompt = !!active && !expenseId && !vpa.trim() && !value.deleted && !!selfId && BigInt(value.paid[selfId]
      ?? '0') > BigInt(value.shares[selfId] ?? '0');
    await perform(async () => {
      if (!selected) throw new Error('Open a group first.');
      if (selected.group.archived) throw new Error('Reopen this group in settings before making changes.');
      await draftWrites.current;
      await queue(command(expenseId ? 'PUT' : 'POST', `/groups/${groupId}/expenses${expenseId ? `/${value.id}` : ''}`, expensePayload(value, !!expenseId)),
        reviewCommand?.command_id, attachment, onQueued);
      setReviewCommand(null); setReviewInput(undefined); navigation.complete('group');
      if (session && isOnline()) {
        const waiting = await retryAccountMediaUploads(await getDatabase(), session);
        try { await refreshGroups(await getDatabase(), session, 'summary'); } catch { /* A saved bill never needs to be created again after a file retry. */ }
        if (waiting) setSyncProblem(true);
      }
    });
    const key = `first-split:${owner}`;
    if (shouldPrompt && active && !upiPrompts.current.has(key)) {
      upiPrompts.current.add(key);
      const first = await claimFirstSplitUPIPrompt(owner).catch(() => false);
      if (first && ownerRef.current === owner && activeSessionRef.current?.token === active.token) {
        setUpiAfterSplit(true); setUpiSetup(true);
      }
    }
    if (active && !expenseId && !value.deleted && selected?.kind === 'shared' && activeSessionRef.current?.token === active.token) {
      setPushOpportunity({ owner, token: active.token, groupId: selected.group.id, expenseId: value.id });
    }
  }
  async function savePayment(value: Transfer & { attemptId?: string }, onQueued?: () => void) {
    await perform(async () => {
      if (!selected) throw new Error('Open a group first.');
      if (selected.group.archived) throw new Error('Reopen this group in settings before making changes.');
      const paymentId = uuid(), now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      let attempt = value.attemptId ? { id: value.attemptId } : selected.group.payment_attempts?.find(attempt => attempt.sender === value.sender
        && attempt.recipient === value.recipient && ['prepared', 'reported'].includes(attempt.state)
        && !pending.some(command => command.path.endsWith('/settlements') && command.body.attempt_id === attempt.id));
      if (!attempt && session && isOnline()) {
        try { attempt = (await request<{ items: NonNullable<Group['payment_attempts']> }>(session, `/groups/${groupId}/history/attempts?sender=${value.sender
          }&recipient=${value.recipient}&state=active`)).items[0]; }
        catch (error) { if (!storageIsDurable() || error instanceof ApiError && error.status < 500) throw error; }
      }
      const { attemptId, ...payment } = value;
      await queue(command('POST', `/groups/${groupId}/settlements`, { id: paymentId, ...payment, date, ...(attempt ? { attempt_id: attempt.id } : {}) }),
        undefined, undefined, () => { onQueued?.(); navigation.complete('group'); });
    }, false);
  }
  return {
    command, requireConnectionForTemporaryStorage, queue, openGroup, openExpense, openQuickSplit, saveQuickSplit, clearQuickSplitDraft,
    changeExpenseIcon, reverseExpense, saveExpense, savePayment,
  };
}
