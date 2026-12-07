// Rewrites old Tailwind palette utilities (sky-500, slate-700, ...) to the PitchNest
// design tokens (brand-500, ink-700, ...). The default palettes are switched off in
// src/index.css, so old class names render nothing. Run this on a branch that was
// started before the redesign, before merging it: it only renames class names.
// Usage: node scripts/migrate-palette-tokens.mjs src [--dry]   (docs/DESIGN_SYSTEM.md)
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const dry = process.argv.includes('--dry');
if (!root) throw new Error('src dir required');

const MAP = {
  slate: 'ink', gray: 'ink', zinc: 'ink', neutral: 'ink', stone: 'ink',
  sky: 'brand', blue: 'brand', indigo: 'brand', cyan: 'brand', teal: 'brand',
  emerald: 'positive', green: 'positive', lime: 'positive',
  rose: 'clay', red: 'clay',
  amber: 'spot', yellow: 'spot', orange: 'spot',
  violet: 'dusk', purple: 'dusk', fuchsia: 'dusk', pink: 'dusk',
};
const UTIL = '(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|from|via|to|fill|stroke|shadow|outline|decoration|divide|accent|caret|placeholder|inset-shadow|inset-ring)';
const COLORS = Object.keys(MAP).join('|');
const RE = new RegExp(`(?<![\\w-])((?:[a-z0-9\\[\\]&_>*-]+:)*!?${UTIL}-)(${COLORS})-(50|100|200|300|400|500|600|700|800|900|950)(?![\\w-])`, 'g');

const counts = {};
let filesChanged = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); continue; }
    if (!/\.(tsx?|css)$/.test(entry.name)) continue;
    const before = fs.readFileSync(full, 'utf8');
    const after = before.replace(RE, (_, prefix, color, step) => {
      counts[color] = (counts[color] || 0) + 1;
      return `${prefix}${MAP[color]}-${step}`;
    });
    if (after !== before) {
      filesChanged++;
      if (!dry) fs.writeFileSync(full, after, 'utf8');
    }
  }
}
walk(root);
console.log(JSON.stringify({ filesChanged, counts }, null, 2));
