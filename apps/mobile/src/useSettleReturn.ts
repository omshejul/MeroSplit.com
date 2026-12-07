import { useEffect, useRef, useState, type RefObject } from 'react';
import { AppState, Platform } from 'react-native';
import { paymentReturnEvent, paymentReturnNeedsConfirmation, PaymentReturnReviewError } from './paymentReturn';
import type { PaymentReturn, PaymentReturnEvent } from './paymentReturn';
import type { UPILaunchQuote } from './upi';

export type Payment = { sender: string; recipient: string; amount: string; attemptId?: string };
type ReturnOptions = {
  groupId: string;
  returnPayment: PaymentReturn | null;
  onArmReturn: (payment: Payment, quote: UPILaunchQuote) => Promise<PaymentReturn>;
  onReturnPaymentChange: (next: PaymentReturn | null) => Promise<void>;
  onResolveReturn: (record: PaymentReturn, paid: boolean) => Promise<void>;
  mounted: RefObject<boolean>;
  lock: RefObject<boolean>;
  busy: boolean;
  setSaving: (saving: boolean) => void;
};

export function useSettleReturn({
  groupId, returnPayment, onArmReturn, onReturnPaymentChange, onResolveReturn, mounted, lock, busy, setSaving,
}: ReturnOptions) {
  const [returnRecord, setReturnRecord] = useState(returnPayment);
  const [returnError, setReturnError] = useState('');
  const [returnReview, setReturnReview] = useState(false);
  const [answering, setAnswering] = useState<'paid' | 'unpaid' | null>(null);
  const returnRef = useRef(returnPayment), returnWrites = useRef(Promise.resolve());
  const armedHere = useRef<string | null>(null);
  const returnChange = useRef(onReturnPaymentChange);
  returnChange.current = onReturnPaymentChange;
  useEffect(() => {
    if (!returnPayment || returnPayment.attemptId !== returnRef.current?.attemptId) {
      returnRef.current = returnPayment; setReturnRecord(returnPayment); setReturnError(''); setReturnReview(false);
    }
  }, [returnPayment]);
  function persistReturn(next: PaymentReturn) {
    returnRef.current = next;
    if (mounted.current) setReturnRecord(next);
    const write = returnWrites.current.catch(() => {}).then(() => returnChange.current(next));
    returnWrites.current = write;
    return write;
  }
  function transitionReturn(event: PaymentReturnEvent): Promise<void> {
    const current = returnRef.current;
    if (!current) return Promise.resolve();
    const next = paymentReturnEvent(current, event);
    return next === current ? Promise.resolve() : persistReturn(next);
  }
  useEffect(() => {
    const changed = (state: string) => {
      if (state !== 'active' && state !== 'background') return;
      void transitionReturn({ type: state }).catch(() => {
        if (mounted.current) setReturnError('Could not save this payment reminder. Try again.');
      });
    };
    // Restore an observed departure after process death; an unrelated launch has no leftApp flag.
    if (Platform.OS !== 'web' && returnRef.current?.launch === 'opening' && armedHere.current !== returnRef.current.attemptId) {
      void transitionReturn({ type: 'failed' }).catch(() => {});
    } else if (AppState.currentState === 'active') changed('active');
    const subscription = AppState.addEventListener('change', changed);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const visibility = () => changed(document.visibilityState === 'hidden' ? 'background' : 'active');
      document.addEventListener('visibilitychange', visibility);
      return () => { subscription.remove(); document.removeEventListener('visibilitychange', visibility); };
    }
    return () => subscription.remove();
  }, [returnPayment?.attemptId]);
  async function armReturn(payment: Payment, quote: UPILaunchQuote) {
    const record = await onArmReturn(payment, quote);
    if (!mounted.current) throw new Error('Open this payment again before continuing.');
    if (
      record.groupId !== groupId || record.groupVersion !== quote.group_version || record.attemptId !== quote.id ||
      record.sender !== payment.sender || record.recipient !== payment.recipient ||
      record.amount !== payment.amount || record.payeeName !== quote.recipient || record.vpa !== quote.vpa
    ) throw new Error('Payment details changed. Review them again.');
    if (record.decision !== null) throw new Error('Confirm the saved update before opening UPI again.');
    armedHere.current = record.attemptId;
    returnRef.current = record; setReturnRecord(record); setReturnError(''); setReturnReview(false);
  }
  async function resolveReturn(paid: boolean, askDirectly = false) {
    const current = returnRef.current;
    if (lock.current || busy || !current) return;
    const needsConfirmation = paymentReturnNeedsConfirmation(current);
    if (!needsConfirmation && (!askDirectly || !['opening', 'opened'].includes(current.launch))) return;
    const ready = needsConfirmation ? current : paymentReturnEvent(current, { type: 'review' });
    const frozen = paymentReturnEvent(ready, { type: 'decision', paid });
    lock.current = true; setSaving(true); setReturnError('');
    if (current.decision === null) setAnswering(paid ? 'paid' : 'unpaid');
    try {
      await persistReturn(frozen);
      await onResolveReturn(frozen, frozen.decision === 'paid');
    } catch (cause) {
      if (mounted.current) {
        setReturnReview(cause instanceof PaymentReturnReviewError);
        setReturnError(cause instanceof PaymentReturnReviewError ? cause.message : 'Could not confirm the update. Try again.');
      }
    } finally {
      lock.current = false;
      if (mounted.current) { setAnswering(null); setSaving(false); }
    }
  }

  return { returnRecord, returnError, returnReview, answering, returnRef, armReturn, resolveReturn, transitionReturn };
}
