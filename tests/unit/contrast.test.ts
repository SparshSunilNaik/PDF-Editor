import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
const read = (sel: string) => { const at = css.indexOf(sel), body = css.slice(at, css.indexOf('\n}', at)); return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!])); };
const light = read(':root {'), dark = { ...light, ...read(":root[data-theme='dark']") };
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const TEXT: [string, string[]][] = [
  ['ink', ['ground', 'sheet', 'linen', 'linen-deep', 'desk', 'terracotta-wash', 'sage-wash']], ['ink-2', ['ground', 'sheet', 'linen', 'desk']], ['kiln', ['ground', 'sheet']], ['kiln-deep', ['ground', 'sheet', 'linen', 'terracotta-wash']],
  ['on-kiln', ['kiln']], ['sage-deep', ['ground', 'sheet', 'sage-wash']], ['danger', ['ground', 'sheet', 'linen', 'danger-wash']], ['on-block', ['block-sage', 'block-espresso']], ['on-block-2', ['block-sage', 'block-espresso']],
];
for (const [name, t] of [['light', light], ['dark', dark]] as const) describe(`${name} theme`, () => {
  for (const [fg, bgs] of TEXT) for (const bg of bgs) it(`${fg} on ${bg} is readable (4.5:1)`, () => expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5));
  for (const bg of ['ground', 'sheet']) it(`control borders on ${bg} are visible (3:1)`, () => expect(ratio(t['line-strong']!, t[bg]!)).toBeGreaterThanOrEqual(3));
});
