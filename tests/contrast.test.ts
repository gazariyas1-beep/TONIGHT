/**
 * WCAG contrast for the theme.
 *
 * Colour choices drift as a design evolves and nobody notices a ratio sliding
 * from 4.6 to 4.2 by eye — that is exactly what a test is for.
 *
 * AA wants 4.5:1 for body text and 3:1 for large text, where large means 18pt
 * regular or 14pt bold.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { C } from '../src/ui';

let pass = 0, fail = 0;
const ok = (label: string, cond: boolean, extra = '') => {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else { console.log(`  FAIL  ${label} ${extra}`); fail++; }
};

const channel = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
export const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const body: [string, string, string][] = [
  [C.ink, C.bg, 'ink on the ground'],
  [C.ink, C.surface, 'ink on a panel'],
  [C.ink, C.sunk, 'ink in a sunk chip'],
  [C.muted, C.bg, 'muted on the ground'],
  [C.muted, C.surface, 'muted on a panel'],
  [C.muted, C.sunk, 'muted in a sunk chip'],
  [C.accent, C.bg, 'accent text on the ground'],
  [C.accent, C.surface, 'accent text on a panel'],
  [C.alert, C.bg, 'error text on the ground'],
  [C.alert, C.surface, 'error text on a panel'],
];

for (const [fg, bg, where] of body) {
  const r = ratio(fg, bg);
  ok(`${where} meets AA (${r.toFixed(2)}:1)`, r >= 4.5, `needs 4.5`);
}

// The primary button label is near-white on coral at 3.57:1. That clears AA
// for *large* text only, which it is — but only while it stays large. If
// someone shrinks the button text this stops being compliant, so the test
// reads the real stylesheet rather than trusting a comment.
const buttonRatio = ratio(C.accentInk, C.accent2);
ok(`button label meets AA-large (${buttonRatio.toFixed(2)}:1)`, buttonRatio >= 3.0, 'needs 3.0');

const ui = readFileSync(join(__dirname, '..', 'src', 'ui.tsx'), 'utf8');
const btn = /btnText:\s*\{[^}]*\}/.exec(ui)?.[0] ?? '';
const size = Number(/fontSize:\s*(\d+)/.exec(btn)?.[1] ?? 0);
const weight = Number(/fontWeight:\s*'(\d+)'/.exec(btn)?.[1] ?? 0);
ok('button text style was found', size > 0 && weight > 0, btn);
ok(
  `button text still qualifies as large (${size}pt/${weight})`,
  size >= 18 || (size >= 14 && weight >= 700),
  'below 4.5:1, so it must stay 18pt+ or 14pt+ bold',
);

// The retired third grey must not come back by accident.
ok('no sub-AA grey in the palette', !('dim' in C), 'dim failed AA and was removed');

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail);
