import { resolveGroupSetting } from '../groupSettingReview';
import { accountOwner, ApiError, fetchGroup, request, syncOutbox } from '../api';
import { getDatabase, isOnline } from '../native';
import { enqueue, pendingCommands } from '../storage';
import { withBill } from '../billRoutes';
import { changeGroupMembership } from '../groupMembership';
import type { Command, Settlement } from '../types';
import { uuid, type Transfer } from './appConfig';
import { useRef } from 'react';
import type { useAppRequests } from './useAppRequests';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppLedgerView } from './useAppLedgerView';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppAccountRefresh } from './useAppAccountRefresh';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppRequests>, 'browse' | 'perform'>
  & Pick<ReturnType<typeof useAppNavigationState>,
  | 'session' | 'setReviewInput' | 'setReviewCommand' | 'groupId' | 'reviewCommand' | 'navigation' | 'setShowArchived' | 'setShowHidden'
  | 'setSyncing'
>
  & Pick<ReturnType<typeof useAppAccountState>, 'owner' | 'ownerRef' | 'activeSessionRef' | 'draftWrites'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'pending'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'queue' | 'command' | 'requireConnectionForTemporaryStorage'>
  & Pick<ReturnType<typeof useAppAccountRefresh>, 'sync'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice'>;

export function useAppGroupMutations({
  browse, session, owner, ownerRef, activeSessionRef, saveReadGroup, load, setReviewInput, setReviewCommand, navigate, selected, queue, command,
  groupId, perform, reviewCommand, sync, navigation, draftWrites, setShowArchived, setShowHidden, setNotice, pending,
  requireConnectionForTemporaryStorage, setSyncing,
}: Inputs) {
  async function reviewChange(value: Command) {
    await browse(`review:${value.command_id}`, async current => {
      if (!session) throw new Error('Sign in to continue.');
      const active = session, scope = owner;
      let group = await fetchGroup(active, value.group_id);
      try { group = await withBill(session, group, String(value.body.id ?? '')); }
      catch (error) { if (!(error instanceof ApiError && error.status === 404 && value.method === 'POST')) throw error; }
      if (!current() || ownerRef.current !== scope || activeSessionRef.current?.token !== active.token) return;
      if (!await saveReadGroup(active, group, current)) return; await load(scope);
      if (!current() || ownerRef.current !== scope || activeSessionRef.current?.token !== active.token) return;
      setReviewInput(undefined); setReviewCommand(value); navigate('review', { groupId: value.group_id, expenseId: null });
    });
  }
  async function reversePayment(value: Settlement) {
    if (!selected) return;
    if (selected.group.archived) throw new Error('Reopen this group in settings before making changes.');
    await queue(command('POST', `/groups/${groupId}/settlements/${value.id}/reverse`, {}));
  }
  async function resolveSavedSetting(apply: boolean) {
    await perform(async () => {
      if (!session || !selected || !reviewCommand) return;
      const active = session, scope = owner, value = reviewCommand, group = selected.group;
      const db = await getDatabase();
      if (ownerRef.current !== scope || activeSessionRef.current?.token !== active.token) return;
      await resolveGroupSetting(db, scope, value, group, apply ? uuid() : null);
      await load(scope);
      if (ownerRef.current !== scope || activeSessionRef.current?.token !== active.token) return;
      setReviewCommand(null); navigate('savedChanges');
      if (isOnline()) await sync();
    });
  }
  async function changeMembership(action: 'leave' | 'restore') {
    const route = navigation.ref.getRootState();
    if (!session || !groupId) throw new Error('Open a group to continue.');
    const scope = owner, currentGroup = groupId;
    const result = await changeGroupMembership(await getDatabase(), session, currentGroup, action, { isOnline, flushDrafts: () => draftWrites.current, uuid });
    await load(scope);
    if (ownerRef.current !== scope || navigation.ref.getRootState() !== route) return;
    setShowArchived(false); setShowHidden(false); navigate('home');
    setNotice(result.disposition === 'left' ? 'You left the group. Its shared history remains.' : result.disposition === 'hidden'
      ? 'Removed from your list. You remain the organizer.' : 'Restored to your list.', 'success');
  }
  const reminderRetry = useRef<{ key: string; commandId: string } | null>(null);
  async function remindPayment(value: Transfer) {
    await perform(async () => {
      const active = activeSessionRef.current;
      if (!active || !selected || !isOnline() || pending.length) throw new Error('Reconnect and sync before sending a reminder.');
      const key = JSON.stringify([accountOwner(active), groupId, value.sender, value.amount, selected.group.version]);
      if (reminderRetry.current?.key !== key) reminderRetry.current = { key, commandId: uuid() };
      await request(active, `/groups/${groupId}/payment-reminders`, 'POST', {
        command_id: reminderRetry.current.commandId, sender: value.sender, amount: value.amount, group_version: selected.group.version,
      });
      if (reminderRetry.current?.key === key) reminderRetry.current = null;
      if (activeSessionRef.current?.token === active.token) {
        setNotice('Your reminder will be sent.', 'success');
      }
    });
  }
  async function groupAction(suffix: string, body: Record<string, unknown>, reportError = true): Promise<Record<string, unknown>> {
    return perform(async () => {
      if (!session) throw new Error('Sign in to continue.');
      requireConnectionForTemporaryStorage();
      const retrying = pending.length === 1 && pending[0].state === 'pending' && body.command_id === pending[0].command_id;
      const localPerson = suffix === '/participants' || /^\/participants\/[^/]+\/name$/.test(suffix);
      if (!localPerson && !isOnline()) throw new Error('This action needs a connection. Your saved records stay on this device.');
      if (pending.length && !retrying && (!localPerson || pending.some(value => value.state !== 'pending'))) throw new Error('Review pending changes first.');
      const value = command('POST', `/groups/${groupId}${suffix}`, body), db = await getDatabase();
      await enqueue(db, owner, value); await load(owner);
      try {
        if (!isOnline() && localPerson) return { id: groupId, participant_id: body.id, pending: true };
        setSyncing(true);
        const receipts = await syncOutbox(db, session, 'summary'); return receipts.at(-1) ?? {};
      } catch (error) {
        if (localPerson && !(error instanceof ApiError) && (await pendingCommands(db,
          owner)).find(row => row.command_id === value.command_id)?.state === 'pending') return { id: groupId, participant_id: body.id, pending: true };
        throw error;
      } finally { if (ownerRef.current === owner) setSyncing(false); }
    }, reportError);
  }
  return {
    reviewChange, reversePayment, resolveSavedSetting, changeMembership, remindPayment, groupAction,
  };
}
