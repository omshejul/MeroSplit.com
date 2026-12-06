// Renders the Hugeicons used by the in-app tab bar into template PNGs for the
// native iOS 26 tab bar, which cannot draw SVG components. iOS tints them.
// Requires rsvg-convert (brew install librsvg). Run: node scripts/generate-tab-icons.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const out = new URL('../assets/tab-icons/', import.meta.url);
// Matches src/ui.tsx: groups, people, history and add.
const tabs = { groups: 'UserGroupIcon', people: 'UserMultipleIcon', activity: 'Clock01Icon', add: 'Add01Icon' };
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
for (const [name, icon] of Object.entries(tabs)) {
  for (const [suffix, weight] of Object.entries(weights)) {
    if (name === 'add' && suffix) continue;
    for (const scale of [1, 2, 3]) {
      const png = execFileSync('rsvg-convert', ['-w', String(POINTS * scale), '-h', String(POINTS * scale)], { input: svg(icon, weight) });
      writeFileSync(new URL(`${name}${suffix}${scale > 1 ? `@${scale}x` : ''}.png`, out), png);
    }
  }
}
