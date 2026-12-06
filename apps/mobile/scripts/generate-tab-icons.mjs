// Renders the native iOS tab bar icons. iOS tints the three navigation templates,
// while the New bill action keeps the palette colors baked into its image.
// Requires rsvg-convert (brew install librsvg). Run: node scripts/generate-tab-icons.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { themeColors } from '../src/theme.ts';
import { newBillGlyphPath, newBillGlyphSize, newBillGlyphStroke } from '../src/newBillGlyph.ts';

const require = createRequire(import.meta.url);
const out = new URL('../assets/tab-icons/', import.meta.url);
// Matches src/ui.tsx: groups, people and history.
const tabs = { groups: 'UserGroupIcon', people: 'UserMultipleIcon', activity: 'Clock01Icon' };
// Same stroke as <Icon> for the resting state; a heavier one stands in for SF Symbols' filled variant.
const weights = { '': 1.7, '-selected': 2.2 };
const POINTS = 26;

const attr = (key) => key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
function svg(icon, strokeWidth) {
  const nodes = (require(`@hugeicons/core-free-icons/${icon}`).default ?? require(`@hugeicons/core-free-icons/${icon}`));
  const body = nodes.map(([tag, props]) => `<${tag} ${Object.entries(props).filter(([key]) => key !== 'key')
    .map(([key, value]) => `${attr(key)}="${key === 'strokeWidth' ? strokeWidth : value === 'currentColor' ? '#000' : value}"`).join(' ')}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">${body}</svg>`;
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
    writeIcon(name + suffix, POINTS, svg(icon, weight));
  }
}

for (const [family, modes] of Object.entries(themeColors)) {
  for (const [mode, { palette }] of Object.entries(modes)) {
    writeIcon(`new-bill-${family}-${mode}`, newBillGlyphSize, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${newBillGlyphSize} ${newBillGlyphSize}">
      <path d="${newBillGlyphPath}" stroke="${palette.accent}" stroke-width="${newBillGlyphStroke}" stroke-linecap="round"/>
    </svg>`);
  }
}
