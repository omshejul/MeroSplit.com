import { ApiError, request, syncOutbox } from '../api';
import { emptyGroup } from '../ledger';
import { getDatabase, saveSession, shareJson, isOnline } from '../native';
import { createPendingGroup, wipeAccount } from '../storage';
import { sendInvitation } from '../members';
import type { NewGroupValues } from '../CreateGroupForm';
import { flushChatWrites } from '../billChat';
import { portableExport } from '../portableExport';
import { accountDeletionInput } from '../accountDeletion';
import { clearAccountMediaUploads, clearMediaPreviews } from '../media';
import type { Command } from '../types';
import { uuid } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppFeedback } from './useAppFeedback';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppGroupMutations } from './useAppGroupMutations';
import type { useAppRequests } from './useAppRequests';
import type { useAppNotifications } from './useAppNotifications';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'tab' | 'navigation' | 'session' | 'setSyncing' | 'setExpired' | 'setSyncProblem' | 'groupId'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'requireConnectionForTemporaryStorage'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'myName' | 'owner' | 'setNewPersonInvite' | 'setNewPersonInviteError' | 'ownerRef' | 'newPersonInvite' | 'draftWrites'
  | 'activeSessionRef' | 'setPushTarget'
>
  & Pick<ReturnType<typeof useAppStorageView>, 'load' | 'changeScope'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppFeedback>, 'busy' | 'setNotice'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'invitePerson'>
  & Pick<ReturnType<typeof useAppGroupMutations>, 'groupAction'>
  & Pick<ReturnType<typeof useAppRequests>, 'browse'>
  & Pick<ReturnType<typeof useAppNotifications>, 'push'>;

export function createAppAccountActions({
  tab, navigation, session, requireConnectionForTemporaryStorage, myName, owner, load, setNewPersonInvite, setNewPersonInviteError, setSyncing,
  setExpired, setSyncProblem, ownerRef, navigate, newPersonInvite, busy, groupId, invitePerson, groupAction, browse, draftWrites, activeSessionRef,
  setNotice, push, setPushTarget, changeScope,
}: Inputs) {
  const direct = tab === 'Friends';
  async function createGroup(values: NewGroupValues) {
    const route = navigation.ref.getRootState();
    if (!session) throw new Error('Sign in first.');
    requireConnectionForTemporaryStorage();
    const participants = [myName, ...values.people].map((name, index) => ({ id: uuid(), name: name.trim(), user_id: index === 0 ? Number(session.userId)
      : null, ...((index > 0 && (direct ? values.email : values.emails?.[index - 1] ?? '').trim()) ? { email: (direct ? values.email
      : values.emails?.[index - 1] ?? '').trim() } : {}) }));
    const group = { ...emptyGroup(uuid(), direct ? values.people[0].trim() : values.name, participants), owner_id: Number(session.userId), is_direct: direct,
      simplify_debts: values.simplify_debts !== false };
    const id = uuid(), create: Command = { command_id: id, group_id: group.id, base_version: 0, method: 'POST', path: '/groups', body: { command_id: id,
      id: group.id, name: group.name, participants: participants.map(({ id, name, email }) => ({ id, name, ...(email ? { email } : {}) })),
      self_participant_id: participants[0].id, is_direct: direct, ...(group.simplify_debts === false ? { simplify_debts: false } : {}) }, state: 'pending',
      error: null };
    await createPendingGroup(await getDatabase(), owner, group, [create]); await load(owner);
    if (direct && values.email.trim()) {
      setNewPersonInvite({ owner, groupId: group.id, personId: participants[1].id, email: values.email.trim().toLowerCase(),
        id: uuid() }); setNewPersonInviteError('');
    }
    try { if (isOnline()) { setSyncing(true); await syncOutbox(await getDatabase(), session, 'summary'); } }
    catch (error) { if (error instanceof ApiError && error.status === 401) setExpired(true); setSyncProblem(true); }
    finally { if (ownerRef.current === owner) setSyncing(false); }
    if (navigation.ref.getRootState() === route) navigate('group', { groupId: group.id, expenseId: null });
  }
  async function sendNewPersonInvite() {
    const value = newPersonInvite;
    if (!value || busy || value.owner !== owner || groupId !== value.groupId || invitePerson?.email !== value.email) return;
    setNewPersonInviteError('');
    try {
      const result = await sendInvitation(value.groupId, { personId: value.personId, email: value.email, id: value.id }, groupAction);
      if (result.state !== 'sent' && result.state !== 'linked') throw new Error('Could not confirm this invitation. Try again shortly.');
      setNewPersonInvite(null);
    } catch (error) { setNewPersonInviteError(error instanceof Error ? error.message : 'Could not send this invitation. Try again.'); }
  }
  async function exportData() {
    await browse('export', async current => {
      if (!session || ownerRef.current !== owner) return;
      const active = session;
      await draftWrites.current; await flushChatWrites();
      const data = await portableExport(await getDatabase(), active, isOnline());
      if (!current() || ownerRef.current !== owner || activeSessionRef.current?.token !== active.token) return;
      if (data.account_data_status !== 'included') setNotice('Export includes saved work on this device. Server history was unavailable.', 'warning');
      await shareJson('merosplit-data', data);
    });
  }
  async function deleteAccount(body: { confirmation: 'delete'; email: string }) {
    if (!session) throw new Error('Sign in to continue.');
    const active = session, scope = owner;
    // Keep validation ahead of every destructive client or server side effect.
    const checked = accountDeletionInput(body.confirmation, body.email, active.email);
    await draftWrites.current; await flushChatWrites();
    const deleted = await request<{ deleted: boolean; apple_revocation?: string }>(active, '/account', 'DELETE', checked);
    await push.clear(); setPushTarget(null);
    const db = await getDatabase(); await clearAccountMediaUploads(db, active); await wipeAccount(db, scope);
    await clearMediaPreviews(); await saveSession(null); changeScope(null);
    if (deleted.apple_revocation
      && deleted.apple_revocation !== 'revoked') setNotice(
      'Account deleted. Apple could not confirm disconnection. In your Apple Account, open Sign in with Apple and remove MeroSplit.', 'warning');
  }
  return {
    createGroup, sendNewPersonInvite, exportData, deleteAccount,
  };
}
