import { accountOwner, ApiError, fetchGroup, refreshGroups, request } from '../api';
import { getDatabase } from '../native';
import type { Group, HistoryResource } from '../types';
import type { useAppNavigationState } from './useAppNavigationState';
import type { useAppLedgerView } from './useAppLedgerView';
import type { useAppInteractions } from './useAppInteractions';
import type { useAppStorageView } from './useAppStorageView';
import type { useAppAccountState } from './useAppAccountState';
import type { createAppGroupReads } from './createAppGroupReads';
import type { useAppRequests } from './useAppRequests';

type Inputs = Pick<ReturnType<typeof useAppNavigationState>, 'session' | 'setGroups' | 'setExpired'>
  & Pick<ReturnType<typeof useAppLedgerView>, 'selected' | 'browseCurrent' | 'activeGroupRef' | 'setLedgerRevision' | 'selfId'>
  & Pick<ReturnType<typeof useAppInteractions>, 'navigate'>
  & Pick<ReturnType<typeof useAppStorageView>, 'load'>
  & Pick<ReturnType<typeof useAppAccountState>, 'activeSessionRef'>
  & Pick<ReturnType<typeof createAppGroupReads>, 'saveReadGroup'>
  & Pick<ReturnType<typeof useAppRequests>, 'browse'>;

export function createAppHistory({
  session, selected, browseCurrent, setGroups, navigate, load, activeSessionRef, saveReadGroup, activeGroupRef, setLedgerRevision, selfId,
  setExpired, browse,
}: Inputs) {
  async function historyPage(resource: HistoryResource, direction: 'next' | 'previous' | 'search', query?: string, target?: Group,
    signal?: AbortSignal): Promise<boolean> {
    const active = session, group = target ?? selected?.group, context = browseCurrent.current;
    if (!group?.history || !active) return false;
    async function unavailable() {
      setGroups(rows => rows.filter(row => row.group.id !== group!.id)); navigate('home');
      const db = await getDatabase();
      for (const table of ['groups_cache', 'group_summaries']) await db.runAsync(`UPDATE ${table} SET kind='unavailable' WHERE owner=? AND id=?`,
        accountOwner(active!), group!.id);
      await db.runAsync('DELETE FROM expense_history WHERE owner=? AND group_id=?', accountOwner(active!), group!.id);
      await db.runAsync('DELETE FROM sync_state WHERE owner=?', accountOwner(active!));
      await refreshGroups(db, active!, 'summary').then(() => load(accountOwner(active!))).catch(() => {});
    }
    const read = async (current = () => true) => {
      const window = group.history![resource]; if (!window) return false;
      const previous = window.previous ?? [];
      const cursor = direction === 'next' ? window.next_cursor : direction === 'previous' ? previous.at(-1) ?? null : null;
      if (direction === 'next' && !cursor) return false;
      const search = ['bills', 'transactions'].includes(resource) ? query ?? window.query ?? '' : '';
      const params = new URLSearchParams({ version: String(group.version), limit: '50' });
      if (cursor) params.set('cursor', cursor);
      if (resource === 'bills' || resource === 'transactions') { params.set('deleted', 'all'); if (search) params.set('q', search); }
      try {
        const page = await request<{ read_mode: string; group_id: string; version: number; items: any[]; next_cursor: string | null }>(active,
          `/groups/${group.id}/history/${resource}?${params}`, 'GET', undefined, 'json', signal);
        if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
        if (page.read_mode !== 'page' || page.group_id !== group.id || page.version !== group.version || !Array.isArray(page.items)) throw new ApiError(409,
          'History changed. Refresh before continuing.');
        const field = { bills: 'expenses', activity: 'activity', settlements: 'settlements', attempts: 'payment_attempts',
          transactions: 'transactions' }[resource];
        const rows = resource === 'transactions' ? group.transactions ?? [] : resource === 'bills' ? group.expenses : resource === 'settlements'
          ? group.settlements : resource === 'attempts' ? group.payment_attempts ?? [] : group.activity;
        const identity = (row: any) => resource === 'transactions' ? `${row.kind}:${row.bill?.id ?? row.payment?.id}` : row.id ?? row.sequence;
        const added = page.items.filter(row => !rows.some(old => identity(old) === identity(row)));
        if (!await saveReadGroup(active, { ...group, [field]: direction === 'next' ? [...rows, ...added] : page.items, history: { ...group.history,
          [resource]: { next_cursor: page.next_cursor, cursor: direction === 'next' ? window.cursor ?? null : cursor, previous: [], query: search } } },
          () => current() && !signal?.aborted && browseCurrent.current === context, false)) return false;
        if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
        await load(accountOwner(active));
        if (!signal?.aborted && activeSessionRef.current?.token === active.token && activeGroupRef.current === group.id) setLedgerRevision(value => value + 1);
        return direction !== 'next' || (resource === 'settlements' ? added.some(row => row.sender === selfId || row.recipient === selfId) : added.length > 0);
      } catch (error) {
        if (!current() || signal?.aborted || activeSessionRef.current?.token !== active.token || browseCurrent.current !== context) return false;
        if (error instanceof ApiError && error.status === 401) setExpired(true);
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          await unavailable();
        } else if (error instanceof ApiError && error.status === 409) {
          try {
            const updated = await fetchGroup(active, group.id);
            if (current() && !signal?.aborted && activeSessionRef.current?.token === active.token && browseCurrent.current === context) {
              if (await saveReadGroup(active, updated, () => current() && !signal?.aborted && browseCurrent.current === context,
                false)) await load(accountOwner(active));
            }
          } catch (cause) {
            if (current() && !signal?.aborted && activeSessionRef.current?.token === active.token && browseCurrent.current === context
              && cause instanceof ApiError) {
              if ([403, 404].includes(cause.status)) await unavailable();
              if (cause.status === 401) setExpired(true);
            }
          }
        }
        throw error;
      }
    };
    return direction === 'next' ? read() : browse(`history:${group.id}:${resource}:${direction}:${query ?? ''}`, read);
  }
  return {
    historyPage,
  };
}
