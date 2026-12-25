import type { TextBit } from './pdfjs';

export type TextLine = { bits: TextBit[]; x: number; right: number; y: number; h: number; text: string };

/** Group loose text fragments into lines, inserting the spaces that PDFs leave out. */
export function toLines(bits: TextBit[]): TextLine[] {
  const lines: TextLine[] = [];
  for (const b of bits) {
    if (!b.str.trim() && !b.w) continue;
    // Search recent lines only: reading order in the file is usually right, and columns stay apart.
    const l = lines.slice(-3).reverse().find((q) => Math.abs(q.y - b.y) < Math.max(q.h, b.h) * 0.45 && b.x >= q.right - b.h && b.x - q.right < b.h * 6);
    if (l) { l.bits.push(b); l.right = Math.max(l.right, b.x + b.w); l.h = Math.max(l.h, b.h); }
    else if (b.str.trim()) lines.push({ bits: [b], x: b.x, right: b.x + b.w, y: b.y, h: b.h, text: '' });
  }
  for (const l of lines) {
    let t = '', at = l.x;
    for (const b of l.bits) { const gap = b.x - at; if (gap > l.h * 0.18 && !/\s$/.test(t) && !/^\s/.test(b.str)) t += gap > l.h * 2.5 ? '    ' : ' '; t += b.str; at = b.x + b.w; }
    l.text = t.trimEnd();
  }
  return lines.filter((l) => l.text.trim());
}

export type Para = { lines: TextLine[]; size: number };
/** Consecutive lines of the same size and normal spacing belong together. */
export function toParagraphs(lines: TextLine[], pageRight: number): Para[] {
  const out: Para[] = [];
  for (const l of lines) {
    const p = out[out.length - 1], prev = p?.lines[p.lines.length - 1];
    const gap = prev ? l.y - prev.y : 0;
    const joins = prev && Math.abs(l.h - prev.h) < 0.8 && gap > 0 && gap < l.h * 1.75 && Math.abs(l.x - prev.x) < l.h * 2.5 &&
      prev.right > pageRight - l.h * 9 && !/^\s*([•●▪‣◦–-]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s/i.test(l.text);
    if (joins) p!.lines.push(l); else out.push({ lines: [l], size: l.h });
  }
  return out;
}
export const linesToText = (lines: TextLine[]) => {
  let out = '', prev: TextLine | undefined;
  for (const l of lines) { if (prev) out += l.y - prev.y > l.h * 1.9 || l.y < prev.y - l.h ? '\n\n' : '\n'; out += l.text; prev = l; }
  return out;
};
