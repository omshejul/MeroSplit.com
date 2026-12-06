// Renders the native iOS tab bar icons. iOS tints the three navigation templates,
// while the New bill action keeps the palette colors baked into its image.
// Requires rsvg-convert (brew install librsvg). Run: node scripts/generate-tab-icons.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { accentForeground, themeColors } from '../src/theme.ts';
import { newBillGlyphSize, newBillGlyphStroke } from '../src/newBillGlyph.ts';

const require = createRequire(import.meta.url);
const out = new URL('../assets/tab-icons/', import.meta.url);
// Matches src/ui.tsx: groups, people and history.
const tabs = { groups: 'UserGroupIcon', people: 'UserMultipleIcon', activity: 'Clock01Icon' };
// Same stroke as <Icon> for the resting state; a heavier one stands in for SF Symbols' filled variant.
const weights = { '': 1.7, '-selected': 2.2 };
const POINTS = 26;
// Inner diameter measured on the iOS 27 iPhone 17 at 3x.
const NEW_BILL_POINTS = 62;

const attr = (key) => key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
function glyph(icon, strokeWidth, color = '#000') {
  const module = require(`@hugeicons/core-free-icons/${icon}`);
  const nodes = module.default ?? module;
  return nodes.map(([tag, props]) => `<${tag} ${Object.entries(props).filter(([key]) => key !== 'key')
    .map(([key, value]) => `${attr(key)}="${key === 'strokeWidth' ? strokeWidth : value === 'currentColor' ? color : value}"`).join(' ')}/>`).join('');
}

mkdirSync(out, { recursive: true });
function writeIcon(name, points, input) {
  for (const scale of [1, 2, 3]) {
    const size = String(points * scale);
    const png = execFileSync('rsvg-convert', ['-w', size, '-h', size], { input });
    writeFileSync(new URL(`${name}${scale > 1 ? `@${scale}x` : ''}.png`, out), png);
  }
}

for (const [name, icon] of Object.entries(tabs)) {
  for (const [suffix, weight] of Object.entries(weights)) {
    writeIcon(name + suffix, POINTS, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">${glyph(icon, weight)}</svg>`);
  }
}

const center = NEW_BILL_POINTS / 2;
const inset = (NEW_BILL_POINTS - newBillGlyphSize) / 2;
for (const [family, modes] of Object.entries(themeColors)) {
  for (const [mode, { palette }] of Object.entries(modes)) {
    const note = glyph('NoteEditIcon', newBillGlyphStroke * 24 / newBillGlyphSize, accentForeground(mode === 'dark'));
    const svgStart = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${NEW_BILL_POINTS} ${NEW_BILL_POINTS}" fill="none">`;
    writeIcon(`new-bill-${family}-${mode}`, NEW_BILL_POINTS, `${svgStart}
      <circle cx="${center}" cy="${center}" r="${center}" fill="${palette.accent}"/>
      <svg x="${inset}" y="${inset}" width="${newBillGlyphSize}" height="${newBillGlyphSize}" viewBox="0 0 24 24">${note}</svg>
    </svg>`);
  }
}
