import { diffWordsWithSpace } from 'diff';
import { canvasBlob, freeCanvas, pageText, renderPage, type OpenPdf } from './pdfjs';
import { linesToText, toLines } from './textlayout';

export type Change = { text: string; kind: 'same' | 'added' | 'removed' };
export type PageDiff = { page: number; changed: number; image: Blob; words: Change[]; textChanged: boolean; only?: 'old' | 'new' };
const text = async (p: OpenPdf, i: number) => (i < p.count ? linesToText(toLines(await pageText(await p.doc.getPage(i + 1)))) : '');

/** Compare one page: words by content, the picture by pixels. */
export async function comparePage(a: OpenPdf, b: OpenPdf, i: number): Promise<PageDiff> {
  const width = 1100, words = diffWordsWithSpace(await text(a, i), await text(b, i)).map((d): Change => ({ text: d.value, kind: d.added ? 'added' : d.removed ? 'removed' : 'same' }));
  const draw = async (p: OpenPdf) => (i < p.count ? renderPage(p.doc, i, { width }).promise : null), [ca, cb] = await Promise.all([draw(a), draw(b)]);
  const w = Math.max(ca?.width ?? 1, cb?.width ?? 1), h = Math.max(ca?.height ?? 1, cb?.height ?? 1), px = (c: HTMLCanvasElement | null) => { const o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); if (c) { g.drawImage(c, 0, 0); freeCanvas(c); } return { o, g, d: g.getImageData(0, 0, w, h) }; };
  const A = px(ca), B = px(cb), x = A.d.data, y = B.d.data; let changed = 0;
  for (let p = 0; p < x.length; p += 4) {
    const la = 0.3 * x[p]! + 0.59 * x[p + 1]! + 0.11 * x[p + 2]!, lb = 0.3 * y[p]! + 0.59 * y[p + 1]! + 0.11 * y[p + 2]!, d = Math.max(Math.abs(x[p]! - y[p]!), Math.abs(x[p + 1]! - y[p + 1]!), Math.abs(x[p + 2]! - y[p + 2]!));
    if (d > 48) { changed++; const t = la < lb ? [163, 40, 46] : [47, 107, 66]; y[p] = t[0]!; y[p + 1] = t[1]!; y[p + 2] = t[2]!; } // dark only in the old page: removed, red. Dark only in the new: added, green.
    else { const v = 255 - (255 - lb) * 0.32; y[p] = y[p + 1] = y[p + 2] = v; }
  }
  B.g.putImageData(B.d, 0, 0);
  const image = await canvasBlob(B.o, 'image/png'); freeCanvas(A.o); freeCanvas(B.o);
  return { page: i, changed: changed / (w * h), image, words, textChanged: words.some((c) => c.kind !== 'same' && c.text.trim()), only: i >= a.count ? 'new' : i >= b.count ? 'old' : undefined };
}
export const report = (l: PageDiff[], a: string, b: string) => `Comparison of ${a} (old) and ${b} (new)\n\n` + l.filter((d) => d.textChanged || d.changed > 0).map((d) => `Page ${d.page + 1}\n` + (d.textChanged ? d.words.filter((c) => c.kind !== 'same' && c.text.trim()).map((c) => `  ${c.kind === 'added' ? '+' : '-'} ${c.text.trim().replace(/\s+/g, ' ')}`).join('\n') : '  The words are the same, but the page looks different.')).join('\n\n') + '\n';
