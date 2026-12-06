import type { MediaMetadata, PendingMediaUpload, PickedMedia } from '../src/media.ts';
import type { Session } from '../src/types.ts';

export const session: Session = { baseUrl: 'https://example.test', userId: '1', email: 'qa@example.test', token: 'synthetic' };

export const path = '/groups/g/expenses/e/attachments';

export const pending: PendingMediaUpload = {
  id: 'd2c160d0-847c-4ea1-b4f7-60d06d5994c6',
  path,
  file: { uri: 'file:///synthetic/staged.png', name: 'receipt.png', type: 'image/png', size: 15 },
};

export const metadata: MediaMetadata = { id: pending.id, name: 'receipt.jpg', content_type: 'image/jpeg', size: 10 };
