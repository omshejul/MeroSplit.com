import { loadBalanceSource } from '../balanceExplanationStorage';
import { accountOwner, retainHistoryWindow } from '../api';
import { getDatabase } from '../native';
import { saveGroup, readVisibleGroup } from '../storage';
import { withPayment } from '../groupPaymentDetail';
import { withBill } from '../billRoutes';
import type { Group, Session, BillRow } from '../types';
import type { useAppAccountState } from './useAppAccountState';
import type { useAppRequests } from './useAppRequests';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppInteractions } from './useAppInteractions';

type Inputs = Pick<ReturnType<typeof useAppAccountState>, 'activeSessionRef' | 'owner' | 'ownerRef'>
  & Pick<ReturnType<typeof useAppRequests>, 'browse'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'pending'>
  & Pick<ReturnType<typeof useAppNavigationState>, 'session'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>;

export function createAppGroupReads({
  activeSessionRef, owner, ownerRef, browse, selected, session, pending, navigate,
}: Inputs) {
  async function loadBalanceGroup(expected: Group) {
    const active = activeSessionRef.current;
    if (!active || accountOwner(active) !== owner) throw new Error('This account changed. Reopen the group.');
    return loadBalanceSource(await getDatabase(), active, expected, () => ownerRef.current === owner && activeSessionRef.current?.token === active.token);
  }
  async function saveReadGroup(active: Session, group: Group, current = () => true, mergeDetail = true): Promise<boolean> {
    const db = await getDatabase(), scope = accountOwner(active), stale = new Error('This account or screen changed.');
    const allowed = () => current() && activeSessionRef.current?.token === active.token;
    let saved = false;
    if (mergeDetail && group.read_mode === 'summary' && allowed()) {
      const previous = await readVisibleGroup(db, scope, group.id);
      if (previous?.group.transactions && previous.group.transactions.length > (group.transactions?.length ?? 0) && previous.group.version < group.version) {
        group = await retainHistoryWindow(active, group, previous.group, allowed);
      }
    }
    try {
      await db.withExclusiveTransactionAsync(async tx => {
        if (!allowed()) return;
        const cached = await readVisibleGroup(tx, scope, group.id);
        if (!allowed() || cached?.kind === 'unavailable') return;
        // Read authorization and merge focused detail under the same writer transaction.
        if (cached && cached.group.version > group.version) return;
        if (mergeDetail && cached?.group.version === group.version && (group.focused_expense || group.focused_settlement)) {
          group = { ...cached.group, ...(group.focused_expense && { focused_expense: group.focused_expense }), ...(group.focused_settlement
            && { focused_settlement: group.focused_settlement }) };
        }
        await saveGroup(tx, scope, group, 'shared');
        if (!allowed()) throw stale; // Roll back if the route/session left during storage work.
        saved = true;
      });
    } catch (error) { if (error !== stale) throw error; }
    return saved && allowed();
  }

  async function openBill(bill: BillRow) {
    await browse(`bill:${selected?.group.id}:${bill.id}`, async current => {
      if (!session || !selected) return;
      if (pending.some(value => value.body.id === bill.id && /\/expenses(?:\/[^/]+)?$/.test(value.path))) { navigate('expenseDetail',
        { expenseId: bill.id }); return; }
      const active = session, group = await withBill(active, selected.group, bill.id);
      if (!current()) return;
      if (group !== selected.group && !await saveReadGroup(active, group, current)) return;
      if (current()) navigate('expenseDetail', { expenseId: bill.id });
    });
  }
  async function openPayment(id: string) {
    await browse(`payment:${selected?.group.id}:${id}`, async current => {
      if (!session || !selected) return;
      if (pending.some(value => value.body.id === id && value.path.endsWith('/settlements'))) { navigate('paymentDetail', { settlementId: id }); return; }
      const active = session, group = await withPayment(active, selected.group, id);
      if (!current()) return;
      if (group !== selected.group && !await saveReadGroup(active, group, current)) return;
      if (current()) navigate('paymentDetail', { settlementId: id });
    });
  }
  return {
    loadBalanceGroup, saveReadGroup, openBill, openPayment,
  };
}
