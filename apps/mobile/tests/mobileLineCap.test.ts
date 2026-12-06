import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const mobile = new URL('../', import.meta.url);
const cap = 300;
// Existing files at the origin/main baseline. Remove these entries in PR C.
const ceilings: Partial<Record<string, number>> = {
  'App.tsx': 1768, // Existing application routing and session code.
  'src/GroupScreen.tsx': 510, // Existing group timeline and balances.
  'src/MembersScreen.tsx': 459, // Existing members and group settings.
  'src/SettleForm.tsx': 336, // Existing settlement and UPI flows.
  'src/storage.ts': 390, // Existing database and sync operations.
};

test('mobile source stays within the line cap and existing oversize files cannot grow', () => {
  const sourceFiles = readdirSync(new URL('./src/', mobile), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => `src/${file}`);
  const violations = ['App.tsx', ...sourceFiles].flatMap((file) => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    const lines = source.replace(/\r?\n$/, '').split('\n').length;
    const limit = ceilings[file] ?? cap;
    return lines > limit ? [`${file} has ${lines} lines (limit ${limit})`] : [];
  });
  assert.deepEqual(violations, []);
});
