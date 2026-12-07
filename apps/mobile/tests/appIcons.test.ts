import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import {
  appIconFromNative,
  appIconLabel,
  appIcons,
  isAppIconChoice,
  markPaths,
  markTransform,
  nativeIconName,
  resolveAppIcon,
  themeAppIcon,
} from '../src/appIcons.ts';
import { colorFamilies, isColorFamily } from '../src/theme.ts';
import { buildAppIconBundles, primaryImageName } from '../scripts/generate-app-icons.ts';
import { brand } from './appIconsFixtures.ts';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('every Appearance color has an icon; Basic keeps the primary icon and no choice is ambiguous', () => {
  assert.deepEqual(Object.keys(themeAppIcon).sort(), colorFamilies.map(family => family.value).sort());
  assert.equal(themeAppIcon.basic, 'default');
  for (const family of colorFamilies) {
    assert.equal(resolveAppIcon('match', family.value), themeAppIcon[family.value]);
    assert.equal(resolveAppIcon('cobalt', family.value), 'cobalt', 'a picked icon ignores the color');
    if (family.value !== 'basic') assert.equal(appIconLabel(themeAppIcon[family.value]), family.label, 'theme icons share the color name');
  }
  assert.equal(new Set(appIcons.map(icon => icon.id)).size, appIcons.length);
  assert.equal(appIcons[0].id, 'default');
  assert.ok(isAppIconChoice('match') && isAppIconChoice('rose') && !isAppIconChoice('ember') && !isAppIconChoice(null));
  assert.ok(!isColorFamily('match'), 'Match color never collides with a color name');
  assert.equal(nativeIconName('default'), null);
  assert.equal(nativeIconName('ultraviolet'), 'AppIconUltraviolet');
  for (const icon of appIcons) assert.equal(appIconFromNative(nativeIconName(icon.id)), icon.id);
  assert.equal(appIconFromNative('AppIconUnknown'), null);
});

test('in grayscale the ground and both halves of every icon stay distinct', () => {
  for (const icon of appIcons) {
    const [ground, left, right] = [icon.ground, icon.left, icon.right].map(luminance);
    for (const [a, b, pair] of [[left, right, 'halves'], [ground, left, 'ground and left'], [ground, right, 'ground and right']] as const) {
      assert.ok(Math.abs(a - b) >= 0.15, `${icon.label}: ${pair} differ by only ${Math.abs(a - b).toFixed(2)} in lightness`);
    }
  }
});

test('committed Icon Composer bundles match the primary icon and the icon list exactly', () => {
  const primaryJson = readFileSync(new URL('merosplit.icon/icon.json', brand), 'utf8');
  const primarySvg = readFileSync(new URL(`merosplit.icon/Assets/${primaryImageName(primaryJson)}`, brand), 'utf8');
  const expected = buildAppIconBundles(primaryJson, primarySvg);
  const folder = new URL('app-icons/', brand);
  const committed = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) =>
      path
        .relative(path.join(new URL(folder).pathname), path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/'),
    )
    .sort();
  assert.deepEqual(
    committed,
    Object.keys(expected).sort(),
    'run pnpm icons:generate after changing src/appIcons.ts or the primary icon',
  );
  for (const [file, content] of Object.entries(expected))
    assert.equal(readFileSync(new URL(file, folder), 'utf8'), content, `${file} is stale; run pnpm icons:generate`);
  assert.deepEqual(
    Object.keys(expected)
      .filter((file) => file.endsWith('/icon.json'))
      .map((file) => file.split('.icon/')[0]),
    appIcons.slice(1).map((icon) => nativeIconName(icon.id)),
  );
  const cove = JSON.parse(expected['AppIconCove.icon/icon.json']),
    primary = JSON.parse(primaryJson);
  assert.deepEqual(cove.groups, primary.groups, 'alternates keep the primary layers, scale and glass');
  assert.deepEqual(primary['fill-specializations'], [{ value: 'automatic' }, { appearance: 'dark', value: 'system-light' }]);
  const coveFill = { 'automatic-gradient': 'srgb:0.00000,0.40784,0.47843,1.00000' };
  assert.deepEqual(cove['fill-specializations'], [{ value: coveFill }, { appearance: 'dark', value: coveFill }]);
  assert.match(expected['AppIconCove.icon/Assets/merosplit-logo.svg'], /fill="#6ccfe0"[\s\S]*fill="#eaf4f5"/);
  assert.throws(() => buildAppIconBundles(primaryJson, primarySvg.replace('#ffb21e', '#000000')), /exactly one half/);
});

test('preview mark uses the same geometry as the brand SVG', () => {
  const svg = readFileSync(new URL('merosplit-logo.svg', brand), 'utf8').replace(/\s+/g, ' ');
  assert.ok(svg.includes('d="m 40,0 a 40,40 0 0 0 0,80 V 61 a 21,21 0 0 1 0,-42 z"'), 'left half: radius 40 ring, 19 thick, centred on (40, 40)');
  assert.ok(svg.includes('d="m 49,16 a 40,40 0 0 1 0,80 V 77 a 21,21 0 0 0 0,-42 z"'), 'right half: same ring moved 9 right and 16 down');
  assert.equal(markPaths.left, 'M40 0A40 40 0 0 0 40 80V61A21 21 0 0 1 40 19Z');
  assert.equal(markPaths.right, 'M49 16A40 40 0 0 1 49 96V77A21 21 0 0 0 49 35Z');
  assert.match(markTransform, /translate\(-44\.5 -48\)$/, 'centred on the 89 x 96 mark box');
});
