import { accountOwner, ApiError, request } from './api.ts';
import type { Expense, Group, Session } from './types.ts';
import { currencyCode } from './currency.ts';

export type PushPermission = 'ask' | 'granted' | 'denied';
export type PushDevice = { provider: 'expo'; token: string; platform: 'ios' | 'android' };
export type PushPreferences = { installation_id: string; owner: string | null; opted_in: boolean; binding: PushDevice | null; pending_off?: boolean;
  pending_on?: boolean; revision?: number };
export type PushTarget = { group: Group; expenseId: string | null; chat?: true };
export type PushSave = (state: PushPreferences) => Promise<void>;
export const emptyPushPreferences = (installation_id: string): PushPreferences => ({ installation_id, owner: null, opted_in: false, binding: null });

export function pushPermission(value: { status: string; canAskAgain?: boolean; ios?: { status: number } }): PushPermission {
  if (value.ios) return [2, 3, 4].includes(value.ios.status) ? 'granted' : value.ios.status === 0 ? 'ask' : 'denied';
  return value.status === 'granted' ? 'granted' : value.status === 'denied' && value.canAskAgain !== true ? 'denied' : 'ask';
}

export async function consentToPush(session: Session, state: PushPreferences, save: PushSave): Promise<PushPreferences> {
  const next = { ...state, owner: accountOwner(session), opted_in: true, pending_off: false, binding: state.owner === accountOwner(session) ? state.binding :
    null };
  await save(next); return next;
}

export function pushChoice(session: Session, state: PushPreferences, enabled: boolean): PushPreferences {
  return { ...state, owner: accountOwner(session), opted_in: enabled, pending_on: enabled, pending_off: !enabled,
    binding: state.owner === accountOwner(session) ? state.binding : null, revision: (state.revision ?? 0) + 1 };
}

export async function unregisterPushDevice(session: Session, state: PushPreferences, save: PushSave, send: typeof request = request): Promise<PushPreferences> {
  if (state.owner !== accountOwner(session)) { const next = emptyPushPreferences(state.installation_id); await save(next); return next; }
  // New clients persist OFF immediately; the binding remains only for retry.
  await save({ ...state, ...(state.revision ? { opted_in: false } : {}), pending_off: true });
  try {
    const result = await send<{ removed: boolean }>(session, `/me/push-devices/${state.installation_id}${state.revision ?
      `?preference_revision=${state.revision}` : ''}`, 'DELETE');
    if (result.removed !== true) throw new Error('Could not confirm notifications are off. Try again.');
  }
  catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
  const next = state.revision ? { ...state, opted_in: false, binding: null, pending_off: false,
    pending_on: false } : emptyPushPreferences(state.installation_id);
  await save(next); return next;
}

export async function refreshPushDevice(session: Session, state: PushPreferences, permission: PushPermission, getDevice: () => Promise<PushDevice>,
  save: PushSave, send: typeof request = request): Promise<PushPreferences> {
  if (state.owner !== accountOwner(session)) { const next = emptyPushPreferences(state.installation_id); await save(next); return next; }
  if (state.pending_off || !state.opted_in || permission !== 'granted') return unregisterPushDevice(session, state, save, send);
  const device = await getDevice();
  if (!/^(?:Expo|Exponent)PushToken\[[^\]]+\]$/.test(device.token) || device.provider !== 'expo' || !['ios',
    'android'].includes(device.platform)) throw new Error('Notifications are unavailable on this device.');
  const result = await send<{ id: string; enabled: boolean }>(session, `/me/push-devices/${state.installation_id}`, 'PUT', { ...device, bill_chat: true,
    ledger_updates: true, currency: currencyCode(), ...(state.revision ? { preference_revision: state.revision } : {}) });
  if (result.id !== state.installation_id || result.enabled !== true) throw new Error('Could not enable notifications. Try again when connected.');
  const next = { ...state, binding: device, ...(state.revision ? { pending_on: false } : {}) }; await save(next); return next;
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** Reconcile displayed prompts only; this never acknowledges a bill as seen. */
export async function dismissReadPushes(session: Session, shown: { identifier: string; data: unknown }[], dismiss: (id: string) => Promise<void>,
  send: typeof request = request): Promise<void> {
  const owned = shown.filter(value => notificationForAccount(session, value.data) && value.data.type === 'new_bill' && uuid.test(String(value.data.event_id)) &&
    uuid.test(String(value.data.expense_id))).slice(0, 100);
  const ids = [...new Set(owned.map(value => String((value.data as Record<string, unknown>).expense_id)))].slice(0, 50);
  if (ids.length) {
    const unread = await send<{ notices: { id: string }[]; has_more: boolean }>(session, `/me/notifications?limit=100&expense_ids=${encodeURIComponent(ids.join(
      ','))}`);
    if (unread.has_more === false && Array.isArray(unread.notices) && unread.notices.every(value => value && typeof value.id === 'string' &&
      uuid.test(value.id))) {
      const remaining = new Set(unread.notices.map(value => value.id));
      for (const value of owned) {
        const data = value.data as Record<string, unknown>;
        if (ids.includes(String(data.expense_id)) && !remaining.has(String(data.event_id))) await dismiss(value.identifier);
      }
    }
  }
  const chats = shown.filter(value => notificationForAccount(session, value.data) && value.data.type === 'bill_chat' && uuid.test(value.data.event_id)).slice(0,
    100);
  if (!chats.length) return;
  const noticeIds = [...new Set(chats.map(value => String((value.data as Record<string, unknown>).event_id)))];
  const unread = await send<{ notices: { id: string }[] }>(session, `/me/chat-notifications?notice_ids=${encodeURIComponent(noticeIds.join(','))}`);
  if (!Array.isArray(unread.notices) || unread.notices.some(value => !value || !uuid.test(value.id))) return;
  const remaining = new Set(unread.notices.map(value => value.id));
  for (const value of chats) if (!remaining.has(String((value.data as Record<string, unknown>).event_id))) await dismiss(value.identifier);
}
export function notificationForAccount(session: Session | null, data: unknown): data is Record<string, string> {
  if (!session || !data || typeof data !== 'object' || Array.isArray(data)) return false;
  const value = data as Record<string, unknown>;
  if (value.recipient_user_id !== session.userId) return false;
  if (value.type !== 'group_membership') return value.type === 'new_bill' || value.type === 'bill_chat'
    || ['bill_updated', 'bill_deleted', 'payment_recorded', 'payment_reminder'].includes(String(value.type))
      && typeof value.event_id === 'string' && uuid.test(value.event_id) && typeof value.group_id === 'string' && uuid.test(value.group_id);
  if (typeof value.recipient_user_id !== 'string' || !/^[1-9]\d*$/.test(value.recipient_user_id)
    || typeof value.group_id !== 'string' || !uuid.test(value.group_id) || typeof value.event_id !== 'string'
    || Object.keys(value).some(key => !['type', 'event_id', 'recipient_user_id', 'group_id'].includes(key))) return false;
  const event = value.event_id.split(':');
  return event.length === 3 && event[0] === 'membership' && uuid.test(event[1]) && event[2] === value.recipient_user_id;
}

export async function notificationTarget(session: Session, data: unknown, send: typeof request = request): Promise<PushTarget | null> {
  if (!notificationForAccount(session, data) || !uuid.test(data.group_id ?? '')) return null;
  const groupOnly = ['group_membership', 'bill_deleted', 'payment_recorded', 'payment_reminder'].includes(data.type);
  if (!groupOnly && !uuid.test(data.expense_id ?? '')) return null;
  try {
    let group = await send<Group>(session, `/groups/${data.group_id}/summary`);
    if (group.id !== data.group_id) return null;
    if (groupOnly) return { group, expenseId: null };
    if (group.read_mode === 'summary' && !group.expenses.some(expense => expense.id === data.expense_id)) {
      try {
        const detail = await send<Expense & { group_id: string; group_version: number }>(session,
          `/groups/${group.id}/expenses/${data.expense_id}?version=${group.version}`);
        if (detail.group_id !== group.id || detail.group_version !== group.version) return null;
        group = { ...group, focused_expense: detail };
      } catch (error) { if (!(error instanceof ApiError && error.status === 404)) throw error; }
    }
    return { group, ...(data.type === 'bill_chat' ? { chat: true as const } : {}), expenseId: (group.expenses.some(expense => expense.id === data.expense_id &&
      (data.type === 'bill_chat' || !expense.deleted)) || group.focused_expense?.id === data.expense_id && (data.type === 'bill_chat' ||
      !group.focused_expense.deleted)) ? data.expense_id : null };
  } catch { return null; }
}
