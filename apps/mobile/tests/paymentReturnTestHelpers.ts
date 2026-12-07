import { createPaymentReturn, paymentReturnEvent } from '../src/paymentReturn.ts';
import type { PaymentReturn, PaymentReturnEvent } from '../src/paymentReturn.ts';

export const identity = {
  groupId: 'group',
  groupVersion: 1,
  attemptId: 'b7cc727a-992b-4d75-9f7b-a5accdb6c6ae',
  sender: 'self',
  recipient: 'payee',
  amount: '334',
  payeeName: 'Original payee',
  vpa: 'synthetic@invalid',
  yesCommandId: 'yes-once',
  noCommandId: 'no-once',
  settlementId: 'settlement-once',
  date: '2026-10-17',
};

export const fresh = () => createPaymentReturn(identity);

export function tracking() {
  let record = fresh();
  const persisted: PaymentReturn[] = [];
  return {
    get record() { return record; },
    persisted,
    async event(event: PaymentReturnEvent) { record = paymentReturnEvent(record, event); persisted.push(structuredClone(record)); },
  };
}
