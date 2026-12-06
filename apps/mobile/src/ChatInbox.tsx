import { useLoading } from './LoadingOverlay';
import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { request } from './api';
import type { Session } from './types';
import { SectionHeading, Button, SettingsRow, useUI } from './ui';

type Conversation = { group_id: string; expense_id: string; group: string; bill: string; unread: number };
type Inbox = { conversations: Conversation[]; next_cursor: string | null };
export default function ChatInbox({ session, active, busy, onOpen, onEmptyChange }: { session: Session; active: boolean; busy: boolean; onOpen: (group: string, bill: string) => void; onEmptyChange?: (empty: boolean) => void }) {
  const { ui } = useUI(), [before, setBefore] = useState<string | null>(null), [pageRequest, setPageRequest] = useState(0), [error, setError] = useState(''), [paging, setPaging] = useState(false);
  const scope = JSON.stringify([session.baseUrl, session.userId, session.token]);
  const [saved, setSaved] = useState<{ scope: string; before: string | null; page: Inbox } | null>(null);
  const displayed = saved?.scope === scope ? saved : null;
  const page = displayed?.page;
  const emptyHandler = useRef(onEmptyChange); emptyHandler.current = onEmptyChange;
  useLoading(active && paging);
  function changePage(cursor: string | null) { setPaging(true); setBefore(cursor); setPageRequest(value => value + 1); }
  useEffect(() => {
    setError('');
    if (!active) { emptyHandler.current?.(false); return; }
    let stopped = false, failures = 0, controller: AbortController, timer: ReturnType<typeof setTimeout>;
    async function read() {
      emptyHandler.current?.(false);
      controller = new AbortController();
      try {
        const result = await request<Inbox>(session, '/me/chat-conversations?limit=20' + (before ? `&before=${encodeURIComponent(before)}` : ''), 'GET', undefined, 'json', controller.signal);
        if (!stopped) { setSaved({ scope, before, page: result }); setError(''); failures = 0; emptyHandler.current?.(!before && !result.conversations.length && !result.next_cursor); }
      } catch { if (!stopped) { emptyHandler.current?.(false); setError('Could not refresh unread chats.'); failures = Math.min(failures + 1, 2); } }
      finally { if (!stopped) setPaging(false); if (!stopped) timer = setTimeout(() => void read(), Math.min(60_000, 15_000 * 2 ** failures)); }
    }
    void read(); return () => { stopped = true; clearTimeout(timer); controller?.abort(); emptyHandler.current?.(false); };
  }, [session.baseUrl, session.userId, session.token, active, before, pageRequest]);
  if (!page?.conversations.length && !error && !before) return null;
  return <View role="region" accessibilityLabel="Unread chats" style={{ gap: 8 }}>
    <View style={{ gap: 8 }}>
    <SectionHeading>Unread chats</SectionHeading>
    <View>{page?.conversations.map(row => <SettingsRow key={`${row.group_id}|${row.expense_id}`} icon="people" label={`${row.bill} · ${row.group}`} value={`${row.unread} unread`} disabled={busy || paging || !active} onPress={() => onOpen(row.group_id, row.expense_id)} />)}</View>
    {displayed?.before && <Button title="Latest chats" kind="text" disabled={busy || paging || !active} onPress={() => changePage(null)} />}
    {page?.next_cursor && <Button title="Older chats" kind="text" disabled={busy || paging || !active} onPress={() => changePage(page.next_cursor)} />}
    {!!error && <Text style={ui.caption}>{error}</Text>}
    </View>
  </View>;
}
