import { DatabaseSync } from 'node:sqlite';
import { channelPreferences, channelSummary, clearNotificationChannels, type Channels } from '../src/channelPreferences.ts';
import { sqliteAdapter } from './sqlite.ts';

export const base: Channels = {
  email_notifications: false,
  email_available: true,
  legacy_muted: false,
  statement_enabled: false,
  statement_frequency: 'monthly',
};

export const uuid = () => '21c44bb2-bd68-414a-b0b1-295d9ae28901';

export const tick = async () => { for (let i=0;i<80;i++) await Promise.resolve(); };

export function database(file = ':memory:') {
  const raw = new DatabaseSync(file),
    db = sqliteAdapter(raw);
  let queue = Promise.resolve();
  const tx = db.withExclusiveTransactionAsync;
  db.withExclusiveTransactionAsync = (task) => {
    const work = queue.catch(() => {}).then(() => tx(task));
    queue = work;
    return work;
  };
  return { raw, db };
}
