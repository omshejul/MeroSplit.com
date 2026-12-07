import { accountOwner, ApiError, fetchGroup, request, syncOutbox } from '../api';
import { UPIPaymentReviewError, validateUPIPayment, type UPILaunchQuote, type UPIPaymentAttempt } from '../upi';
import { getDatabase } from '../native';
import { enqueue, listGroups, readVisibleGroup } from '../storage';
import type { Group } from '../types';
import { uuid, type Transfer } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppRequests } from './useAppRequests';
import type { createAppBillMutations } from './createAppBillMutations';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'groupId'>
  & Pick<ReturnType<typeof useAppAccountState>, 'ownerRef' | 'activeSessionRef' | 'owner'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'activeGroupRef' | 'pending'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppRequests>, 'perform'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'command'>;

export function createAppUPIActions({
  session, groupId, ownerRef, activeSessionRef, activeGroupRef, saveReadGroup, load, perform, pending, owner, command,
}: Inputs) {
  async function reviewPaymentAttempt(sender: string, recipient: string) {
    if (!session || !groupId) return;
    const active = session, scope = accountOwner(active), id = groupId;
    let group = await fetchGroup(active, id);
    const page = await request<{ version: number; items: NonNullable<Group['payment_attempts']> }>(active, `/groups/${id}/history/attempts?sender=${sender
      }&recipient=${recipient}&state=active&version=${group.version}`);
    if (ownerRef.current !== scope || activeSessionRef.current?.token !== active.token || activeGroupRef.current !== id
      || page.version !== group.version) return;
    const current = await readVisibleGroup(await getDatabase(), scope, id);
    if (current && current.group.version > group.version || activeSessionRef.current?.token !== active.token || activeGroupRef.current !== id) return;
    if (current?.group.version === group.version) group = current.group;
    group = { ...group, payment_attempts: [...(group.payment_attempts ?? []).filter(value => !(value.sender === sender && value.recipient === recipient
      && ['prepared', 'reported'].includes(value.state))), ...page.items] };
    if (await saveReadGroup(active, group, () => ownerRef.current === scope && activeGroupRef.current === id, false)) await load(scope);
  }
  async function prepareUPI(payment: Transfer): Promise<UPILaunchQuote> {
    return perform(async () => {
      if (!session || !groupId) throw new Error('Open a group first.');
      if (pending.length) throw new Error('Sync or review saved changes before paying.');
      const db = await getDatabase();
      let group = await fetchGroup(session, groupId!);
      const payer = group.participants.find(person => !person.removed && String(person.user_id) === session.userId)?.id ?? '';
      const activeAttempt = async () => {
        const attempt = (await request<{ items: NonNullable<Group['payment_attempts']> }>(session, `/groups/${groupId}/history/attempts?sender=${payment.sender
          }&recipient=${payment.recipient}&state=active&version=${group.version}`)).items[0];
        if (attempt) { group = { ...group, payment_attempts: [...(group.payment_attempts ?? []).filter(value => value.id !== attempt.id),
          attempt] }; if (!await saveReadGroup(session!, group, () => activeGroupRef.current === group.id,
          false)) throw new Error('This group changed. Reopen it before paying.'); }
        return attempt;
      };
      let attempt = await activeAttempt();
      // An earlier handoff has an unknown bank outcome. Review it, even if its quote is still valid.
      if (attempt) throw new UPIPaymentReviewError(attempt);
      validateUPIPayment(group, payer, payment);
      const payee = group.participants.find(person => person.id === payment.recipient)?.payment_profile;
      if (!payee) throw new Error('Ask this person to add their UPI address.');
      const attemptId = uuid();
      await enqueue(db, owner, command('POST', `/groups/${groupId}/payment-attempts`, { id: attemptId, ...payment, group_version: group.version,
        payee_version: payee.version }));
      await syncOutbox(db, session, 'summary');
      group = (await listGroups(db, owner)).find(row => row.group.id === groupId)!.group;
      attempt = await activeAttempt();
      if (!attempt) throw new Error('Payment details changed. Review again.');
      if (attempt.id !== attemptId) throw new UPIPaymentReviewError(attempt);
      try { return await request<UPILaunchQuote>(session, `/groups/${groupId}/payment-attempts/${attempt.id}/launch`); }
      catch (error) {
        if (!(error instanceof ApiError && error.status === 409)) throw error;
        await reviewPaymentAttempt(payment.sender, payment.recipient).catch(() => {});
        const latest = await request<UPIPaymentAttempt>(session, `/groups/${groupId}/payment-attempts/${attempt.id}`).catch(() => attempt!);
        throw new UPIPaymentReviewError(latest);
      }
    }, false);
  }
  return {
    reviewPaymentAttempt, prepareUPI,
  };
}
