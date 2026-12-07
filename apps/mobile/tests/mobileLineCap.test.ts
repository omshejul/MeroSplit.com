import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const mobile = new URL('../', import.meta.url);
const cap = 300;
// Existing files at the origin/main baseline. Remove these entries in PR C.
const ceilings: Partial<Record<string, number>> = {
  'App.tsx': 1768, // Existing application routing and session code.
};

const directories = ['src', 'tests'];
const mobileFiles = directories.flatMap(folder =>
  readdirSync(new URL(`./${folder}/`, mobile), { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file))
    .map(file => `${folder}/${file}`),
);

test('mobile source and tests stay within the line cap and existing oversize files cannot grow', () => {
  const violations = ['App.tsx', ...mobileFiles].flatMap((file) => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    const lines = source.replace(/\r?\n$/, '').split('\n').length;
    const limit = ceilings[file] ?? cap;
    return lines > limit ? [`${file} has ${lines} lines (limit ${limit})`] : [];
  });
  assert.deepEqual(violations, []);
});

test('mobile source and test lines are at most 160 characters', () => {
  const limit = 160;
  const violations = mobileFiles.flatMap(file => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    return source.split(/\r?\n/).flatMap((line, index) =>
      line.length > limit ? [`${file}:${index + 1} has ${line.length} characters (limit ${limit})`] : [],
    );
  });
  assert.deepEqual(violations, []);
});

test('the remaining App.tsx lines over 160 characters cannot grow', () => {
  const source = readFileSync(new URL('App.tsx', mobile), 'utf8');
  const longLines = source.split(/\r?\n/).filter(line => line.length > 160).length;
  assert.ok(longLines <= 172, `App.tsx has ${longLines} lines over 160 characters (limit 172)`);
});
