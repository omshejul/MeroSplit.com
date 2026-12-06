import type { PaymentReturn } from './paymentReturn';
import type { Group } from './types';
import type { UPILaunchQuote } from './upi';
import type { Payment } from './useSettleReturn';

export type SettleFormProps = {
  group: Group;
  initial?: Payment;
  busy: boolean;
  selfId: string;
  onSave: (payment: Payment, onQueued?: () => void) => Promise<void>;
  onCancel: () => void;
  onRemind?: (payment: Payment) => Promise<void>;
  onReviewAttempt: (sender: string, recipient: string) => Promise<void>;
  onPrepareUPI: (payment: Payment) => Promise<UPILaunchQuote>;
  onCancelUPI: (attemptId: string, sender: string, recipient: string) => Promise<void>;
  returnPayment: PaymentReturn | null;
  onArmReturn: (payment: Payment, quote: UPILaunchQuote) => Promise<PaymentReturn>;
  onReturnPaymentChange: (next: PaymentReturn | null) => Promise<void>;
  onResolveReturn: (record: PaymentReturn, paid: boolean) => Promise<void>;
};
