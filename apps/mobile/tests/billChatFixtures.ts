import {
  changeChatWork,
  chatPath,
  editRejectedChat,
  flushChatWrites,
  mergeChatMessages,
  queueChatMessage,
  readChatWork,
  sendChatMessage,
  startChatReads,
  visibleChatTokens,
} from '../src/billChat.ts';
import type { ChatMessage, ChatPage } from '../src/billChat.ts';
import type { Session } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://example.test', userId: '1', email: 'qa@example.test', token: 'synthetic' };

export const path = chatPath('group', 'bill');

export const message = (id = '1', client_id = 'client'): ChatMessage => ({
  id,
  client_id,
  sender_id: '1',
  sender: 'Asha',
  text: 'Synthetic text',
  hidden: false,
  created_at: '2026-10-19T10:00:00Z',
  seen_token: `seen-${id}`,
});

export const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
