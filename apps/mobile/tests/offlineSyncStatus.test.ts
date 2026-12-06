import test from 'node:test';
import assert from 'node:assert/strict';
import { syncStatus } from '../src/syncState.ts';
import type { Command } from '../src/types.ts';
import { bill } from './offlineCoreTestHelpers.ts';

test('auth-held and revoked access require attention even with pending work; offline pending remains saved', () => {
 const base = { commands: [bill], confirmedAt: null, durable: true, syncing: false, problem: true };
 assert.equal(syncStatus(base).label, 'Saved on device');
 assert.equal(syncStatus({ ...base, reviewRequired: true }).label, 'Needs attention');
 assert.equal(syncStatus({ ...base, commands: [], reviewRequired: true }).label, 'Needs attention');
 assert.equal(syncStatus({ ...base, reviewRequired: false, problem: false }).label, 'Saved on device');
});

test('temporary storage alone does not demand attention; unsent work still does', () => {
 const idle = { commands: [] as Command[], pendingFiles: 0, confirmedAt: '2026-10-26T10:00:00Z', durable: false, syncing: false, problem: false };
 assert.equal(syncStatus(idle).label, 'Synced');
 assert.doesNotMatch(syncStatus(idle).detail, /export|keep this tab open|temporary/i);
 assert.equal(syncStatus({ ...idle, syncing: true }).label, 'Syncing');
 assert.equal(syncStatus({ ...idle, online: false }).label, 'Offline');
 for (const localWork of [{ commands: [bill] }, { pendingFiles: 1 }]) {
  const status = syncStatus({ ...idle, ...localWork });
  assert.equal(status.label, 'Needs attention');
  assert.match(status.detail, /closing or reloading/);
 }
 assert.equal(syncStatus({ ...idle, problem: true }).label, 'Online', 'read-only download failures do not imply unsent changes');
 assert.equal(syncStatus({ ...idle, reviewRequired: true }).label, 'Needs attention', 'account/access review remains visible');
});

test('incomplete offline downloads never imply an unsent user action', () => {
 const idle = { commands: [] as Command[], pendingFiles: 0, confirmedAt: null, durable: false, syncing: false, problem: true };
 assert.equal(syncStatus(idle).label, 'Online');
 assert.match(syncStatus(idle).detail, /Nothing is waiting to sync/);
 assert.equal(syncStatus({ ...idle, online: false }).label, 'Offline');
 assert.equal(syncStatus({ ...idle, commands: [{ ...bill, state: 'conflict' }] }).label, 'Needs attention');
});
