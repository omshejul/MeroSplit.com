import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const mobile = new URL('../', import.meta.url);
const cap = 300;
const directories = ['src', 'tests', 'qa'];
// Keep this native tab file byte-identical to main on purpose. Allow only its existing long line.
const nativeTabLine = { file: 'src/TabBarSurface.ios.tsx', index: 24, length: 183 };
const mobileFiles = ['App.tsx', ...directories.flatMap(folder =>
  readdirSync(new URL(`./${folder}/`, mobile), { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(?:tsx?|[cm]js)$/.test(file))
    .map(file => `${folder}/${file}`),
)];

test('mobile source, tests and QA stay within the line cap', () => {
  const violations = mobileFiles.flatMap(file => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    const lines = source.replace(/\r?\n$/, '').split('\n').length;
    return lines > cap ? [`${file} has ${lines} lines (limit ${cap})`] : [];
  });
  assert.deepEqual(violations, []);
});

test('mobile source, test and QA lines are at most 160 characters', () => {
  const violations = mobileFiles.flatMap(file => {
    const source = readFileSync(new URL(file, mobile), 'utf8');
    return source.split(/\r?\n/).flatMap((line, index) => {
      if (file === nativeTabLine.file && index === nativeTabLine.index && line.length === nativeTabLine.length) return [];
      return line.length > 160 ? [`${file}:${index + 1} has ${line.length} characters (limit 160)`] : [];
    });
  });
  assert.deepEqual(violations, []);
});
