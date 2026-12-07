import { useLoading } from './LoadingOverlay';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { StatusChip } from './StatusChip';
import ListRow from './ListRow';
import RowGroup from './RowGroup';
import PaginationFooter from './PaginationFooter';
import { request } from './api';
import type { Session } from './types';
import { SectionHeading, Button, IconBadge, useUI } from './ui';
import { cardLayout, cardTileRadius } from './theme';

type Conversation = { group_id: string; expense_id: string; group: string; bill: string; unread: number };
type Inbox = { conversations: Conversation[]; next_cursor: string | null };
export default function ChatInbox({
  session,
  active,
  busy,
  onOpen,
  onEmptyChange,
}: {
  session: Session;
  active: boolean;
  busy: boolean;
  onOpen: (group: string, bill: string) => void;
  onEmptyChange?: (empty: boolean) => void;
}) {
  const { ui } = useUI(),
    [before, setBefore] = useState<string | null>(null),
    [pageRequest, setPageRequest] = useState(0),
    [error, setError] = useState(''),
    [paging, setPaging] = useState(false);
  const scope = JSON.stringify([session.baseUrl, session.userId, session.token]);
  const [saved, setSaved] = useState<{ scope: string; before: string | null; page: Inbox } | null>(null);
  const displayed = saved?.scope === scope ? saved : null;
  const page = displayed?.page;
  const emptyHandler = useRef(onEmptyChange);
  emptyHandler.current = onEmptyChange;
  useLoading(active && paging);
  function changePage(cursor: string | null) {
    setPaging(true);
    setBefore(cursor);
    setPageRequest((value) => value + 1);
  }
  useEffect(() => {
    setError('');
    if (!active) {
      emptyHandler.current?.(false);
      return;
    }
    let stopped = false,
      failures = 0,
      controller: AbortController,
      timer: ReturnType<typeof setTimeout>;
    async function read() {
      emptyHandler.current?.(false);
      controller = new AbortController();
      try {
        const result = await request<Inbox>(
          session,
          '/me/chat-conversations?limit=20' + (before ? `&before=${encodeURIComponent(before)}` : ''),
          'GET',
          undefined,
          'json',
          controller.signal,
        );
        if (!stopped) {
          setSaved({ scope, before, page: result });
          setError('');
          failures = 0;
          emptyHandler.current?.(!before && !result.conversations.length && !result.next_cursor);
        }
      } catch {
        if (!stopped) {
          emptyHandler.current?.(false);
          setError('Could not refresh unread chats.');
          failures = Math.min(failures + 1, 2);
        }
      } finally {
        if (!stopped) setPaging(false);
        if (!stopped) timer = setTimeout(() => void read(), Math.min(60_000, 15_000 * 2 ** failures));
      }
    }
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      emptyHandler.current?.(false);
    };
  }, [session.baseUrl, session.userId, session.token, active, before, pageRequest]);
  if (!page?.conversations.length && !error && !before) return null;
  const disabled = busy || paging || !active;
  return (
    <View role="region" accessibilityLabel="Unread chats" style={{ gap: 8 }}>
      <SectionHeading parentGap={8}>Unread chats</SectionHeading>
      <RowGroup>
        {page?.conversations.map((row) => (
          <ListRow
            flat
            key={`${row.group_id}|${row.expense_id}`}
            accessibilityLabel={`${row.bill}, ${row.group}, ${row.unread} unread`}
            leading={<IconBadge name="feedback" size={21} diameter={cardLayout.leadingSize} radius={cardTileRadius} />}
            trailing={<StatusChip label={`${row.unread} unread`} />}
            disabled={disabled}
            onPress={() => onOpen(row.group_id, row.expense_id)}
          >
            <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowTitle}>{row.bill}</Text>
            <Text numberOfLines={1} ellipsizeMode="tail" style={ui.rowSub}>{row.group}</Text>
          </ListRow>
        ))}
      </RowGroup>
      <PaginationFooter automatic actionKind="tonal" disabled={disabled} error={error}
        paging={{
          loading: false, canLoadMore: false, failed: !!error,
          loadMore: () => changePage(page?.next_cursor ?? null), retry: () => changePage(before),
        }}>
        {(displayed?.before || page?.next_cursor) && (
          <View style={{ gap: 12 }}>
            {displayed?.before && <Button title="Latest chats" kind="tonal" disabled={disabled} onPress={() => changePage(null)} />}
            {page?.next_cursor && (
              <Button title="Older chats" kind="tonal" disabled={disabled} onPress={() => changePage(page.next_cursor)} />
            )}
          </View>
        )}
      </PaginationFooter>
    </View>
  );
}
