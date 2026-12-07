import { useLoading } from './LoadingOverlay';
import { useScrollPagination } from './useScrollPagination';
import * as Crypto from 'expo-crypto';
import { accountOwner, ApiError, request } from './api';
import {
  changeChatWork,
  chatMessageRows,
  chatPath,
  editRejectedChat,
  mergeChatMessages,
  queueChatMessage,
  readChatWork,
  sendChatMessage,
  startChatReads,
  visibleChatTokens,
} from './billChat';
import type { ChatDisplayMessage, ChatMessage, ChatPage, ChatWork } from './billChat';
import { getDatabase, storageIsDurable } from './native';
import type { Session } from './types';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Platform } from 'react-native';
import { useUI } from './ui';

export type BillChatProps = {
  session: Session;
  groupId: string;
  expenseId: string;
  active: boolean;
  online: boolean;
  onRead?: () => void;
  onUnsentChange?: (unsent: boolean) => void;
  billTitle?: string;
  billAmount?: string;
  onOpenBill?: () => void;
};

export function useBillChat({ session, groupId, expenseId, active, online, onRead, onUnsentChange }: BillChatProps) {
  const { motion } = useUI(), path = chatPath(groupId, expenseId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [page, setPage] = useState<ChatPage | null>(null), [work, setWork] = useState<ChatWork>({ draft: '', pending: [] });
  const [reconnected, setReconnected] = useState(0), [ready, setReady] = useState(false);
  const [error, setError] = useState(''), [sending, setSending] = useState('');
  const [visible, setVisible] = useState<string[]>([]), [policy, setPolicy] = useState(false), [working, setWorking] = useState(false);
  const [report, setReport] = useState<{ message: ChatMessage; kind: 'message' | 'user' } | null>(null);
  const [settings, setSettings] = useState(false), [newMessages, setNewMessages] = useState(false), [denied, setDenied] = useState(false);
  const list = useRef<FlatList<ChatDisplayMessage>>(null), rows = useRef(messages), viewable = useRef(visible);
  const follow = useRef(true), incoming = useRef<ChatMessage[]>([]), forceFollow = useRef(false);
  const alive = useRef(true), draft = useRef(''), laidOutMessages = useRef(false);
  const scope = `${accountOwner(session)}|${session.token}|${path}`, currentScope = useRef(scope); currentScope.current = scope;
  rows.current = messages; viewable.current = visible;
  const ackVisible = useRef<() => void>(() => {}), readFailed = useRef(false);
  const reads = useRef<ReturnType<typeof startChatReads> | null>(null);
  const sendingLock = useRef(false), composingLock = useRef(false), controlLock = useRef(false), acked = useRef(new Set<string>());
  const current = () => alive.current && currentScope.current === scope;
  const enabled = active && online && !denied, durable = storageIsDurable();
  const hasUnsent = !!work.draft || work.pending.length > 0, temporaryUnsent = !durable && hasUnsent;
  const unsentHandler = useRef(onUnsentChange); unsentHandler.current = onUnsentChange;
  useEffect(() => { if (ready) unsentHandler.current?.(hasUnsent); }, [ready, hasUnsent]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !temporaryUnsent) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [temporaryUnsent]);
  const viewability = useRef({ minimumViewTime: 500, viewAreaCoveragePercentThreshold: 50 });
  const onViewable = useRef(({ viewableItems }: { viewableItems: { isViewable: boolean; item: ChatDisplayMessage }[] }) => {
    setVisible(viewableItems.filter(row => row.isViewable && !row.item.pending).map(row => row.item.id));
  });
  useEffect(() => {
    alive.current = true;
    void getDatabase().then(db => readChatWork(db, session, path)).then(value => {
      if (!current()) return;
      draft.current = value.draft;
      setWork(value);
      setReady(true);
    }).catch(() => { if (current()) setError('Could not load saved messages. Reopen this chat to retry.'); });
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    reads.current = startChatReads(session, path, () => [...viewable.current, ...incoming.current.map(row => row.id)].slice(0, 50), (value, older) => {
      if (readFailed.current) { readFailed.current = false; setReconnected(value => value + 1); }
      ackVisible.current();
      setError(''); setPage(previous => older && previous ? { ...value, after_cursor: previous.after_cursor } : value);
      const unseen = value.messages.some(row => !rows.current.some(old => old.id === row.id));
      if (!older && unseen && rows.current.length && !follow.current) {
        incoming.current = mergeChatMessages(incoming.current, value.messages.filter(row => !rows.current.some(old => old.id === row.id)), value.removed_ids);
        setNewMessages(true);
        setMessages(previous => mergeChatMessages(previous, value.messages.filter(row => previous.some(old => old.id === row.id)), value.removed_ids));
      } else {
        const waiting = incoming.current; incoming.current = [];
        setMessages(previous => mergeChatMessages(previous, [...waiting, ...value.messages], value.removed_ids));
      }
    }, cause => {
      readFailed.current = true;
      setError(cause instanceof Error ? cause.message : 'Could not refresh messages.');
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) { setDenied(true); setMessages([]); setPage(null); }
    });
    return () => { reads.current?.stop(); reads.current = null; };
  }, [enabled, session.token, path]);
  useEffect(() => {
    if (!enabled) return;
    let controller: AbortController | undefined, running = false, cancelled = false;
    function acknowledge() {
      if (cancelled || running || !current()) return;
      const unseen = viewable.current.filter(id => !acked.current.has(id));
      const tokens = visibleChatTokens(rows.current, unseen, active);
      if (!tokens.length) return;
      controller = new AbortController(); running = true;
      void request(session, path + '/seen', 'POST', { tokens }, 'json', controller.signal).then(() => {
        if (cancelled || !current()) return;
        unseen.forEach(id => acked.current.add(id)); onRead?.();
      }).catch(() => { /* The next successful foreground read retries current visible IDs. */ }).finally(() => { running = false; });
    }
    ackVisible.current = acknowledge; acknowledge();
    return () => { cancelled = true; controller?.abort(); if (ackVisible.current === acknowledge) ackVisible.current = () => {}; };
  }, [enabled, visible.join(',')]);
  function typed(text: string) {
    draft.current = text; setWork(previous => ({ ...previous, draft: text }));
    void getDatabase().then(db => changeChatWork(db, session, path, value => ({ ...value, draft: text })))
      .catch(() => { if (current()) setError('Could not save this draft. Keep this chat open and retry.'); });
  }
  async function reloadWork() {
    const value = await readChatWork(await getDatabase(), session, path);
    if (current()) setWork({ ...value, draft: draft.current });
  }
  async function retry(id: string) {
    if (sendingLock.current || !enabled || !page?.can_send) return;
    sendingLock.current = true; setSending(id); setError('');
    try {
      const row = await sendChatMessage(await getDatabase(), session, path, id);
      if (current()) {
        const waiting = incoming.current;
        incoming.current = [];
        forceFollow.current = true;
        follow.current = true;
        setNewMessages(false);
        setMessages(previous => mergeChatMessages(previous, [...waiting, row]));
        reads.current?.refresh();
      }
    } catch (cause) { if (current()) setError(cause instanceof Error ? cause.message : 'Could not confirm the message. Retry it.'); }
    finally { sendingLock.current = false; if (current()) { setSending(''); await reloadWork(); } }
  }
  async function send(policyAccepted = false) {
    if (!ready || composingLock.current || sendingLock.current || !page?.can_send || !active) return;
    if (!policyAccepted && !page.policy_accepted) { setPolicy(true); return; }
    composingLock.current = true;
    const text = draft.current, id = Crypto.randomUUID();
    try {
      await queueChatMessage(await getDatabase(), session, path, id, text);
      if (!current()) return;
      if (draft.current === text) draft.current = '';
      follow.current = true; forceFollow.current = true; setNewMessages(false); await reloadWork();
      await retry(id);
    } catch (cause) { if (current()) setError(cause instanceof Error ? cause.message : 'Could not save the message.'); }
    finally { composingLock.current = false; }
  }
  async function control(action: () => Promise<void>) {
    if (controlLock.current || !enabled) return;
    controlLock.current = true; setWorking(true); setError('');
    try { await action(); reads.current?.refresh(); }
    catch (cause) { if (current()) setError(cause instanceof Error ? cause.message : 'Could not update chat.'); }
    finally { controlLock.current = false; if (current()) setWorking(false); }
  }
  async function block(id: string, blocked: boolean) {
    await request(session, path + '/block', 'PUT', { user_id: Number(id), blocked });
    reads.current?.refresh(true);
    if (blocked) incoming.current = incoming.current.filter(row => row.sender_id !== id);
    if (blocked && current()) setMessages(previous => previous.filter(row => row.sender_id !== id));
    if (current()) setPage(previous => {
      if (!previous) return previous;
      const name = rows.current.find(row => row.sender_id === id)?.sender ?? 'Participant';
      const blockedUsers = blocked ? [...previous.blocked_users, { id, name }] : previous.blocked_users.filter(row => row.id !== id);
      return { ...previous, blocked_users: blockedUsers };
    });
  }
  // Retry durable pending work on foreground/reconnect, never on every poll.
  useEffect(() => {
    let cancelled = false;
    if (ready && enabled && page?.can_send) void (async () => {
      const saved = await readChatWork(await getDatabase(), session, path);
      for (const row of saved.pending) {
        if (cancelled || !current() || row.rejected) break;
        await retry(row.id);
        const updated = await readChatWork(await getDatabase(), session, path);
        if (updated.pending.some(value => value.id === row.id)) break;
      }
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [ready, enabled, page?.can_send, reconnected]);
  function showNew() {
    const waiting = incoming.current; incoming.current = []; follow.current = true; forceFollow.current = true; setNewMessages(false);
    setMessages(previous => mergeChatMessages(previous, waiting)); list.current?.scrollToOffset({ offset: 0, animated: motion.enabled });
  }
  useLoading(working || enabled && !page && !messages.length && !error);
  const paging = useScrollPagination({ scope, cursor: page?.older_cursor, enabled, load: async signal => {
    follow.current = false; forceFollow.current = false;
    const before = new Set(rows.current.map(row => row.id));
    const value = await reads.current?.older(signal);
    return value ? value.messages.some(row => !before.has(row.id)) : null;
  } });
  const newestFirst = chatMessageRows(messages, work.pending, session.userId);
  return {
    path,
    page,
    work,
    error,
    setError,
    ready,
    sending,
    policy,
    setPolicy,
    working,
    report,
    setReport,
    settings,
    setSettings,
    newMessages,
    setNewMessages,
    denied,
    list,
    viewability,
    onViewable,
    follow,
    forceFollow,
    incoming,
    laidOutMessages,
    draft,
    enabled,
    durable,
    temporaryUnsent,
    messages,
    newestFirst,
    paging,
    current,
    typed,
    retry,
    send,
    control,
    block,
    showNew,
    setPage,
    setWork,
  };
}
