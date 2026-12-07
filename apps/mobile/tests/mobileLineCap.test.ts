import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const mobile = new URL('../', import.meta.url);
const cap = 300;
const directories = ['src', 'tests'];
const mobileFiles = ['App.tsx', ...directories.flatMap(folder =>
  readdirSync(new URL(`./${folder}/`, mobile), { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file))
    .map(file => `${folder}/${file}`),
)];

test('mobile source and tests stay within the line cap', () => {
  const violations = mobileFiles.flatMap(file => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    const lines = source.replace(/\r?\n$/, '').split('\n').length;
    return lines > cap ? [`${file} has ${lines} lines (limit ${cap})`] : [];
  });
  assert.deepEqual(violations, []);
});

test('mobile source and test lines are at most 160 characters', () => {
  const violations = mobileFiles.flatMap(file => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    return source.split(/\r?\n/).flatMap((line, index) =>
      line.length > 160 ? [`${file}:${index + 1} has ${line.length} characters (limit 160)`] : [],
    );
  });
  assert.deepEqual(violations, []);
});
