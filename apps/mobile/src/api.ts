import { reportSyncDiagnostic, traceDiagnosticRequest } from './syncDiagnostics.ts';
import { notifyReviewAction } from './reviewPolicy.ts';
import { readPrefetch, readScope } from './prefetch.ts';
import { recordConnection } from './connectivity.ts';
import type { Command, Expense, Group, LegacyRecovery, Session } from './types';
import { sessionRequest } from './transport.ts';
export { requestEmailCode, confirmEmailCode, signOut as endSession } from './transport.ts';
export type { EmailCodeChallenge } from './transport.ts';
import { acceptCommand, bindLegacyGroup, markCommand, pendingCommands, readGroup, readLegacyRecovery, readLegacySource, reconcileGroupCache, readVisibleGroup, listGroups, saveGroup, readExpenseHistory, saveExpenseHistory, forgetExpenseHistory, groupCacheHeads } from './storage.ts';
import type { ExpenseHistoryPage } from './expenseHistory';
import type { AcceptedMembership, Database, MembershipReceipt } from './storage.ts';
import { legacyMatchesServer, previewPending } from './ledger.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function accountOwner(session: Session): string { return `${session.baseUrl}|${session.userId}`; }

export function expensePayload(expense: Expense, updating = false): Record<string, unknown> {
  const { id, description, total, paid, split, date, time, category, category_auto, notes } = expense;
  return { id, description, total, paid, split, date, ...(time !== undefined ? { time } : {}), category, notes, ...(typeof category_auto === 'boolean' ? { category_auto } : {}), ...(updating ? { version: expense.version } : {}) };
}

export function cachedRead<T>(session: Session, path: string): T | undefined { return readPrefetch.peek<T>(readScope(session), path); }
export function rememberRead<T>(session: Session, path: string, value: T): void { readPrefetch.confirm(readScope(session), path, value); }
export function invalidateRead(session: Session, path: string): void { readPrefetch.invalidate(readScope(session), path); }
export function prefetchRead<T>(session: Session, path: string): Promise<T | undefined> {
  return readPrefetch.warm<T>(readScope(session), path, signal => networkRequest<T>(session, path, 'GET', undefined, 'json', signal));
}
export async function request<T>(session: Session, path: string, method = 'GET', body?: unknown, responseType: 'json' | 'text' = 'json', signal?: AbortSignal): Promise<T> {
  if (method === 'GET' && responseType === 'json') return readPrefetch.read<T>(readScope(session), path, shared => networkRequest<T>(session, path, method, body, responseType, shared), signal);
  if (method !== 'GET') readPrefetch.invalidate(readScope(session));
  try { return await networkRequest<T>(session, path, method, body, responseType, signal); }
  finally { if (method !== 'GET') readPrefetch.invalidate(readScope(session)); }
}
// A failed advisory probe must not turn off its own recovery loop.
export function readLedgerHeads(session: Session, signal?: AbortSignal): Promise<{ groups: { id: string; version: number; hidden: boolean }[] }> {
  return networkRequest<{ groups: { id: string; version: number; hidden: boolean }[] }>(session, '/me/ledger-heads', 'GET', undefined, 'json', signal, false).then(value => { recordConnection(true); return value; });
}
function networkRequest<T>(session: Session, path: string, method: string, body: unknown, responseType: 'json' | 'text', signal?: AbortSignal, connectionHint = true): Promise<T> {
  return traceDiagnosticRequest({ userId: session.userId, method, route: `/api/v1${path}` }, () => performNetworkRequest<T>(session, path, method, body, responseType, signal, connectionHint));
}
async function performNetworkRequest<T>(session: Session, path: string, method: string, body: unknown, responseType: 'json' | 'text', signal?: AbortSignal, connectionHint = true): Promise<T> {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15_000);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const response = await sessionRequest(session, `/api/v1${path}`, {
      method, headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
    }).catch(error => { if (signal?.aborted) throw error; if (connectionHint) recordConnection(false); throw new Error('Could not connect. Your saved changes stay on this device.'); });
    if (connectionHint) recordConnection(true);
    if (responseType === 'text' && response.ok) return await response.text() as T;
    if (!response.headers.get('content-type')?.includes('json')) throw new ApiError(response.ok ? 502 : response.status, 'The service is temporarily unavailable. Try again later.');
    const data = await response.json();
    if (!response.ok) throw new ApiError(response.status, String(data.detail ?? data.error ?? `Request failed (${response.status})`));
    return data as T;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

// Never replay a command under another account or backend. GET follows the
// idempotent write so a lost response can be recovered by retrying the same ID.
const outboxSyncs = new WeakMap<Database, Map<string, Promise<Record<string, unknown>[]>>>();
export async function syncOutbox(db: Database, session: Session, mode: 'full' | 'summary' = 'full', stopAfterCommandId?: string, current: () => boolean = () => true): Promise<Record<string, unknown>[]> {
  let jobs = outboxSyncs.get(db);
  if (!jobs) { jobs = new Map(); outboxSyncs.set(db, jobs); }
  const key = accountOwner(session), previous = jobs.get(key);
  // Each caller re-reads the queue after earlier replay settles. Do not return an
  // older caller's receipts for a newly queued action or skip a conflict hold.
  const job = (previous ?? Promise.resolve()).catch(() => {}).then(() => drainOutbox(db, session, mode, stopAfterCommandId, current));
  jobs.set(key, job);
  try { return await job; } finally { if (jobs.get(key) === job) jobs.delete(key); }
}
async function drainOutbox(db: Database, session: Session, mode: 'full' | 'summary', stopAfterCommandId: string | undefined, current: () => boolean): Promise<Record<string, unknown>[]> {
  if (!current()) throw new Error('The signed-in account changed.');
  const owner = accountOwner(session);
  const receipts: Record<string, unknown>[] = [];
  const pending = await pendingCommands(db, owner);
  reportSyncDiagnostic({ phase: 'started', userId: session.userId, pending_count: pending.length });
  for (const queued of pending) {
    if (!current()) throw new Error('The signed-in account changed.');
    const claim: { command?: Command } = {};
    await db.withExclusiveTransactionAsync(async tx => {
      const latest = (await pendingCommands(tx, owner, 1))[0];
      // A removal or reviewed replacement changes the queue boundary. Let the
      // next drainer start from it rather than bypassing an earlier change.
      if (!latest || latest.command_id !== queued.command_id) return;
      if (!current()) throw new Error('The signed-in account changed.');
      if (latest.state !== 'pending') throw new Error('Review the earlier saved change to continue syncing your bills.');
      await tx.runAsync("UPDATE outbox SET attempted=1,state='pending',error=NULL WHERE owner=? AND command_id=?", owner, latest.command_id);
      claim.command = latest;
    });
    if (!claim.command) break;
    const command = claim.command;
    let writeAccepted = false;
    try {
      if (!current()) throw new Error('The signed-in account changed.');
      const receipt = await request<Record<string, unknown>>(session, command.path, command.method, command.body);
      writeAccepted = true;
      const membership = command.method === 'POST' && [
        `/groups/${command.group_id}/leave`, `/groups/${command.group_id}/restore`,
      ].includes(command.path);
      if (membership) {
        if (receipt.id !== command.group_id || !Number.isSafeInteger(receipt.version)
          || !(command.path.endsWith('/restore') ? receipt.disposition === 'restored' : ['left', 'hidden'].includes(String(receipt.disposition)))) {
          throw new Error('The membership update could not be confirmed. Try again.');
        }
        await refreshGroups(db, session, mode, { commandId: command.command_id, receipt: receipt as MembershipReceipt });
      } else {
        const quickSplit = command.path === '/quick-splits/expenses';
        const groupId = quickSplit ? receipt.id : command.group_id;
        if (typeof groupId !== 'string' || quickSplit && (receipt.expense_id !== command.body.id || !Number.isSafeInteger(receipt.version) || typeof receipt.expense_id !== 'string')) {
          throw new Error('Could not confirm the saved quick split. Try syncing again.');
        }
        const previous = mode === 'summary' ? await readVisibleGroup(db, owner, groupId) : null;
        const group = await retainHistoryWindow(session, await fetchGroup(session, groupId, mode), previous?.group, current);
        await acceptCommand(db, owner, command.command_id, group, quickSplit ? { draftGroupId: command.group_id, expenseId: String(receipt.expense_id) } : undefined);
      }
      reportSyncDiagnostic({ phase: 'accepted', userId: session.userId, pending_count: pending.length - receipts.length - 1 });
      notifyReviewAction(owner, command);
      receipts.push(receipt);
      if (!current() || command.command_id === stopAfterCommandId) break;
    } catch (error) {
      reportSyncDiagnostic({ phase: 'failed', userId: session.userId, pending_count: pending.length - receipts.length, ...(error instanceof ApiError ? { status: error.status } : {}) }, error);
      if (!writeAccepted && error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401 && error.status !== 429) {
        await markCommand(db, owner, command.command_id, error.status === 409 ? 'conflict' : 'rejected', error.message);
      }
      throw error;
    }
  }
  return receipts;
}

export async function fetchGroup(session: Session, id: string, mode: 'full' | 'summary' = 'summary'): Promise<Group> {
  const group = await request<Group>(session, `/groups/${encodeURIComponent(id)}${mode === 'summary' ? '/summary' : ''}`);
  if (mode === 'summary' && (group.read_mode !== 'summary' || !group.history || !group.totals)) throw new Error('Could not load the complete group balance. Try again.');
  return group;
}

// Preserve downloaded browsing depth using fresh authorized rows, never old revision text.
export async function retainHistoryWindow(session: Session, group: Group, previous?: Group, current = () => true): Promise<Group> {
  const window = previous?.history?.transactions;
  if (group.read_mode !== 'summary' || !group.transactions || group.id !== previous?.id || group.version === previous.version
    || window?.cursor && !window.query || !previous.transactions) return group;
  const key = (row: NonNullable<Group['transactions']>[number]) => `${row.kind}:${row.kind === 'bill' ? row.bill.id : row.payment.id}`;
  if (!window?.query && previous.transactions.length <= group.transactions.length) return group;
  const query = window?.query ?? '', last = previous.transactions.length ? key(previous.transactions.at(-1)!) : '', target = previous.transactions.length;
  let rows = query ? [] as NonNullable<Group['transactions']> : [...group.transactions];
  let cursor = query ? null : group.history?.transactions?.next_cursor, first = !!query;
  const cursors = new Set<string>();
  // Re-run an active filter at the new revision; never replace it with unrelated rows.
  // One extra page covers a shifted boundary without an unbounded background catch-up.
  while (first || cursor && rows.length < target + 50 && (rows.length < target || !rows.some(row => key(row) === last))) {
    if (!current()) throw new Error('The signed-in account changed.');
    if (!first && cursor && cursors.has(cursor)) throw new ApiError(409, 'History changed. Refresh before continuing.');
    if (cursor) cursors.add(cursor);
    const params = new URLSearchParams({ version: String(group.version), limit: '50', deleted: 'all' });
    if (cursor) params.set('cursor', cursor);
    if (query) params.set('q', query);
    const page = await request<{ read_mode: string; group_id: string; version: number; items: NonNullable<Group['transactions']>; next_cursor: string | null }>(session, `/groups/${group.id}/history/transactions?${params}`);
    if (!current()) throw new Error('The signed-in account changed.');
    if (page.read_mode !== 'page' || page.group_id !== group.id || page.version !== group.version || !Array.isArray(page.items)) throw new ApiError(409, 'History changed. Refresh before continuing.');
    const keys = new Set(rows.map(key));
    const added = page.items.filter(row => { const id = key(row); if (keys.has(id)) return false; keys.add(id); return true; });
    rows.push(...added); cursor = page.next_cursor; first = false;
    if (!added.length) break;
  }
  return { ...group, transactions: rows, history: { ...group.history, transactions: { ...group.history?.transactions, query, cursor: null, previous: [], next_cursor: cursor ?? null } } };
}

// The complete authorized index is the pruning boundary. Changed groups still
// use complete snapshots; unchanged first-page windows need no extra GET or write.
export async function refreshGroups(db: Database, session: Session, mode: 'full' | 'summary' = 'full', acceptedMembership?: AcceptedMembership, options: { groupIds?: string[]; current?: () => boolean } = {}): Promise<string[]> {
  const owner = accountOwner(session), before = await groupCacheHeads(db, owner), index = await request<{ quick_split_guest_ids?: boolean; profile_photos?: Record<string, import("./types").ProfilePhoto>; groups: { id: string; version: number; hidden?: boolean }[] }>(session, '/groups');
  if (!Array.isArray(index.groups) || new Set(index.groups.map(row => row.id)).size !== index.groups.length || index.groups.some(row => !row.id || !Number.isSafeInteger(row.version) || (row.hidden !== undefined && typeof row.hidden !== 'boolean'))) throw new Error('The group refresh was incomplete. Try again.');
  const snapshots: Group[] = [];
  const complete = (group: Group | undefined): group is Group => !!group && Array.isArray(group.participants) && Array.isArray(group.expenses) && Array.isArray(group.settlements) && Array.isArray(group.transfers) && Array.isArray(group.activity) && !!group.balances;
  const withVisibility = (group: Group, hidden: boolean): Group => {
    const visible = !!group.hidden === hidden ? group : { ...group, hidden };
    return index.profile_photos ? { ...visible, participants: visible.participants.map(person => ({ ...person,
      profile_photo: !person.removed && person.user_id != null ? index.profile_photos![String(person.user_id)] ?? null : null })) } : visible;
  };
  for (const row of index.groups) {
    const cached = await (mode === 'summary' ? readVisibleGroup : readGroup)(db, owner, row.id);
    if (options.current && !options.current()) throw new Error('The signed-in account changed.');
    const needsGuestIds = index.quick_split_guest_ids === true && cached?.group.participants?.some(person =>
      !person.removed && person.user_id == null && person.quick_split_guest_id === undefined);
    if (!needsGuestIds && options.groupIds && !options.groupIds.includes(row.id) && cached?.kind === 'shared' && complete(cached.group)) { snapshots.push(withVisibility(cached.group, row.hidden === true)); continue; }
    // An older or filtered browsing page is not the unfiltered first page.
    if (!needsGuestIds && cached?.kind === 'shared' && complete(cached.group) && cached.group.id === row.id && cached.group.version === row.version && cached.group.attribution_version === 1 && typeof cached.group.simplify_debts === 'boolean' && cached.group.participants.every(person => typeof person.recorded_name === 'string' && person.account_email !== undefined) && (mode === 'summary' ? cached.group.read_mode === 'summary' && Array.isArray(cached.group.transactions) && !!cached.group.history?.transactions && !cached.group.history.transactions.cursor && !cached.group.history.transactions.query : !cached.group.read_mode)) snapshots.push(withVisibility(cached.group, row.hidden === true));
    else {
      const group = await fetchGroup(session, row.id, mode);
      if (!complete(group) || group.id !== row.id || group.version < row.version) throw new Error('The group refresh was incomplete. Try again.');
      snapshots.push(withVisibility(await retainHistoryWindow(session, group, cached?.group, options.current), row.hidden === true));
    }
  }
  if (options.current && !options.current()) throw new Error('The signed-in account changed.');
  return reconcileGroupCache(db, owner, snapshots, acceptedMembership, options.current, before);
}

// Called only after the person explicitly chooses this account and their name.
// Queue immutable existing API commands before sending anything to the server.
export async function claimLegacyGroup(db: Database, session: Session, groupId: string, selfId: string, uuid: () => string, send: typeof request = request): Promise<{ status: LegacyRecovery['status']; groupId: string; reason: string | null }> {
  const owner = accountOwner(session), source = await readLegacySource(db, groupId);
  if (!source) {
    const previous = await readLegacyRecovery(db, owner, groupId);
    if (!previous) throw new Error('These phone records are no longer available to this account.');
    return { status: previous.status, groupId, reason: previous.reason };
  }
  if (!source.group.participants.some(person => person.id === selfId)) throw new Error('Choose which person you are.');
  let server: Group | null;
  try { server = await send<Group>(session, `/groups/${groupId}`); }
  catch (error) { if (!(error instanceof ApiError && error.status === 404)) throw error; server = null; }
  if (server && server.id !== groupId) throw new Error('The service returned another group. Try again.');
  if (server && server.participants.find(person => String(person.user_id) === session.userId)?.id !== selfId) throw new Error('Choose the person already linked to this account in the server group.');
  const cached = await readGroup(db, owner, groupId), pending = (await pendingCommands(db, owner)).filter(row => row.group_id === groupId);
  let canonical = server, status: LegacyRecovery['status'] = 'conflict', reason: string | null = 'These phone records could not be safely matched to this account. Their original data is saved for review; server records were not changed.';
  const commands: Command[] = [];
  const append = (method: Command['method'], path: string, body: Record<string, unknown>) => {
    const command_id = uuid(); commands.push({ command_id, group_id: groupId, method, path, body: { ...body, command_id }, state: 'pending', error: null });
  };
  if (!source.commands.length && server && legacyMatchesServer(source.group, server)) { status = 'existing'; reason = null; }
  else if (!source.commands.length && !server && cached?.group.version === 0 && pending.some(row => row.path === '/groups' && row.body.self_participant_id === selfId)) {
    try { if (legacyMatchesServer(source.group, previewPending(cached.group, pending))) { status = 'queued'; reason = null; canonical = cached.group; } } catch { /* Preserve both records for review. */ }
  } else if (!source.commands.length && !server && !cached && !pending.length && !source.group.opening_balance && !source.group.participants.some(person => person.removed)) {
    const group = source.group;
    append('POST', '/groups', { id: group.id, name: group.name, participants: group.participants.map(({ id, name }) => ({ id, name })), self_participant_id: selfId, ...(group.simplify_debts === false ? { simplify_debts: false } : {}), is_direct: !!group.is_direct });
    for (const expense of group.expenses) {
      append('POST', `/groups/${groupId}/expenses`, expensePayload(expense));
      if (expense.deleted) append('POST', `/groups/${groupId}/expenses/${expense.id}/reverse`, { version: 1 });
    }
    for (const payment of group.settlements) {
      append('POST', `/groups/${groupId}/settlements`, { id: payment.id, sender: payment.sender, recipient: payment.recipient, amount: payment.amount, date: payment.date ?? null });
      if (payment.reversed) append('POST', `/groups/${groupId}/settlements/${payment.id}/reverse`, {});
    }
    if (group.archived) append('POST', `/groups/${groupId}/archive`, { archived: true });
    canonical = { ...group, version: 0, owner_id: Number(session.userId), participants: group.participants.map(({ id, name }) => ({ id, name, user_id: id === selfId ? Number(session.userId) : null })), expenses: [], settlements: [], balances: Object.fromEntries(group.participants.map(person => [person.id, '0'])), transfers: [], activity: [], archived: false };
    status = 'queued'; reason = null;
  }
  await bindLegacyGroup(db, owner, { ...source, selfId, status, reason }, canonical, commands);
  return { status, groupId, reason };
}

// Reuse the existing full-snapshot cache for offline reading. The index and
// on-screen summary remain bounded; an interrupted download is never complete.
export async function cacheOfflineGroups(db: Database, session: Session, current: () => boolean = () => true): Promise<void> {
  const owner = accountOwner(session);
  for (const row of await listGroups(db, owner)) {
    if (!current()) throw new Error('The signed-in account changed.');
    const full = await db.getFirstAsync<{ kind: string; version: number; attribution: number }>("SELECT kind,json_extract(snapshot,'$.attribution_version') AS attribution,json_extract(snapshot,'$.version') AS version FROM groups_cache WHERE owner=? AND id=?", owner, row.group.id);
    if (full?.kind === 'shared' && full.version >= row.group.version && full.attribution === 1) continue;
    const group = await fetchGroup(session, row.group.id, 'full');
    if (!current()) throw new Error('The signed-in account changed.');
    if (group.id !== row.group.id || group.read_mode || !Number.isSafeInteger(group.version) || group.version < row.group.version || !Array.isArray(group.participants) || !Array.isArray(group.expenses) || !Array.isArray(group.settlements) || !Array.isArray(group.activity) || !Array.isArray(group.transfers) || !group.balances) throw new Error('Some group records have not downloaded. Reconnect to finish.');
    // The authoritative index may revoke membership while this GET is in flight.
    await db.withExclusiveTransactionAsync(async tx => {
      const authorized = await readVisibleGroup(tx, owner, group.id);
      if (!current() || authorized?.kind !== 'shared' || authorized.group.version !== row.group.version) throw new Error('Group access changed while downloading. Refresh to continue.');
      await saveGroup(tx, owner, group, 'shared');
      if (!current()) throw new Error('The signed-in account changed.');
    });
  }
  // One sequential, bounded pass. Partial pages persist and the next existing
  // foreground sync resumes them; no complete checkpoint until every tail ends.
  let pagesLeft = 20;
  for (const row of await listGroups(db, owner)) {
    const full = await db.getFirstAsync<{ version: number }>("SELECT json_extract(snapshot,'$.version') AS version FROM groups_cache WHERE owner=? AND id=? AND kind='shared'", owner, row.group.id);
    if (!current() || !full || full.version < row.group.version) throw new Error('Records changed while downloading. Reconnect to finish.');
    for (const expense of (await readGroup(db, owner, row.group.id))!.group.expenses) {
      let history = await readExpenseHistory(db, owner, row.group.id, expense.id, full.version);
      while (!history || history.next_before !== null) {
        if (!current() || pagesLeft-- <= 0) throw new Error('Version history download is incomplete. Reconnect to finish.');
        const before = history?.next_before ?? undefined;
        try {
          const page = await request<ExpenseHistoryPage>(session, `/groups/${row.group.id}/expenses/${expense.id}/versions?limit=50${before === undefined ? '' : `&before=${before}`}`);
          history = await saveExpenseHistory(db, owner, row.group.id, expense.id, page, before, current);
        } catch (error) {
          if (current() && error instanceof ApiError && [401, 403, 404, 409].includes(error.status)) await forgetExpenseHistory(db, owner, row.group.id, expense.id);
          throw error;
        }
      }
    }
  }
}
