import { type Screen } from '../routes';
import React from 'react';
import { ApiError, request } from '../api';
import { UPIPaymentReviewError, type UPIPaymentAttempt } from '../upi';
import { getDatabase } from '../native';
import SettleForm from '../SettleForm';
import { clearPaymentReturn } from '../paymentReturnStorage';
import type { CachedGroup, Command, Group } from '../types';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppGroupMutations } from './useAppGroupMutations';
import type { createAppUPIActions } from './createAppUPIActions';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppLedgerView } from './useAppLedgerView';
import type { createAppPaymentReturns } from './createAppPaymentReturns';
import type { createAppBillMutations } from './createAppBillMutations';
import type { useAppBackNavigation } from './useAppBackNavigation';

type Inputs = Pick<ReturnType<typeof useAppAccountState>, 'owner' | 'setReturnAttemptId'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'transfer' | 'online' | 'session'>
  & Pick<ReturnType<typeof useAppGroupMutations>, 'remindPayment' | 'groupAction'>
  & Pick<ReturnType<typeof createAppUPIActions>, 'reviewPaymentAttempt' | 'prepareUPI'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'returnPayment'>
  & Pick<ReturnType<typeof createAppPaymentReturns>, 'armPaymentReturn' | 'persistPaymentReturn' | 'finishPaymentReturn'>
  & Pick<ReturnType<typeof createAppBillMutations>, 'savePayment'>
  & Pick<ReturnType<typeof useAppBackNavigation>, 'back'>
  & {
  screen: Screen;
  selected: CachedGroup | null;
  preview: Group | null;
  groupId: string | null;
  busy: boolean;
  selfId: string;
  pending: Command[];
};

export function renderAppSettlement({
  screen, selected, preview, owner, groupId, transfer, busy, selfId, online, pending, remindPayment, reviewPaymentAttempt, prepareUPI, groupAction,
  session, load, returnPayment, armPaymentReturn, persistPaymentReturn, finishPaymentReturn, savePayment, setReturnAttemptId, back,
}: Inputs) {
  return (screen === 'settle' && selected && preview && <SettleForm key={`${owner}|${groupId}`} group={preview} initial={transfer} busy={busy} selfId={selfId}
    onRemind={online && !pending.length ? remindPayment : undefined} onReviewAttempt={reviewPaymentAttempt} onPrepareUPI={prepareUPI}
    onCancelUPI={async (id, sender, recipient) => {
        try { await groupAction(`/payment-attempts/${id}/cancel`, {}, false); }
        catch (error) {
          if (!(error instanceof ApiError && error.status === 409)) throw error;
          await reviewPaymentAttempt(sender, recipient).catch(() => {});
          const latest = await request<UPIPaymentAttempt>(session!, `/groups/${groupId}/payment-attempts/${id}`);
          throw new UPIPaymentReviewError(latest);
        }
        await clearPaymentReturn(await getDatabase(), owner, id); await load();
      }} returnPayment={returnPayment} onArmReturn={armPaymentReturn} onReturnPaymentChange={persistPaymentReturn} onResolveReturn={finishPaymentReturn}
        onSave={savePayment} onCancel={() => { setReturnAttemptId(null); back(); }} />);
}
