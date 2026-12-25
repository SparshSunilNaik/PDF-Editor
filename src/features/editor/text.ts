import { fallbackFile, fontFile } from '../../lib/fontfiles';
import { LINE_HEIGHT, type FontId, type TextEl } from '../../lib/elements';
import { apply, elementMatrix, rad, type Box } from '../../lib/geometry';

export const FONT_NAME: Record<FontId, string> = { sans: 'Sans (like Arial)', serif: 'Serif (like Times)', mono: 'Mono (like Courier)', hand: 'Handwritten' };
/** The preview uses the very files that go into the PDF. The fallback order matches engine/fonts.ts. */
export const family = (f: FontId) => `"PE ${f}", "PE fallback", sans-serif`;

let ready: Promise<void> | null = null;
export function loadEditorFonts() {
  return (ready ??= (async () => {
    const url = (f: string) => `url(${import.meta.env.BASE_URL}fonts/pdf/${f})`, faces: FontFace[] = [];
    for (const f of ['sans', 'serif', 'mono'] as const) for (const b of [false, true]) for (const i of [false, true]) faces.push(new FontFace(`PE ${f}`, url(fontFile(f, b, i)), { weight: b ? '700' : '400', style: i ? 'italic' : 'normal' }));
    faces.push(new FontFace('PE hand', url(fontFile('hand', false, false))), new FontFace('PE fallback', url(fallbackFile(false)), { weight: '400' }), new FontFace('PE fallback', url(fallbackFile(true)), { weight: '700' }));
    faces.forEach((f) => document.fonts.add(f));
    // The default face is needed for the first keystroke; the rest load on first use.
    await Promise.all([faces[0]!.load(), faces.at(-2)!.load()]);
  })());
}
export const ensureFace = (e: Pick<TextEl, 'font' | 'bold' | 'italic'>) => document.fonts.load(css(e), 'Ag₹').then(() => {}, () => {});
const css = (e: Pick<TextEl, 'font' | 'bold' | 'italic'>) => `${e.italic ? 'italic ' : ''}${e.bold ? '700 ' : '400 '}100px ${family(e.font)}`;

let g: CanvasRenderingContext2D | null = null;
export function measure(text: string, e: Pick<TextEl, 'font' | 'bold' | 'italic' | 'size'>) {
  g ??= document.createElement('canvas').getContext('2d')!;
  g.font = css(e);
  g.fontKerning = 'none';
  if ('textRendering' in g) g.textRendering = 'optimizeSpeed';
  return (g.measureText(text).width * e.size) / 100;
}

export function wrapText(text: string, width: number, m: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const tok of para.split(/(\s+)/)) {
      if (m(line + tok.trimEnd()) <= width + 0.01) { line += tok; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = ''; }
      if (/^\s+$/.test(tok)) continue;
      let rest = tok;
      while (rest && m(rest) > width) { const ch = [...rest]; let n = ch.length - 1; while (n > 1 && m(ch.slice(0, n).join('')) > width) n--; n = Math.max(1, n); if (n >= ch.length) break; out.push(ch.slice(0, n).join('')); rest = ch.slice(n).join(''); }
      line = rest;
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** Change size while the top-left corner stays put, even when rotated. */
export function resizeFromTopLeft(b: Box, rot: number, w: number, h: number): Box {
  const tl = apply(elementMatrix(b, rot), { x: 0, y: 0 }), c = Math.cos(rad(rot)), s = Math.sin(rad(rot));
  const cx = tl.x + (w / 2) * c - (h / 2) * s, cy = tl.y + (w / 2) * s + (h / 2) * c;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
export function reflow(e: TextEl): TextEl {
  const lines = e.autoWidth ? e.text.split('\n') : wrapText(e.text, e.w, (s) => measure(s, e));
  const w = e.autoWidth ? Math.max(e.size * 0.6, ...lines.map((l) => measure(l, e))) : e.w;
  return { ...e, lines, ...resizeFromTopLeft(e, e.rot, w, lines.length * LINE_HEIGHT * e.size) };
}
