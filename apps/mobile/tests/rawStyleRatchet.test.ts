import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { countRawStyles, findRawStyles, readBaseline } from '../scripts/raw-style-ratchet.ts';

test('raw style literals stay within the per-file baseline', () => {
  const baseline = readBaseline();
  const excess = Object.entries(countRawStyles()).flatMap(([file, count]) => {
    const ceiling = baseline[file] ?? 0;
    return count > ceiling ? [`${file}: ${count} raw values (baseline ${ceiling})`] : [];
  });
  assert.equal(excess.join('\n'), '', 'Use style tokens for new values');
});

test('style literals exclude data, conditions, and permitted values', () => {
  const source = ts.createSourceFile('sample.tsx', `
    const image = { width: 400, height: 300 };
    const edge = { marginLeft: -4, marginRight: 0 };
    const styles = StyleSheet.create({ item: { padding: 8, height: StyleSheet.hairlineWidth } });
    const view = <View contentContainerStyle={[edge, styles.item, { width: count > 2 ? 100 : 1, borderTopLeftRadius: 6 }]} />;
  `, ts.ScriptTarget.Latest, true);
  assert.deepEqual(findRawStyles(source).map(offset => source.text.slice(offset).match(/^\d+/)?.[0]), ['4', '8', '100', '6']);
});
