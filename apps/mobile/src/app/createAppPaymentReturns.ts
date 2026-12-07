import { accountOwner } from '../api';
import { type UPILaunchQuote } from '../upi';
import { formatMoney } from '../accounting';
import { getDatabase } from '../native';
import { createPaymentReturn } from '../paymentReturn';
import type { PaymentReturn } from '../paymentReturn';
import { listPaymentReturns, savePaymentReturn, clearPaymentReturn, resolvePaymentReturn } from '../paymentReturnStorage';
import { uuid, type Transfer } from './appConfig';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppRequests } from './useAppRequests';
import type { useAppFeedback } from './useAppFeedback';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'groupId' | 'setTransfer' | 'navigation'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'pending' | 'selfId' | 'returnPayment'>
  & Pick<ReturnType<typeof useAppAccountState>,
  | 'owner' | 'ownerRef' | 'activeSessionRef' | 'setReturnAttemptId' | 'setReturns' | 'setActivity' | 'activityOwner'
>
  & Pick<ReturnType<typeof useAppRequests>, 'perform'>
  & Pick<ReturnType<typeof useAppFeedback>, 'setNotice'>;

export function createAppPaymentReturns({
  session, groupId, selected, pending, selfId, owner, ownerRef, activeSessionRef, setReturnAttemptId, setReturns, returnPayment, perform,
  setTransfer, navigation, setActivity, activityOwner, setNotice,
}: Inputs) {
  async function armPaymentReturn(payment: Transfer, quote: UPILaunchQuote): Promise<PaymentReturn> {
    if (!session || !groupId || !selected || pending.length || payment.sender !== selfId
      || quote.amount !== payment.amount) throw new Error('Review the payment again before opening UPI.');
    const scope = owner, active = session, db = await getDatabase();
    const previous = (await listPaymentReturns(db, scope)).find(value => value.attemptId === quote.id);
    const now = new Date(), date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const record = previous ?? createPaymentReturn({ groupId, groupVersion: quote.group_version, attemptId: quote.id, ...payment, payeeName: quote.recipient,
      vpa: quote.vpa, yesCommandId: uuid(), noCommandId: uuid(), settlementId: uuid(), date });
    if (ownerRef.current !== scope || activeSessionRef.current?.token !== active.token) throw new Error('Sign in again to continue.');
    await savePaymentReturn(db, scope, record);
    setReturnAttemptId(record.attemptId);
    if (ownerRef.current === scope && activeSessionRef.current?.token === active.token) { setReturns(values => [...values.filter(value =>
      value.attemptId !== record.attemptId), record]); }
    return record;
  }
  async function persistPaymentReturn(next: PaymentReturn | null) {
    if (!session) throw new Error('Sign in to continue.');
    const active = session, scope = accountOwner(active), db = await getDatabase();
    if (activeSessionRef.current?.token !== active.token) throw new Error('Sign in to continue.');
    if (next) await savePaymentReturn(db, scope, next);
    else if (returnPayment) await clearPaymentReturn(db, scope, returnPayment.attemptId);
    if (activeSessionRef.current?.token !== active.token) return;
    setReturns(values => next ? [...values.filter(value => value.attemptId !== next.attemptId),
      next] : values.filter(value => value.attemptId !== returnPayment?.attemptId));
  }
  async function finishPaymentReturn(record: PaymentReturn, paid: boolean) {
    await perform(async () => {
      if (!session || record.decision !== (paid ? 'paid' : 'unpaid')) throw new Error('Review the saved payment again.');
      const active = session, group = await resolvePaymentReturn(await getDatabase(), active, record);
      if (activeSessionRef.current?.token !== active.token) return;
      setTransfer(undefined); navigation.complete('group', { groupId: group.id });
      setActivity(null); activityOwner.current = '';
      setNotice(paid ? `Recorded ${formatMoney(record.amount)} paid to ${record.payeeName}.` : 'Unpaid attempt cancelled.', paid ? 'success' : 'info');
    }, false);
  }
  return {
    armPaymentReturn, persistPaymentReturn, finishPaymentReturn,
  };
}
