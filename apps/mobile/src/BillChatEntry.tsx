import React, { useEffect, useState } from 'react';
import { request } from './api';
import { chatPath } from './billChat';
import type { Session } from './types';
import { PickerRow } from './PickerRow';

export function BillChatEntry({
  session,
  groupId,
  expenseId,
  active,
  disabled,
  onOpen,
}: {
  session: Session;
  groupId: string;
  expenseId: string;
  active: boolean;
  disabled: boolean;
  onOpen: () => void;
}) {
  const [unread, setUnread] = useState<number | null>(null),
    path = chatPath(groupId, expenseId);
  useEffect(() => {
    setUnread(null);
    if (!active) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>,
      controller: AbortController;
    async function read() {
      controller = new AbortController();
      try {
        const value = await request<{ unread: number }>(
          session,
          path + '/status',
          'GET',
          undefined,
          'json',
          controller.signal,
        );
        if (!stopped) setUnread(value.unread);
      } catch {
        /* Unread is unknown while offline; never mark it as zero. */
      } finally {
        if (!stopped) timer = setTimeout(() => void read(), 15_000);
      }
    }
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [session.baseUrl, session.userId, session.token, path, active]);
  return (
    <PickerRow
      label="Chat"
      icon="feedback"
      value={unread ? `${unread} unread` : undefined}
      disabled={disabled}
      onPress={onOpen}
    />
  );
}
